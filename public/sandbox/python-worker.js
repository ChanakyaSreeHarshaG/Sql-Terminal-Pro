/* Disposable Pyodide Web Worker for SOZO Data Lab (Batch 5).
 * Features:
 * - Isolated ephemeral virtual filesystem (/tmp/sozo_vfs) reset before every test case.
 * - Real CPython sys.settrace execution tracer (capped at 1,000 events, 50 items, 50 frames).
 * - Stable visual object IDs (obj#1, obj#2) for mutability & aliasing visualization.
 * - Strict recursive type equality (bool != int), deepcopy inputs, input mutation check,
 *   and 16 KB stdout cap.
 */
'use strict';

let pyodide = null;
let baseUrl = '';
const MAX_STDOUT_CHARS = 16384;
const MAX_TRACE_EVENTS = 1000;
const MAX_COLLECTION_ITEMS = 50;
const MAX_STACK_FRAMES = 50;

function lockWorkerGlobals() {
  const blocked = function () {
    throw new Error('Network and storage access are disabled in the Python sandbox.');
  };
  try { self.fetch = blocked; } catch {}
  try { self.XMLHttpRequest = function () { blocked(); }; } catch {}
  try { self.WebSocket = function () { blocked(); }; } catch {}
  try { self.EventSource = function () { blocked(); }; } catch {}
}

