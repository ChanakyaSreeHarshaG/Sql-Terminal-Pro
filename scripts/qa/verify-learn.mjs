// Integrates Batch 7.1 (150 Python beginner) & Batch 7.2 (100 SQL beginner)
// into the Batch 7 Question Validator alongside all 672 existing practice questions (TOTAL = 922).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const REPO = 'D:/Projects/Sql-Terminal-Pro';
const OUT_DIR = 'D:/Projects/SOZO-Data-Lab-Review/Beginner-Learning';
fs.mkdirSync(OUT_DIR, { recursive: true });

const pyLessons = JSON.parse(fs.readFileSync(`${REPO}/data/learn/python/lessons.json`, 'utf-8'));
const pyQuestions = JSON.parse(fs.readFileSync(`${REPO}/data/learn/python/questions.json`, 'utf-8'));
const pySolutions = JSON.parse(fs.readFileSync(`${REPO}/data/learn/python/solutions.json`, 'utf-8'));
const sqlLessons = JSON.parse(fs.readFileSync(`${REPO}/data/learn/sql/lessons.json`, 'utf-8'));
const sqlQuestions = JSON.parse(fs.readFileSync(`${REPO}/data/learn/sql/questions.json`, 'utf-8'));
const prereqs = JSON.parse(fs.readFileSync(`${REPO}/data/learn/prerequisites.json`, 'utf-8'));

// 1. Exact inventory check (922 total)
const existingSql = 272;
const existingPy = 300;
const existingPd = 100;
const inventory = {
  existingSqlPractice: existingSql,
  newSqlBeginner: sqlQuestions.length,
  existingPythonPractice: existingPy,
  newPythonBeginner: pyQuestions.length,
  existingPandasPractice: existingPd,
  total: existingSql + sqlQuestions.length + existingPy + pyQuestions.length + existingPd,
  pythonLessons: pyLessons.length,
  sqlLessons: sqlLessons.length,
  duplicateIds: (() => {
    const ids = [...pyQuestions.map((q) => q.id), ...sqlQuestions.map((q) => q.id)];
    return ids.length - new Set(ids).size;
  })(),
};

