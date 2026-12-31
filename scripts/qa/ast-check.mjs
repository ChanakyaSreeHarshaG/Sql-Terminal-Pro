/**
 * Syntax-aware Restricted-Mode validation helper (Batch 7 §16).
 *
 * - Strips SQL line comments (-- ...), block comments (/* ... *\/), and string
 *   literals ('...') before checking required/forbidden SQL constructs.
 * - Uses CPython `ast` module via child process for Python AST enforcement.
 * - Never relies on naive substring matching on raw source text.
 */
import { spawnSync } from 'node:child_process';

export function stripSqlCommentsAndStrings(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    // Line comment
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }
    // Single-quoted string literal
    if (ch === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      out += " '' ";
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function checkSqlConstructs(sql, { required = [], forbidden = [] } = {}) {
  const clean = stripSqlCommentsAndStrings(sql);
  const missingRequired = [];
  const foundForbidden = [];
  for (const r of required) {
    const re = new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (!re.test(clean)) missingRequired.push(r);
  }
  for (const f of forbidden) {
    const re = new RegExp(`\\b${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(clean)) foundForbidden.push(f);
  }
  return {
    ok: missingRequired.length === 0 && foundForbidden.length === 0,
    enforced: true,
    missingRequired,
    foundForbidden,
  };
}

export function checkPythonAst(code, { forbiddenCalls = [], forbidSliceStep = false } = {}) {
  const pyScript = `
import ast, json, sys
src = sys.stdin.read()
spec = json.loads(sys.argv[1])
tree = ast.parse(src)
found_calls = []
has_neg_step = False
for node in ast.walk(tree):
    if isinstance(node, ast.Call):
        name = node.func.id if isinstance(node.func, ast.Name) else (node.func.attr if isinstance(node.func, ast.Attribute) else None)
        if name and name in spec['forbiddenCalls']:
            found_calls.append(name)
    if spec['forbidSliceStep'] and isinstance(node, ast.Slice) and node.step is not None:
        has_neg_step = True
print(json.dumps({"ok": len(found_calls) == 0 and not has_neg_step, "enforced": True, "foundCalls": sorted(set(found_calls)), "hasSliceStep": has_neg_step}))
`;
  const proc = spawnSync('python', ['-c', pyScript, JSON.stringify({ forbiddenCalls, forbidSliceStep })], {
    input: code,
    encoding: 'utf8',
  });
  if (proc.status !== 0) {
    return { ok: false, enforced: false, error: proc.stderr.trim() || 'AST parse failed' };
  }
  return JSON.parse(proc.stdout.trim());
}