const HARNESS_PY = `
import copy, io, json, math, os, shutil, sys, traceback

_MAX_STDOUT = ${MAX_STDOUT_CHARS}
_MAX_TRACE = ${MAX_TRACE_EVENTS}
_MAX_ITEMS = ${MAX_COLLECTION_ITEMS}
_MAX_FRAMES = ${MAX_STACK_FRAMES}
_VFS_ROOT = "/tmp/sozo_vfs"

def _reset_vfs(vfs_map):
    if os.path.exists(_VFS_ROOT):
        shutil.rmtree(_VFS_ROOT, ignore_errors=True)
    os.makedirs(_VFS_ROOT, exist_ok=True)
    for name, content in (vfs_map or {}).items():
        safe_name = os.path.basename(str(name))
        with open(os.path.join(_VFS_ROOT, safe_name), "w", encoding="utf-8") as f:
            f.write(str(content))
    os.chdir(_VFS_ROOT)

def _strict_eq(a, b):
    # Strictly forbid bool/number confusion (True != 1, False != 0)
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    # Accept lossless JSON int<->float parity (e.g. 2.0 serializes as 2 in JS JSON)
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if isinstance(a, float) and (math.isnan(a) or math.isinf(a)):
            return False
        if isinstance(b, float) and (math.isnan(b) or math.isinf(b)):
            return False
        return math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=1e-9)
    if type(a) is not type(b):
        return False
    if a is None or isinstance(a, str):
        return a == b
    if isinstance(a, list):
        return len(a) == len(b) and all(_strict_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        if len(a) != len(b):
            return False
        b_by_str = {str(bk): bv for bk, bv in b.items()}
        for k, v in a.items():
            sk = str(k)
            if sk not in b_by_str or not _strict_eq(v, b_by_str[sk]):
                return False
        return True
    return False

def _safe_json_value(v):
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        if math.isnan(v): return "NaN"
        if math.isinf(v): return "Infinity" if v > 0 else "-Infinity"
        return v
    if isinstance(v, list):
        return [_safe_json_value(x) for x in v[:200]]
    if isinstance(v, tuple):
        return "<tuple:" + repr(v)[:120] + ">"
    if isinstance(v, dict):
        out = {}
        for i, (k, val) in enumerate(v.items()):
            if i >= 100: break
            out[str(k)] = _safe_json_value(val)
        return out
    return repr(v)[:200]

class _CappedStream(io.StringIO):
    def __init__(self, limit):
        super().__init__()
        self._limit = limit
        self._used = 0
        self.truncated = False
    def write(self, s):
        if not s: return 0
        if self._used >= self._limit:
            self.truncated = True
            return len(s)
        rem = self._limit - self._used
        if len(s) > rem:
            super().write(s[:rem])
            self._used = self._limit
            self.truncated = True
            return len(s)
        super().write(s)
        self._used += len(s)
        return len(s)

def _run_suite(payload_json):
    payload = json.loads(payload_json)
    user_code = payload["code"]
    fn_name = payload["functionName"]
    examples = payload["examples"]
    hidden = payload["hidden"]
    mode = payload["mode"]
    vfs_map = payload.get("vfs") or {}

    stdout_buf = _CappedStream(_MAX_STDOUT)
    old_stdout = sys.stdout
    sys.stdout = stdout_buf

    try:
        try:
            compiled = compile(user_code, "main.py", "exec")
        except SyntaxError as se:
            return json.dumps({
                "ok": False,
                "error": f"SyntaxError on line {se.lineno}: {se.msg}",
                "stdout": stdout_buf.getvalue(),
            })

        def _exec_one(case_obj):
            if vfs_map:
                _reset_vfs(vfs_map)
            ns = {}
            exec(compiled, ns)
            fn = ns.get(fn_name)
            if not callable(fn):
                return {"err": f"Function '{fn_name}' is not defined or not callable."}
            orig_args = copy.deepcopy(case_obj["args"])
            call_args = copy.deepcopy(case_obj["args"])
            actual = fn(*call_args)
            mutated = not _strict_eq(call_args, orig_args)
            expected = case_obj["expected"]
            matched = _strict_eq(actual, expected) and not mutated
            return {
                "matched": matched,
                "mutated": mutated,
                "actual": _safe_json_value(actual),
                "expected": expected,
            }

        examples_passed = 0
        first_fail = None
        for idx, ex in enumerate(examples):
            try:
                r = _exec_one(ex)
                if "err" in r:
                    return json.dumps({"ok": False, "error": r["err"], "stdout": stdout_buf.getvalue()})
                if r["matched"]:
                    examples_passed += 1
                elif first_fail is None:
                    first_fail = {
                        "index": idx + 1, "args": ex["args"], "expected": ex["expected"],
                        "actual": r["actual"], "inputMutated": r["mutated"],
                    }
            except Exception as ex_err:
                msg = "".join(traceback.format_exception_only(type(ex_err), ex_err)).strip()
                if first_fail is None:
                    first_fail = {"index": idx + 1, "args": ex["args"], "expected": ex["expected"], "error": msg}

        hidden_passed = 0
        hidden_total = len(hidden) if mode == "check" else 0
        hidden_fail_summary = None
        if mode == "check":
            first_hid_err = None
            for h in hidden:
                try:
                    r = _exec_one(h)
                    if "err" in r:
                        return json.dumps({"ok": False, "error": r["err"], "stdout": stdout_buf.getvalue()})
                    if r["matched"]:
                        hidden_passed += 1
                    elif first_hid_err is None and r["mutated"]:
                        first_hid_err = "Input argument was mutated in place."
                except Exception as ex_err:
                    if first_hid_err is None:
                        first_hid_err = "".join(traceback.format_exception_only(type(ex_err), ex_err)).strip()
            if hidden_passed < hidden_total:
                failed = hidden_total - hidden_passed
                hidden_fail_summary = f"{failed} of {hidden_total} hidden tests failed." + (f" ({first_hid_err})" if first_hid_err else "")

        passed_all = (examples_passed == len(examples)) and (mode != "check" or hidden_passed == hidden_total)
        return json.dumps({
            "ok": True,
            "mode": mode,
            "passedAll": passed_all,
            "examplesPassed": examples_passed,
            "examplesTotal": len(examples),
            "hiddenPassed": hidden_passed,
            "hiddenTotal": hidden_total,
            "firstExampleFailure": first_fail,
            "hiddenFailureSummary": hidden_fail_summary,
            "stdout": stdout_buf.getvalue(),
            "stdoutTruncated": stdout_buf.truncated,
        })
    except Exception as outer_err:
        return json.dumps({
            "ok": False,
            "error": "".join(traceback.format_exception_only(type(outer_err), outer_err)).strip(),
            "stdout": stdout_buf.getvalue(),
        })
    finally:
        sys.stdout = old_stdout

def _trace_code(payload_json):
    payload = json.loads(payload_json)
    user_code = payload["code"]
    vfs_map = payload.get("vfs") or {}
    if vfs_map:
        _reset_vfs(vfs_map)

    try:
        compiled = compile(user_code, "trace.py", "exec")
    except SyntaxError as se:
        return json.dumps({"ok": False, "error": f"SyntaxError on line {se.lineno}: {se.msg}"})

    obj_ids = {}
    def _stable_id(obj):
        if isinstance(obj, (list, dict, set)):
            key = id(obj)
            if key not in obj_ids:
                obj_ids[key] = f"obj#{len(obj_ids) + 1}"
            return obj_ids[key]
        return None

    def _safe_repr(v, seen=None, depth=0):
        if seen is None: seen = set()
        if depth > 4: return "..."
        if v is None or isinstance(v, (bool, int, float, str)):
            return repr(v)[:80]
        oid = id(v)
        if oid in seen:
            return "<circular ref>"
        seen.add(oid)
        try:
            if isinstance(v, list):
                body = ", ".join(_safe_repr(x, seen, depth + 1) for x in v[:8])
                return f"[{body}{', ...' if len(v) > 8 else ''}]"
            if isinstance(v, tuple):
                body = ", ".join(_safe_repr(x, seen, depth + 1) for x in v[:8])
                return f"({body}{', ...' if len(v) > 8 else ''})"
            if isinstance(v, dict):
                pairs = list(v.items())[:6]
                body = ", ".join(f"{_safe_repr(k, seen, depth+1)}: {_safe_repr(val, seen, depth+1)}" for k, val in pairs)
                return f"{{{body}{', ...' if len(v) > 6 else ''}}}"
            return repr(v)[:80]
        finally:
            seen.discard(oid)

    steps = []
    truncated = False
    stdout_buf = _CappedStream(_MAX_STDOUT)
    old_stdout = sys.stdout
    prev_vars_sig = {}
    call_stack = []
    src_lines = user_code.splitlines()

    def _snapshot_vars(loc):
        out = []
        id_counts = {}
        raw_items = []
        for k, v in loc.items():
            if k.startswith("__") or callable(v) or type(v).__name__ == "module":
                continue
            oid = _stable_id(v)
            if oid: id_counts[oid] = id_counts.get(oid, 0) + 1
            raw_items.append((k, v, oid))
        for k, v, oid in raw_items[:_MAX_ITEMS]:
            rep = _safe_repr(v)
            sig = (oid, rep)
            changed = prev_vars_sig.get(k) != sig
            entry = {
                "name": k,
                "type": type(v).__name__,
                "repr": rep,
                "changed": changed,
            }
            if oid:
                entry["objId"] = oid
                entry["isAlias"] = id_counts.get(oid, 0) > 1
            if isinstance(v, list):
                entry["items"] = [_safe_repr(x) for x in v[:_MAX_ITEMS]]
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            elif isinstance(v, dict):
                entry["entries"] = [{"k": str(dk), "v": _safe_repr(dv)} for dk, dv in list(v.items())[:_MAX_ITEMS]]
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            elif isinstance(v, str):
                entry["items"] = list(v[:_MAX_ITEMS])
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            out.append(entry)
            prev_vars_sig[k] = sig
        return out

    def _tracer(frame, event, arg):
        nonlocal truncated
        if frame.f_code.co_filename != "trace.py":
            return None
        if len(steps) >= _MAX_TRACE:
            truncated = True
            return None
        fn_name = frame.f_code.co_name
        lineno = frame.f_lineno
        if event == "call":
            if len(call_stack) < _MAX_FRAMES:
                call_stack.append({"fn": "<module>" if fn_name == "<module>" else fn_name, "line": lineno})
        line_text = src_lines[lineno - 1].strip() if 1 <= lineno <= len(src_lines) else ""
        step_obj = {
            "step": len(steps) + 1,
            "event": event,
            "line": lineno,
            "fn": "<module>" if fn_name == "<module>" else fn_name,
            "vars": _snapshot_vars(frame.f_locals),
            "stack": list(call_stack[:_MAX_FRAMES]),
            "stdout": stdout_buf.getvalue(),
            "note": (
                f"Entering {fn_name}()" if event == "call" and fn_name != "<module>"
                else f"Returning {_safe_repr(arg)} from {fn_name}()" if event == "return"
                else f"Exception: {arg[0].__name__}: {arg[1]}" if event == "exception"
                else f"About to run: {line_text}" if line_text
                else "Executing statement"
            ),
        }
        if event == "return":
            step_obj["returnValue"] = _safe_repr(arg)
            if call_stack: call_stack.pop()
        if event == "exception":
            step_obj["error"] = f"{arg[0].__name__}: {arg[1]}"
        steps.append(step_obj)
        return _tracer

    ns = {}
    sys.stdout = stdout_buf
    sys.settrace(_tracer)
    try:
        exec(compiled, ns)
    except Exception as ex:
        steps.append({
            "step": len(steps) + 1,
            "event": "exception",
            "line": traceback.extract_tb(ex.__traceback__)[-1].lineno if ex.__traceback__ else 1,
            "fn": "<module>",
            "vars": _snapshot_vars(ns),
            "stack": [],
            "stdout": stdout_buf.getvalue(),
            "error": "".join(traceback.format_exception_only(type(ex), ex)).strip(),
            "note": "Stopped on uncaught exception.",
        })
    finally:
        sys.settrace(None)
        sys.stdout = old_stdout

    return json.dumps({
        "ok": True,
        "steps": steps,
        "truncated": truncated,
        "totalCaptured": len(steps),
    })
`;

