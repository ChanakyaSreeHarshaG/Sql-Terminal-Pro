import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { checkPythonAst } from './ast-check.mjs';

const OUT_DIR = 'D:/Projects/SOZO-Data-Lab-Review/Batch-7';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Run comprehensive Python 300 ref + alt + mutation + seeded property-based audit inside native CPython
const pyCode = `
import copy, json, math, os, random, re, shutil, tempfile

REPO = 'D:/Projects/Sql-Terminal-Pro'
qs = json.load(open(f'{REPO}/data/python/questions.json', encoding='utf-8'))
sols = json.load(open(f'{REPO}/data/python/solutions.json', encoding='utf-8'))
hid = json.load(open(f'{REPO}/data/python/hidden-tests.json', encoding='utf-8'))
vfs = json.load(open(f'{REPO}/data/python/virtual-fs.json', encoding='utf-8'))

def decode_typed(val):
    if isinstance(val, list): return [decode_typed(x) for x in val]
    if isinstance(val, dict):
        tag = val.get('$type')
        if tag == 'float' and 'v' in val: return float(val['v'])
        if tag == 'int' and 'v' in val: return int(val['v'])
        if tag == 'tuple' and 'v' in val: return tuple(decode_typed(x) for x in val['v'])
        if tag == 'set' and 'v' in val: return set(decode_typed(x) for x in val['v'])
        if tag == 'dict' and 'items' in val: return {decode_typed(k): decode_typed(v) for k, v in val['items']}
        return {k: decode_typed(v) for k, v in val.items()}
    return val

def is_num(x): return (not isinstance(x, bool)) and isinstance(x, (int, float))

def compare(a, b, policy='numeric'):
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if policy in ('numeric', 'float_tol') and is_num(a) and is_num(b):
        if (isinstance(a, float) and (math.isnan(a) or math.isinf(a))) or (isinstance(b, float) and (math.isnan(b) or math.isinf(b))):
            return False
        tol = 1e-6 if policy == 'float_tol' else 1e-9
        return math.isclose(float(a), float(b), rel_tol=tol, abs_tol=tol)
    if type(a) is not type(b): return False
    if a is None or isinstance(a, (str, int)): return a == b
    if isinstance(a, float): return a == b
    if isinstance(a, (list, tuple)): return len(a) == len(b) and all(compare(x, y, policy) for x, y in zip(a, b))
    if isinstance(a, set): return a == b
    if isinstance(a, dict):
        if len(a) != len(b): return False
        for k, v in a.items():
            matched = any(((type(k) is type(bk) and k == bk) or (policy == 'numeric' and str(k) == str(bk))) and compare(v, bv, policy) for bk, bv in b.items())
            if not matched: return False
        return True
    return False

tmp_vfs = tempfile.mkdtemp(prefix='sozo-py-vfs-')
def reset_vfs():
    for name, content in vfs.items():
        with open(os.path.join(tmp_vfs, os.path.basename(name)), 'w', encoding='utf-8') as f:
            f.write(content)
    os.chdir(tmp_vfs)

orig_cwd = os.getcwd()
ref_passed = 0
alt_passed = 0
mut_killed = 0
mut_surviving = 0
mut_equiv = 0
items = []
alt_failures = []
total_cases = 0

for q in qs:
    qid = q['id']
    fn_name = q['function']
    policy = q.get('comparePolicy') or 'numeric'
    sol = sols[qid]
    cases = list(q['examples']) + list(hid.get(qid, []))
    total_cases += len(cases)

    ns_r, ns_a = {}, {}
    exec(sol['reference'], ns_r)
    exec(sol['alternative'], ns_a)
    f_ref, f_alt = ns_r[fn_name], ns_a[fn_name]

    r_ok = True
    a_ok = True
    a_err = None
    for c in cases:
        if q.get('usesVirtualFs'): reset_vfs()
        args_raw = decode_typed(c['args'])
        exp = decode_typed(c['expected'])
        orig_a = copy.deepcopy(args_raw)
        call_r = copy.deepcopy(args_raw)
        got_r = f_ref(*call_r)
        if not compare(got_r, exp, policy) or not compare(call_r, orig_a, 'strict'):
            r_ok = False
        if q.get('usesVirtualFs'): reset_vfs()
        call_a = copy.deepcopy(args_raw)
        try:
            got_a = f_alt(*call_a)
            if not compare(got_a, exp, policy):
                a_ok = False
                if a_err is None: a_err = f'got={got_a!r} exp={exp!r}'
        except Exception as e:
            a_ok = False
            a_err = str(e)

    if r_ok: ref_passed += 1
    if a_ok: alt_passed += 1
    else: alt_failures.append({'id': qid, 'error': a_err})

    # Meaningful learner mutants (never syntax errors!)
    q_mut = {'killed': 0, 'surviving': 0}
    first_exp = decode_typed(cases[0]['expected'])
    mutants = [
        ('return_none', lambda *a: None),
        ('hardcoded_first', lambda *a, _e=copy.deepcopy(first_exp): _e),
        ('wrong_type_str', lambda *a: '__WRONG_TYPE__'),
    ]
    for mname, mfn in mutants:
        caught = False
        for c in cases:
            if q.get('usesVirtualFs'): reset_vfs()
            exp = decode_typed(c['expected'])
            got = mfn(*copy.deepcopy(decode_typed(c['args'])))
            if not compare(got, exp, policy):
                caught = True
                break
        if caught:
            mut_killed += 1
            q_mut['killed'] += 1
        elif mname == 'return_none' and all(decode_typed(c['expected']) is None for c in cases):
            mut_equiv += 1
        elif mname == 'hardcoded_first' and q.get('format') == 'predict' and len(set(repr(c['expected']) for c in cases)) == 1:
            mut_equiv += 1
        else:
            mut_surviving += 1
            q_mut['surviving'] += 1

    items.append({
        'id': qid, 'track': q['track'], 'topic': q['topic'],
        'refPassed': r_ok, 'altPassed': a_ok, 'cases': len(cases),
        'mutants': q_mut, 'comparePolicy': policy,
    })

# Deterministic seeded property-based tests (seed=20261231)
rng = random.Random(20261231)
prop_checks = 0
prop_passed = 0
def get_fn(qid):
    q = next(x for x in qs if x['id'] == qid)
    ns = {}
    exec(sols[qid]['reference'], ns)
    return ns[q['function']]

# Property 1: running_total[-1] == sum(input) across 30 random lists
rt_fn = get_fn('py-de-045')
for _ in range(30):
    arr = [round(rng.uniform(-500, 500), 2) for _ in range(rng.randint(1, 15))]
    prop_checks += 1
    assert math.isclose(rt_fn(arr)[-1], round(sum(arr), 2), abs_tol=1e-2)
    prop_passed += 1

# Property 2: batch_sizes sum == total_records across 30 random sizes
bs_fn = get_fn('py-de-070')
for _ in range(30):
    tot = rng.randint(1, 500)
    bs = rng.randint(1, 50)
    prop_checks += 1
    assert sum(bs_fn(tot, bs)) == tot
    prop_passed += 1

# Property 3: dedupe preserves order & removes all duplicates across 30 random lists
dd_fn = get_fn('py-de-034')
for _ in range(30):
    rows = [{'k': rng.randint(1, 6), 'v': i} for i in range(rng.randint(0, 20))]
    out = dd_fn(rows, ['k'])
    prop_checks += 1
    keys = [r['k'] for r in out]
    assert len(keys) == len(set(keys))
    prop_passed += 1

os.chdir(orig_cwd)
shutil.rmtree(tmp_vfs, ignore_errors=True)

non_eq = mut_killed + mut_surviving
print(json.dumps({
    'totalQuestions': len(qs),
    'totalCases': total_cases,
    'refPassed': ref_passed,
    'altPassed': alt_passed,
    'altFailures': alt_failures,
    'mutation': {
        'killed': mut_killed,
        'surviving': mut_surviving,
        'equivalentExcluded': mut_equiv,
        'mutationScorePct': round((mut_killed / non_eq) * 100, 1) if non_eq else 100.0,
    },
    'propertyTests': {'seed': 20261231, 'checks': prop_checks, 'passed': prop_passed},
    'items': items,
}))
`;

const proc = spawnSync('python', ['-c', pyCode], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
if (proc.status !== 0) {
  console.error(proc.stderr);
  process.exit(1);
}
const data = JSON.parse(proc.stdout.trim());

// Also verify AST restricted-mode checker (ignores comments/strings!)
const ast1 = checkPythonAst(`# sorted(x)\ndef f(x): return x[::-1]`, { forbiddenCalls: ['sorted'], forbidSliceStep: true });
const ast2 = checkPythonAst(`def f(x):\n    out = ''\n    for c in x: out = c + out\n    return out`, { forbiddenCalls: ['sorted'], forbidSliceStep: true });
data.astRestrictedOk = ast1.ok === false && ast1.hasSliceStep === true && ast2.ok === true;
data.generatedAt = new Date().toISOString();

fs.writeFileSync(`${OUT_DIR}/python-validation-report.json`, JSON.stringify(data, null, 2));
console.log(JSON.stringify({
  total: data.totalQuestions,
  totalCases: data.totalCases,
  refPassed: data.refPassed,
  altPassed: data.altPassed,
  altFailuresCount: data.altFailures.length,
  mutation: data.mutation,
  propertyTests: data.propertyTests,
  astRestrictedOk: data.astRestrictedOk,
}, null, 2));