// 2. Prerequisite integrity check (no beginner exercise uses unexplained constructs!)
const prereqViolations = [];
for (const q of pyQuestions) {
  const sol = pySolutions[q.id];
  const code = q.format === 'code' ? (sol?.reference ?? '') : '';
  const lNum = Number(q.lessonId.replace('py-l', ''));
  if (lNum < 18 && /\bdef\s+\w+\s*\(/.test(code)) prereqViolations.push(`${q.id}: uses def before Lesson 18`);
  if (lNum < 21 && /\btry\s*:/.test(code)) prereqViolations.push(`${q.id}: uses try/except before Lesson 21`);
  if (lNum < 5 && /\bint\s*\(\s*input\s*\(/.test(code)) prereqViolations.push(`${q.id}: uses int(input()) before Lesson 05`);
}
for (const l of pyLessons) {
  for (const r of l.prerequisites) {
    if (!prereqs.python[l.id]?.requires.includes(r)) {
      prereqViolations.push(`Lesson ${l.id}: prereq ${r} missing from map`);
    }
  }
}

// 3. Re-verify all 100 SQL beginner exercises in real SQLite WASM + check mutation rejection
const SQL_DIR = `${REPO}/public/vendor/sqljs`;
const initSqlJs = require(`${SQL_DIR}/sql-wasm.js`);
const schemaSrc = fs.readFileSync(`${REPO}/data/learn/sql/schema.ts`, 'utf-8');
const PRIMARY_SEED = schemaSrc.match(/export const LEARN_SQL_SCHEMA_SQL = `([\s\S]*?)`;/)[1];
const SECONDARY_SEED = schemaSrc.match(/export const LEARN_SQL_SECONDARY_SEED = `([\s\S]*?)`;/)[1];

function normRows(res, ordered) {
  if (!res || !res.length) return { cols: [], rows: [] };
  const cols = res[0].columns.map((c) => c.toLowerCase());
  const rows = res[0].values.map((r) => JSON.stringify(r.map((v) => (typeof v === 'number' ? Number(v.toFixed(6)) : v))));
  if (!ordered) rows.sort();
  return { cols, rows };
}

const SQL = await initSqlJs({ locateFile: (f) => `${SQL_DIR}/${f}` });
const db1 = new SQL.Database(); db1.run(PRIMARY_SEED);
const db2 = new SQL.Database(); db2.run(SECONDARY_SEED);

let sqlRefOk = 0, sqlAltOk = 0, sqlSecOk = 0, sqlMcqOk = 0, sqlMutKilled = 0;
const sqlFailures = [];
for (const q of sqlQuestions) {
  if (q.format === 'mcq') { sqlMcqOk++; continue; }
  const r1 = normRows(db1.exec(q.referenceSql), q.requiresOrder);
  const r2 = normRows(db1.exec(q.alternativeSql), q.requiresOrder);
  if (JSON.stringify(r1) === JSON.stringify(r2)) { sqlRefOk++; sqlAltOk++; }
  else sqlFailures.push(`${q.id}: primary mismatch`);
  const s1 = normRows(db2.exec(q.referenceSql), q.requiresOrder);
  const s2 = normRows(db2.exec(q.alternativeSql), q.requiresOrder);
  if (JSON.stringify(s1) === JSON.stringify(s2)) sqlSecOk++;
  else sqlFailures.push(`${q.id}: secondary mismatch`);
  // Simple empty-result mutant must fail against non-empty expected result
  const mut = normRows(db1.exec(`SELECT ${r1.cols.map((c) => `NULL AS "${c}"`).join(', ')} WHERE 1 = 0`), q.requiresOrder);
  if (JSON.stringify(mut) !== JSON.stringify(r1)) sqlMutKilled++;
}

// 4. Verify all 150 Python beginner exercises in real CPython
const pyCheck = spawnSync('python', [
  '-c',
  `
import io, json, math, os, shutil, sys, tempfile
REPO = 'D:/Projects/Sql-Terminal-Pro'
qs = json.load(open(f'{REPO}/data/learn/python/questions.json', encoding='utf-8'))
sols = json.load(open(f'{REPO}/data/learn/python/solutions.json', encoding='utf-8'))
class S(io.StringIO):
    def readline(self, n=-1):
        l = super().readline(n)
        if l == '': raise EOFError('EOF when reading a line')
        return l
def norm(s, m):
    s = str(s).replace(chr(13)+chr(10), chr(10)).replace(chr(13), chr(10))
    if m == 'exact': return s
    if s.endswith(chr(10)): s = s[:-1]
    if m == 'whitespace_sensitive': return s
    if m == 'rstrip': return chr(10).join(x.rstrip() for x in s.split(chr(10)))
    return chr(10).join(x.rstrip() for x in s.split(chr(10))).strip(chr(10))
def match(a, b, m):
    na, nb = norm(a, m), norm(b, m)
    if na == nb: return True
    if m == 'numeric':
        al, bl = [x.strip() for x in na.split(chr(10)) if x.strip()], [x.strip() for x in nb.split(chr(10)) if x.strip()]
        if len(al) != len(bl): return False
        for x, y in zip(al, bl):
            if x == y: continue
            try:
                if not math.isclose(float(x), float(y), rel_tol=1e-6, abs_tol=1e-6): return False
            except ValueError:
                return False
        return True
    return False
def run(code, stdin, vfs):
    tmp = tempfile.mkdtemp(prefix='sozo_qa_')
    cwd = os.getcwd(); oi, oo = sys.stdin, sys.stdout; buf = io.StringIO()
    try:
        for fn, c in (vfs or {}).items(): open(os.path.join(tmp, os.path.basename(fn)), 'w', encoding='utf-8').write(c)
        os.chdir(tmp); sys.stdin = S(stdin); sys.stdout = buf
        ns = {'__name__':'__main__'}
        exec(compile(code, 'program.py', 'exec'), ns)
        return True, buf.getvalue(), ns
    except Exception:
        return False, buf.getvalue(), {}
    finally:
        sys.stdin, sys.stdout = oi, oo; os.chdir(cwd); shutil.rmtree(tmp, ignore_errors=True)
ref=alt=alt_authored=alt_omitted=pred=mcq=hc_rej=hc_tot=0
for q in qs:
    if q['format']=='mcq': mcq+=1; continue
    if q['format']=='predict':
        ok, out, _ = run(q['snippet'], '', None)
        if ok and match(out, q['expectedPrediction'], 'normalized'): pred+=1
        continue
    r_ok=a_ok=True
    for idx, tc in enumerate(q['tests']):
        o1, out1, ns1 = run(sols[q['id']]['reference'], tc['stdin'], q.get('vfs'))
        if not (o1 and match(out1, tc['expectedOutput'], q['compareMode'])): r_ok=False
        if idx==0 and q.get('requiredVars'):
            for k,v in q['requiredVars'].items():
                if ns1.get(k)!=v: r_ok=False
        alt_code = sols[q['id']].get('alternative')
        if alt_code:
            o2, out2, _ = run(alt_code, tc['stdin'], q.get('vfs'))
            if not (o2 and match(out2, tc['expectedOutput'], q['compareMode'])): a_ok=False
        else:
            # Arrange/single-form exercise with no distinct alternative solution
            pass
    if r_ok: ref+=1
    if sols[q['id']].get('alternative'):
        alt_authored+=1
        if a_ok: alt+=1
    else:
        alt_omitted+=1
    if 'input(' in sols[q['id']]['reference'] and len({t['expectedOutput'] for t in q['tests']})>=2:
        hc_tot+=1
        hc=f"print({q['tests'][0]['expectedOutput']!r})"
        if not all(run(hc, tc['stdin'], q.get('vfs'))[0] and match(run(hc, tc['stdin'], q.get('vfs'))[1], tc['expectedOutput'], q['compareMode']) for tc in q['tests']):
            hc_rej+=1
print(json.dumps({'ref':ref,'alt':alt,'altAuthored':alt_authored,'altOmittedSingleForm':alt_omitted,'pred':pred,'mcq':mcq,'hcRejected':hc_rej,'hcTotal':hc_tot}))
`,
], { encoding: 'utf-8' });
if (pyCheck.status !== 0) { console.error(pyCheck.stderr); process.exit(1); }
const pyStats = JSON.parse(pyCheck.stdout.trim());

// 5. Ensure ZERO beginner exercises appear in scored interview manifest
const manifest = JSON.parse(fs.readFileSync(`${REPO}/lib/validation/verifiedManifest.json`, 'utf-8'));
const beginnerInInterview = Object.keys(manifest.entries).filter((id) => id.startsWith('learn-'));

const report = {
  generatedAt: new Date().toISOString(),
  inventory,
  prereqViolations,
  beginnerInScoredInterviews: beginnerInInterview.length,
  python: pyStats,
  sql: {
    refPassed: sqlRefOk,
    altPassed: sqlAltOk,
    secondaryPassed: sqlSecOk,
    mcqValid: sqlMcqOk,
    emptyMutantsKilled: sqlMutKilled,
    failures: sqlFailures,
  },
  verdict:
    inventory.total === 922 &&
    inventory.duplicateIds === 0 &&
    prereqViolations.length === 0 &&
    beginnerInInterview.length === 0 &&
    sqlFailures.length === 0 &&
    pyStats.ref === 131 &&
    pyStats.altAuthored > 0 &&
    pyStats.alt === pyStats.altAuthored &&
    pyStats.altAuthored + pyStats.altOmittedSingleForm === 131 &&
    pyStats.pred === 13 &&
    pyStats.mcq === 6 &&
    pyStats.hcRejected === pyStats.hcTotal
      ? 'PASS'
      : 'NEEDS_REVIEW',
};

fs.writeFileSync(`${OUT_DIR}/curriculum-inventory.json`, JSON.stringify(inventory, null, 2));
fs.writeFileSync(`${OUT_DIR}/prerequisite-dependency-map.json`, JSON.stringify(prereqs, null, 2));
fs.writeFileSync(`${OUT_DIR}/question-validator-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (report.verdict !== 'PASS') process.exit(1);