self.onmessage = async function (event) {
  const msg = event.data;
  if (!msg || typeof msg.id !== 'number') return;

  if (msg.type === 'init') {
    try {
      baseUrl = String(msg.baseUrl || '');
      const indexURL = baseUrl + '/vendor/pyodide/';
      importScripts(indexURL + 'pyodide.js');
      pyodide = await self.loadPyodide({ indexURL: indexURL });
      await pyodide.runPythonAsync(HARNESS_PY);
      lockWorkerGlobals();
      self.postMessage({ id: msg.id, type: 'init', ok: true });
    } catch (err) {
      self.postMessage({
        id: msg.id,
        type: 'init',
        ok: false,
        error: err && err.message ? String(err.message) : 'Failed to initialize Pyodide runtime.',
      });
    }
    return;
  }

  if (msg.type === 'eval' || msg.type === 'trace') {
    if (!pyodide) {
      self.postMessage({ id: msg.id, type: msg.type, ok: false, error: 'Pyodide runtime not initialized.' });
      return;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      pyodide.globals.set('_sozo_payload_json', JSON.stringify(msg.payload));
      const fn = msg.type === 'trace' ? '_trace_code(_sozo_payload_json)' : '_run_suite(_sozo_payload_json)';
      const rawJson = await pyodide.runPythonAsync(fn);
      pyodide.globals.delete('_sozo_payload_json');
      const parsed = JSON.parse(String(rawJson));
      parsed.executionMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      self.postMessage(Object.assign({ id: msg.id, type: msg.type }, parsed));
    } catch (err) {
      self.postMessage({
        id: msg.id,
        type: msg.type,
        ok: false,
        error: err && err.message ? String(err.message) : 'Python execution failed.',
      });
    }
  }
};
