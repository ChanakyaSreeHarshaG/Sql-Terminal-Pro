/* Disposable Pyodide Web Worker for SOZO Data Lab.
 * Runs inside an opaque-origin sandboxed iframe (`sandbox="allow-scripts"`).
 * Evaluates learner Python with fresh namespace per test, deepcopy inputs,
 * strict recursive type equality (bool != int), input-mutation detection,
 * and capped stdout capture.
 */
'use strict';

let pyodide = null;
let baseUrl = '';
const MAX_STDOUT_CHARS = 16384;

// Lock down outbound network/storage APIs inside worker AFTER Pyodide runtime loads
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
import copy, io, json, math, sys, traceback

_MAX_STDOUT = ${MAX_STDOUT_CHARS}

def _strict_eq(a, b):
    if type(a) is not type(b):
        return False
    if a is None or isinstance(a, (bool, str, int)):
        return a == b
    if isinstance(a, float):
        if math.isnan(a) or math.isinf(a) or math.isnan(b) or math.isinf(b):
            return False
        return a == b
    if isinstance(a, list):
        return len(a) == len(b) and all(_strict_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        if len(a) != len(b):
            return False
        for k, v in a.items():
            if not any(type(k) is type(bk) and k == bk and _strict_eq(v, bv) for bk, bv in b.items()):
                return False
        return True
    return False

def _safe_json_value(v):
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        if math.isnan(v):
            return "NaN"
        if math.isinf(v):
            return "Infinity" if v > 0 else "-Infinity"
        return v
    if isinstance(v, list):
        return [_safe_json_value(x) for x in v[:200]]
    if isinstance(v, tuple):
        return "<tuple:" + repr(v)[:120] + ">"
    if isinstance(v, dict):
        out = {}
        for i, (k, val) in enumerate(v.items()):
            if i >= 100:
                break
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
        if not s:
            return 0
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
                    return json.dumps({
                        "ok": False,
                        "error": r["err"],
                        "stdout": stdout_buf.getvalue(),
                    })
                if r["matched"]:
                    examples_passed += 1
                elif first_fail is None:
                    first_fail = {
                        "index": idx + 1,
                        "args": ex["args"],
                        "expected": ex["expected"],
                        "actual": r["actual"],
                        "inputMutated": r["mutated"],
                    }
            except Exception as ex_err:
                tb = traceback.format_exception_only(type(ex_err), ex_err)
                msg = "".join(tb).strip()
                if first_fail is None:
                    first_fail = {
                        "index": idx + 1,
                        "args": ex["args"],
                        "expected": ex["expected"],
                        "error": msg,
                    }

        hidden_passed = 0
        hidden_total = len(hidden) if mode == "check" else 0
        hidden_fail_summary = None
        if mode == "check":
            first_hid_err = None
            for h in hidden:
                try:
                    r = _exec_one(h)
                    if "err" in r:
                        return json.dumps({
                            "ok": False,
                            "error": r["err"],
                            "stdout": stdout_buf.getvalue(),
                        })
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

  if (msg.type === 'eval') {
    if (!pyodide) {
      self.postMessage({ id: msg.id, type: 'eval', ok: false, error: 'Pyodide runtime not initialized.' });
      return;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      pyodide.globals.set('_sozo_payload_json', JSON.stringify(msg.payload));
      const rawJson = await pyodide.runPythonAsync('_run_suite(_sozo_payload_json)');
      pyodide.globals.delete('_sozo_payload_json');
      const parsed = JSON.parse(String(rawJson));
      parsed.executionMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      self.postMessage(Object.assign({ id: msg.id, type: 'eval' }, parsed));
    } catch (err) {
      self.postMessage({
        id: msg.id,
        type: 'eval',
        ok: false,
        error: err && err.message ? String(err.message) : 'Python execution failed.',
      });
    }
    return;
  }
};
