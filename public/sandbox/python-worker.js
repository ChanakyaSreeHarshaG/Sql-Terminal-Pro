/* Disposable Pyodide Web Worker for SOZO Data Lab (Batch 6).
 * Features:
 * - Strict type-preserving fixture codec ($type: float/int/tuple/dict/set) and
 *   per-exercise comparePolicy ('strict' | 'numeric' | 'float_tol' | 'ordered' | 'unordered' | 'dict_strict').
 * - Parallel asset loading & reusable compiled WebAssembly.Module passed from sandbox iframe.
 * - Optional lazy loading of self-hosted Pandas 2.2.3 + NumPy 2.0.2 ONLY when requested.
 * - Isolated ephemeral VFS (/tmp/sozo_vfs) reset before every test case.
 * - Real CPython sys.settrace execution tracer (capped at 1,000 events).
 */
'use strict';

let pyodide = null;
let pandasReady = false;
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

def _decode_typed(val):
    if isinstance(val, list):
        return [_decode_typed(x) for x in val]
    if isinstance(val, dict):
        tag = val.get("$type")
        if tag == "float" and len(val) == 2 and "v" in val:
            return float(val["v"])
        if tag == "int" and len(val) == 2 and "v" in val:
            return int(val["v"])
        if tag == "tuple" and len(val) == 2 and "v" in val:
            return tuple(_decode_typed(x) for x in val["v"])
        if tag == "set" and len(val) == 2 and "v" in val:
            return set(_decode_typed(x) for x in val["v"])
        if tag == "dict" and len(val) == 2 and "items" in val:
            return {_decode_typed(k): _decode_typed(v) for k, v in val["items"]}
        return {k: _decode_typed(v) for k, v in val.items()}
    return val

def _is_num(x):
    return (not isinstance(x, bool)) and isinstance(x, (int, float))

def _compare(a, b, policy="strict"):
    # ALWAYS reject bool vs int/float confusion under every policy!
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b

    if policy == "numeric":
        if _is_num(a) and _is_num(b):
            if isinstance(a, float) and (math.isnan(a) or math.isinf(a)): return False
            if isinstance(b, float) and (math.isnan(b) or math.isinf(b)): return False
            return math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=1e-9)

    if policy == "float_tol":
        if _is_num(a) and _is_num(b):
            if isinstance(a, float) and (math.isnan(a) or math.isinf(a)): return False
            if isinstance(b, float) and (math.isnan(b) or math.isinf(b)): return False
            return math.isclose(float(a), float(b), rel_tol=1e-6, abs_tol=1e-6)

    if type(a) is not type(b):
        return False

    if a is None or isinstance(a, (str, int)):
        return a == b
    if isinstance(a, float):
        if math.isnan(a) or math.isinf(a) or math.isnan(b) or math.isinf(b):
            return False
        if policy == "float_tol":
            return math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-6)
        return a == b
    if isinstance(a, tuple):
        return len(a) == len(b) and all(_compare(x, y, policy) for x, y in zip(a, b))
    if isinstance(a, set):
        if len(a) != len(b): return False
        return all(any(_compare(x, y, policy) for y in b) for x in a)
    if isinstance(a, list):
        if len(a) != len(b): return False
        if policy == "unordered":
            used = [False] * len(b)
            for x in a:
                hit = False
                for j, y in enumerate(b):
                    if not used[j] and _compare(x, y, "strict"):
                        used[j] = True
                        hit = True
                        break
                if not hit: return False
            return True
        return all(_compare(x, y, policy) for x, y in zip(a, b))
    if isinstance(a, dict):
        if len(a) != len(b): return False
        if policy == "dict_strict":
            for k, v in a.items():
                if not any(type(k) is type(bk) and k == bk and _compare(v, bv, "strict") for bk, bv in b.items()):
                    return False
            return True
        # Match strict key types first; allow str<->int fallback ONLY when policy is numeric
        for k, v in a.items():
            matched_key = False
            for bk, bv in b.items():
                same_key = (type(k) is type(bk) and k == bk) or (policy == "numeric" and str(k) == str(bk))
                if same_key and _compare(v, bv, policy):
                    matched_key = True
                    break
            if not matched_key: return False
        return True
    return False

def _strict_eq(a, b):
    return _compare(a, b, "strict")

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
    if isinstance(v, set):
        return "<set:" + repr(sorted([repr(x) for x in list(v)[:20]]))[:120] + ">"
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
    policy = payload.get("comparePolicy") or "numeric"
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
            decoded_args = _decode_typed(case_obj["args"])
            decoded_exp = _decode_typed(case_obj["expected"])
            orig_args = copy.deepcopy(decoded_args)
            call_args = copy.deepcopy(decoded_args)
            actual = fn(*call_args)
            mutated = not _compare(call_args, orig_args, "strict")
            matched = _compare(actual, decoded_exp, policy) and not mutated
            return {
                "matched": matched,
                "mutated": mutated,
                "actual": _safe_json_value(actual),
                "expected": _safe_json_value(decoded_exp),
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
                        "index": idx + 1, "args": ex["args"], "expected": r["expected"],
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
    type_counts = {"list": 0, "dict": 0, "set": 0}
    def _alpha_label(idx):
        letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        if idx < 26:
            return letters[idx]
        return letters[idx % 26] + str(idx // 26 + 1)

    def _stable_id(obj):
        if isinstance(obj, list):
            key = id(obj)
            if key not in obj_ids:
                obj_ids[key] = f"List {_alpha_label(type_counts['list'])}"
                type_counts["list"] += 1
            return obj_ids[key]
        if isinstance(obj, dict):
            key = id(obj)
            if key not in obj_ids:
                obj_ids[key] = f"Dict {_alpha_label(type_counts['dict'])}"
                type_counts["dict"] += 1
            return obj_ids[key]
        if isinstance(obj, set):
            key = id(obj)
            if key not in obj_ids:
                obj_ids[key] = f"Set {_alpha_label(type_counts['set'])}"
                type_counts["set"] += 1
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
            if isinstance(v, set):
                items = list(v)[:8]
                body = ", ".join(_safe_repr(x, seen, depth + 1) for x in items)
                return f"{{{body}{', ...' if len(v) > 8 else ''}}}"
            return repr(v)[:80]
        finally:
            seen.discard(oid)

    steps = []
    truncated = False
    stdout_buf = _CappedStream(_MAX_STDOUT)
    old_stdout = sys.stdout
    call_stack = []
    pending_by_frame = {}
    src_lines = user_code.splitlines()

    def _snapshot_raw(loc):
        # Produces an immutable serialized snapshot immediately at capture time
        # so subsequent in-place mutations never corrupt prior step views!
        raw_items = []
        id_names = {}
        for k, v in loc.items():
            if k.startswith("__") or callable(v) or type(v).__name__ == "module":
                continue
            oid = _stable_id(v)
            if oid:
                id_names.setdefault(oid, []).append(k)
            raw_items.append((k, v, oid))
        snap = {}
        for k, v, oid in raw_items[:_MAX_ITEMS]:
            rep = _safe_repr(v)
            entry = {
                "name": k,
                "type": type(v).__name__,
                "repr": rep,
            }
            if oid:
                partners = [nm for nm in id_names.get(oid, []) if nm != k]
                entry["objId"] = oid
                entry["isAlias"] = len(partners) > 0
                if partners:
                    entry["aliasPartners"] = partners
            if isinstance(v, list):
                entry["items"] = [_safe_repr(x) for x in v[:_MAX_ITEMS]]
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            elif isinstance(v, set):
                entry["items"] = [_safe_repr(x) for x in list(v)[:_MAX_ITEMS]]
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            elif isinstance(v, dict):
                entry["entries"] = [{"k": str(dk), "v": _safe_repr(dv)} for dk, dv in list(v.items())[:_MAX_ITEMS]]
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            elif isinstance(v, str):
                entry["items"] = list(v[:_MAX_ITEMS])
                if len(v) > _MAX_ITEMS: entry["truncatedCount"] = len(v) - _MAX_ITEMS
            snap[k] = entry
        return snap

    def _diff_snapshots(prev_snap, cur_snap):
        out = []
        mutated_notes = []
        created_notes = []
        for k, entry in cur_snap.items():
            prev = prev_snap.get(k)
            rec = dict(entry)
            if prev is None:
                rec["changed"] = True
                created_notes.append(f"{k} = {rec['repr']}")
            elif prev.get("repr") != rec.get("repr") or prev.get("objId") != rec.get("objId"):
                rec["changed"] = True
                rec["previousValue"] = prev.get("repr")
                if prev.get("objId") and prev.get("objId") == rec.get("objId"):
                    rec["mutatedInPlace"] = True
                    mutated_notes.append(f"{k} ({rec['objId']} mutated: {prev.get('repr')} -> {rec['repr']})")
                else:
                    mutated_notes.append(f"{k}: {prev.get('repr')} -> {rec['repr']}")
            else:
                rec["changed"] = False
            out.append(rec)
        return out, created_notes, mutated_notes

    def _flush_frame(frame_key, loc, event="line", return_arg=None, exc_arg=None):
        nonlocal truncated
        pend = pending_by_frame.pop(frame_key, None)
        if pend is None:
            return
        if len(steps) >= _MAX_TRACE:
            truncated = True
            return
        cur_snap = _snapshot_raw(loc)
        vars_out, created_notes, mutated_notes = _diff_snapshots(pend["snap"], cur_snap)
        cur_stdout = stdout_buf.getvalue()
        added_stdout = cur_stdout[len(pend["stdout"]):]
        line_text = pend["lineText"]
        fn_name = pend["fn"]

        if event == "exception" and exc_arg is not None:
            note = f"Exception on line {pend['line']}: {exc_arg[0].__name__}: {exc_arg[1]}"
        elif event == "return" and fn_name != "<module>":
            note = f"Completed & returning {_safe_repr(return_arg)} from {fn_name}()"
        elif added_stdout:
            note = f"Completed: {line_text} -> printed {added_stdout.strip()[:60]}"
        elif mutated_notes:
            note = f"Completed: {line_text} ({'; '.join(mutated_notes[:3])})"
        elif created_notes:
            note = f"Completed: {line_text} ({'; '.join(created_notes[:3])})"
        else:
            note = f"Completed: {line_text}" if line_text else "Completed statement"

        step_obj = {
            "step": len(steps) + 1,
            "event": event,
            "completed": True,
            "line": pend["line"],
            "fn": fn_name,
            "vars": vars_out,
            "stack": list(pend["stack"][:_MAX_FRAMES]),
            "stdout": cur_stdout,
            "note": note,
        }
        if event == "return":
            step_obj["returnValue"] = _safe_repr(return_arg)
        if event == "exception" and exc_arg is not None:
            step_obj["error"] = f"{exc_arg[0].__name__}: {exc_arg[1]}"
        steps.append(step_obj)

    def _tracer(frame, event, arg):
        nonlocal truncated
        if frame.f_code.co_filename != "trace.py":
            return None
        if len(steps) >= _MAX_TRACE:
            truncated = True
            return None
        fk = id(frame)
        fn_name = "<module>" if frame.f_code.co_name == "<module>" else frame.f_code.co_name
        lineno = frame.f_lineno
        line_text = src_lines[lineno - 1].strip() if 1 <= lineno <= len(src_lines) else ""

        if event == "call":
            if len(call_stack) < _MAX_FRAMES:
                call_stack.append({"fn": fn_name, "line": lineno})
            if fn_name != "<module>":
                cur_snap = _snapshot_raw(frame.f_locals)
                steps.append({
                    "step": len(steps) + 1,
                    "event": "call",
                    "completed": False,
                    "line": lineno,
                    "fn": fn_name,
                    "vars": [dict(v, changed=True) for v in cur_snap.values()],
                    "stack": list(call_stack[:_MAX_FRAMES]),
                    "stdout": stdout_buf.getvalue(),
                    "note": f"About to run {fn_name}() at line {lineno}",
                })
            return _tracer

        if event == "line":
            _flush_frame(fk, frame.f_locals, "line")
            pending_by_frame[fk] = {
                "line": lineno,
                "fn": fn_name,
                "lineText": line_text,
                "snap": _snapshot_raw(frame.f_locals),
                "stdout": stdout_buf.getvalue(),
                "stack": list(call_stack),
            }
            return _tracer

        if event == "return":
            _flush_frame(fk, frame.f_locals, "return", return_arg=arg)
            if call_stack:
                call_stack.pop()
            return _tracer

        if event == "exception":
            _flush_frame(fk, frame.f_locals, "exception", exc_arg=arg)
            return _tracer

        return _tracer

    ns = {}
    sys.stdout = stdout_buf
    sys.settrace(_tracer)
    try:
        exec(compiled, ns)
    except Exception as ex:
        err_line = traceback.extract_tb(ex.__traceback__)[-1].lineno if ex.__traceback__ else 1
        err_msg = "".join(traceback.format_exception_only(type(ex), ex)).strip()
        if not steps or steps[-1].get("event") != "exception":
            steps.append({
                "step": len(steps) + 1,
                "event": "exception",
                "completed": True,
                "line": err_line,
                "fn": "<module>",
                "vars": list(_snapshot_raw(ns).values()),
                "stack": [],
                "stdout": stdout_buf.getvalue(),
                "error": err_msg,
                "note": f"Stopped on uncaught exception: {err_msg}",
            })
    finally:
        sys.settrace(None)
        # Flush any final pending line in global module frame
        for fk in list(pending_by_frame.keys()):
            _flush_frame(fk, ns, "line")
        sys.stdout = old_stdout

    return json.dumps({
        "ok": True,
        "steps": steps,
        "truncated": truncated,
        "totalCaptured": len(steps),
    })


class _ProgramStdin(io.StringIO):
    def __init__(self, text):
        super().__init__(text)
    def readline(self, size=-1):
        line = super().readline(size)
        if line == "":
            raise EOFError("EOF when reading a line")
        return line

def _normalize_program_output(text, compare_mode, allow_trailing_newline):
    s = str(text).replace("\\r\\n", "\\n").replace("\\r", "\\n")
    if compare_mode == "exact":
        return s
    if allow_trailing_newline and s.endswith("\\n"):
        s = s[:-1]
    if compare_mode == "whitespace_sensitive":
        # Preserve indentation and internal spacing; tolerate only trailing newline if configured
        return s
    if compare_mode == "rstrip":
        return "\\n".join(ln.rstrip() for ln in s.split("\\n"))
    if compare_mode == "normalized" or compare_mode == "numeric":
        return "\\n".join(ln.rstrip() for ln in s.split("\\n")).strip("\\n")
    return s

def _compare_program_output(actual, expected, compare_mode, allow_trailing_newline, tol=1e-6):
    a = _normalize_program_output(actual, compare_mode, allow_trailing_newline)
    b = _normalize_program_output(expected, compare_mode, allow_trailing_newline)
    if a == b:
        return True
    if compare_mode == "numeric":
        alines = [x.strip() for x in a.split("\\n") if x.strip() != ""]
        blines = [x.strip() for x in b.split("\\n") if x.strip() != ""]
        if len(alines) != len(blines):
            return False
        for al, bl in zip(alines, blines):
            if al == bl:
                continue
            try:
                af, bf = float(al), float(bl)
                if math.isnan(af) or math.isnan(bf) or not math.isclose(af, bf, rel_tol=tol, abs_tol=tol):
                    return False
            except ValueError:
                return False
        return True
    return False

def _run_program_suite(payload_json):
    payload = json.loads(payload_json)
    user_code = payload["code"]
    tests = payload.get("tests") or []
    mode = payload.get("mode") or "run"
    compare_mode = payload.get("compareMode") or "normalized"
    allow_nl = bool(payload.get("allowTrailingNewline", True))
    tol = float(payload.get("numericTolerance") or 1e-6)
    required_vars = payload.get("requiredVars") or {}
    vfs_map = payload.get("vfs") or {}
    custom_stdin = payload.get("customStdin")

    try:
        compiled = compile(user_code, "program.py", "exec")
    except SyntaxError as se:
        return json.dumps({
            "ok": False,
            "errorType": "SyntaxError",
            "line": se.lineno,
            "error": f"SyntaxError on line {se.lineno}: {se.msg}",
        })

    def _exec_program_one(stdin_text):
        _reset_vfs(vfs_map)
        out_buf = _CappedStream(_MAX_STDOUT)
        old_in, old_out = sys.stdin, sys.stdout
        sys.stdin = _ProgramStdin(str(stdin_text or ""))
        sys.stdout = out_buf
        ns = {"__name__": "__main__"}
        try:
            exec(compiled, ns)
            return {"ok": True, "stdout": out_buf.getvalue(), "truncated": out_buf.truncated, "ns": ns}
        except EOFError as eof:
            return {"ok": False, "errorType": "EOFError", "error": f"EOFError: {eof}", "stdout": out_buf.getvalue(), "line": _extract_user_lineno()}
        except Exception as ex:
            etype = type(ex).__name__
            msg = "".join(traceback.format_exception_only(type(ex), ex)).strip()
            return {"ok": False, "errorType": etype, "error": msg, "stdout": out_buf.getvalue(), "line": _extract_user_lineno()}
        finally:
            sys.stdin = old_in
            sys.stdout = old_out

    def _extract_user_lineno():
        tb = sys.exc_info()[2]
        last = None
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == "program.py":
                last = tb.tb_lineno
            tb = tb.tb_next
        return last

    # Custom Run mode with user-edited stdin (does NOT mark solved)
    if mode == "run" and custom_stdin is not None:
        r = _exec_program_one(custom_stdin)
        if not r["ok"]:
            return json.dumps({
                "ok": False,
                "errorType": r["errorType"],
                "error": r["error"],
                "line": r.get("line"),
                "stdout": r.get("stdout", ""),
            })
        pub0 = tests[0] if tests else None
        matched0 = _compare_program_output(r["stdout"], pub0["expectedOutput"], compare_mode, allow_nl, tol) if pub0 and str(custom_stdin) == str(pub0["stdin"]) else False
        return json.dumps({
            "ok": True,
            "mode": "run",
            "passedAll": False,
            "publicPassed": 1 if matched0 else 0,
            "publicTotal": len([t for t in tests if not t.get("hidden")]),
            "hiddenPassed": 0,
            "hiddenTotal": 0,
            "stdout": r["stdout"],
            "stdoutTruncated": r["truncated"],
            "actualByCase": [{
                "stdin": str(custom_stdin),
                "actual": r["stdout"],
                "expected": pub0["expectedOutput"] if pub0 else "",
                "passed": matched0,
                "hidden": False,
            }],
            "firstFailure": None,
        })

    # Standard test execution (Run runs public only; Check runs public + hidden)
    selected = tests if mode == "check" else [t for t in tests if not t.get("hidden")]
    if not selected and tests:
        selected = [tests[0]]

    pub_passed = 0
    pub_total = 0
    hid_passed = 0
    hid_total = 0
    first_failure = None
    first_stdout = ""
    first_trunc = False
    actual_by_case = []
    var_checks_failed = []

    for idx, tcase in enumerate(selected):
        is_hidden = bool(tcase.get("hidden"))
        if is_hidden:
            hid_total += 1
        else:
            pub_total += 1
        r = _exec_program_one(tcase.get("stdin", ""))
        if idx == 0:
            first_stdout = r.get("stdout", "")
            first_trunc = bool(r.get("truncated", False))
        if not r["ok"]:
            if not is_hidden:
                actual_by_case.append({
                    "stdin": tcase.get("stdin", ""),
                    "actual": r.get("stdout", ""),
                    "expected": tcase.get("expectedOutput", ""),
                    "passed": False,
                    "hidden": False,
                })
            if first_failure is None:
                first_failure = {
                    "index": idx + 1,
                    "stdin": "" if is_hidden else tcase.get("stdin", ""),
                    "expectedOutput": "" if is_hidden else tcase.get("expectedOutput", ""),
                    "actualOutput": r.get("stdout", ""),
                    "error": r["error"],
                    "errorType": r["errorType"],
                    "hidden": is_hidden,
                }
            continue

        out_match = _compare_program_output(r["stdout"], tcase.get("expectedOutput", ""), compare_mode, allow_nl, tol)
        vars_ok = True
        if idx == 0 and required_vars:
            for vk, vexp in required_vars.items():
                if vk not in r["ns"]:
                    vars_ok = False
                    var_checks_failed.append(f"Variable '{vk}' was not created.")
                elif r["ns"][vk] != vexp or (isinstance(vexp, bool) and type(r["ns"][vk]) is not bool):
                    vars_ok = False
                    var_checks_failed.append(f"Variable '{vk}' is {r['ns'][vk]!r}, expected {vexp!r}.")
        passed = out_match and vars_ok
        if passed:
            if is_hidden:
                hid_passed += 1
            else:
                pub_passed += 1
        elif first_failure is None:
            first_failure = {
                "index": idx + 1,
                "stdin": "" if is_hidden else tcase.get("stdin", ""),
                "expectedOutput": "" if is_hidden else tcase.get("expectedOutput", ""),
                "actualOutput": "" if is_hidden else r["stdout"],
                "hidden": is_hidden,
            }
        if not is_hidden:
            actual_by_case.append({
                "stdin": tcase.get("stdin", ""),
                "actual": r["stdout"],
                "expected": tcase.get("expectedOutput", ""),
                "passed": passed,
                "hidden": False,
            })

    passed_all = (pub_passed == pub_total) and (mode != "check" or hid_passed == hid_total) and len(var_checks_failed) == 0
    return json.dumps({
        "ok": True,
        "mode": mode,
        "passedAll": passed_all,
        "publicPassed": pub_passed,
        "publicTotal": pub_total,
        "hiddenPassed": hid_passed,
        "hiddenTotal": hid_total,
        "stdout": first_stdout,
        "stdoutTruncated": first_trunc,
        "actualByCase": actual_by_case,
        "firstFailure": first_failure,
        "varChecksFailed": var_checks_failed,
    })

def _trace_program(payload_json):
    payload = json.loads(payload_json)
    user_code = payload["code"]
    stdin_text = str(payload.get("stdin") or "")
    vfs_map = payload.get("vfs") or {}
    _reset_vfs(vfs_map)

    try:
        compiled = compile(user_code, "program.py", "exec")
    except SyntaxError as se:
        return json.dumps({"ok": False, "errorType": "SyntaxError", "line": se.lineno, "error": f"SyntaxError on line {se.lineno}: {se.msg}"})

    lines = user_code.splitlines()
    steps = []
    truncated = False
    out_buf = _CappedStream(_MAX_STDOUT)
    prev_vars = {}
    loop_counts = {}
    pending = [None]

    def _fmt_val(v):
        if isinstance(v, str):
            return repr(v)[:60]
        if isinstance(v, (int, float, bool)) or v is None:
            return repr(v)
        return repr(v)[:60]

    obj_ids = {}
    type_counts = {"list": 0, "dict": 0, "set": 0}
    def _alpha_lbl(idx):
        letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        return letters[idx] if idx < 26 else letters[idx % 26] + str(idx // 26 + 1)

    def _prog_oid(v):
        if isinstance(v, list):
            key = id(v)
            if key not in obj_ids:
                obj_ids[key] = f"List {_alpha_lbl(type_counts['list'])}"
                type_counts["list"] += 1
            return obj_ids[key]
        if isinstance(v, dict):
            key = id(v)
            if key not in obj_ids:
                obj_ids[key] = f"Dict {_alpha_lbl(type_counts['dict'])}"
                type_counts["dict"] += 1
            return obj_ids[key]
        if isinstance(v, set):
            key = id(v)
            if key not in obj_ids:
                obj_ids[key] = f"Set {_alpha_lbl(type_counts['set'])}"
                type_counts["set"] += 1
            return obj_ids[key]
        return None

    def _snapshot(loc):
        out = {}
        id_names = {}
        raw = []
        for k, v in loc.items():
            if k.startswith("__") or callable(v) or type(v).__name__ == "module":
                continue
            oid = _prog_oid(v)
            if oid:
                id_names.setdefault(oid, []).append(k)
            raw.append((k, v, oid))
        for k, v, oid in raw:
            partners = [nm for nm in id_names.get(oid, []) if nm != k] if oid else []
            out[k] = (type(v).__name__, _fmt_val(v), oid, partners)
        return out

    def _explain(code_line, old_s, new_s, stdout_added, event, exc_text=None):
        stripped = code_line.strip()
        if event == "exception":
            return f"Error occurred: {exc_text}", "error", None
        created = [k for k in new_s if k not in old_s]
        updated = [k for k in new_s if k in old_s and new_s[k][1] != old_s[k][1]]
        if stdout_added:
            clean = stdout_added.strip().replace("\\n", " | ")
            return f"Displayed output: {clean[:80]}", "output", None
        if stripped.startswith("for "):
            ln = pending[0]["line"] if pending[0] else 0
            cnt = loop_counts.get(ln, 0) + 1
            loop_counts[ln] = cnt
            if created:
                k = created[0]
                return f"Loop iteration {cnt}: {k} becomes {new_s[k][1]}.", "loop_iter", cnt
            if updated:
                k = updated[0]
                return f"Loop iteration {cnt}: {k} changes from {old_s[k][1]} to {new_s[k][1]}.", "loop_iter", cnt
            return f"Loop iteration {cnt}: executing '{stripped}'.", "loop_iter", cnt
        if stripped.startswith("while "):
            return f"Checked loop condition: {stripped[6:].rstrip(':')}", "loop_iter", None
        if stripped.startswith("if "):
            return f"Checked condition: {stripped[3:].rstrip(':')}", "if", None
        if stripped.startswith("elif "):
            return f"Checked elif condition: {stripped[5:].rstrip(':')}", "elif", None
        if stripped.startswith("else:"):
            return "Entered the else branch because earlier conditions were False.", "else", None
        if stripped.startswith("def "):
            return f"Defined function '{stripped[4:].split('(')[0]}'.", "func", None
        if created:
            parts = [f"created {k} = {new_s[k][1]}" for k in created[:2]]
            return "Variable " + ", ".join(parts) + ".", "assign", None
        if updated:
            parts = [f"{k}: {old_s[k][1]} -> {new_s[k][1]}" for k in updated[:2]]
            return "Updated " + ", ".join(parts) + ".", "assign", None
        if "print(" in stripped:
            return f"Prepared to display output with {stripped}.", "output", None
        return f"Executed: {stripped[:80]}", "assign", None

    def _flush(loc, event="line", exc_text=None):
        nonlocal truncated, prev_vars
        p = pending[0]
        if p is None:
            return
        if len(steps) >= 250:
            truncated = True
            return
        cur_s = _snapshot(loc)
        cur_out = out_buf.getvalue()
        added = cur_out[len(p["out"]):]
        note, branch, it = _explain(p["code"], p["vars"], cur_s, added, event, exc_text)
        var_list = []
        for k, tup in list(cur_s.items())[:25]:
            t, val, oid, partners = tup
            prev_pair = p["vars"].get(k)
            changed = (prev_pair is None) or (prev_pair[1] != val) or (prev_pair[2] != oid)
            var_entry = {
                "name": k,
                "type": t,
                "value": val,
                "previousValue": prev_pair[1] if prev_pair and changed else None,
                "changed": changed,
            }
            if oid:
                var_entry["objId"] = oid
                var_entry["isAlias"] = len(partners) > 0
                if partners:
                    var_entry["aliasPartners"] = partners
            var_list.append(var_entry)
        steps.append({
            "step": len(steps) + 1,
            "line": p["line"],
            "event": event,
            "codeLine": p["code"],
            "vars": var_list,
            "stdout": cur_out,
            "explanation": note,
            "branch": branch,
            "iteration": it,
        })
        prev_vars = cur_s
        pending[0] = None

    def _tracer(frame, event, arg):
        if frame.f_code.co_filename != "program.py":
            return _tracer
        if event == "line":
            _flush(frame.f_locals, "line")
            ln = frame.f_lineno
            cl = lines[ln - 1] if 1 <= ln <= len(lines) else ""
            pending[0] = {"line": ln, "code": cl, "vars": _snapshot(frame.f_locals), "out": out_buf.getvalue()}
        elif event == "return":
            _flush(frame.f_locals, "return")
        elif event == "exception":
            exc_type, exc_val, _ = arg
            _flush(frame.f_locals, "exception", f"{exc_type.__name__}: {exc_val}")
        return _tracer

    old_in, old_out = sys.stdin, sys.stdout
    sys.stdin = _ProgramStdin(stdin_text)
    sys.stdout = out_buf
    ns = {"__name__": "__main__"}
    try:
        sys.settrace(_tracer)
        exec(compiled, ns)
        sys.settrace(None)
        _flush(ns, "line")
        return json.dumps({
            "ok": True,
            "steps": steps,
            "truncated": truncated,
            "stdout": out_buf.getvalue(),
        })
    except Exception as ex:
        sys.settrace(None)
        etype = type(ex).__name__
        msg = "".join(traceback.format_exception_only(type(ex), ex)).strip()
        return json.dumps({
            "ok": False,
            "errorType": etype,
            "error": msg,
            "stdout": out_buf.getvalue(),
        })
    finally:
        sys.settrace(None)
        sys.stdin = old_in
        sys.stdout = old_out
`;
const PANDAS_HARNESS_PY = `
import numpy as np
import pandas as pd
import io, json, math, sys, traceback

_MAX_PREVIEW_ROWS = 200
_MAX_PREVIEW_COLS = 40

def _pd_versions():
    return json.dumps({
        "python": sys.version.split()[0],
        "pandas": pd.__version__,
        "numpy": np.__version__,
    })

def _cell_payload(val):
    if val is pd.NA:
        return {"k": "pdNA", "v": "<NA>"}
    if val is pd.NaT:
        return {"k": "NaT", "v": "NaT"}
    if val is None:
        return {"k": "none", "v": "None"}
    if isinstance(val, (bool, np.bool_)):
        return {"k": "bool", "v": "True" if bool(val) else "False"}
    if isinstance(val, (float, np.floating)):
        f = float(val)
        if math.isnan(f): return {"k": "nan", "v": "NaN"}
        if math.isinf(f): return {"k": "inf", "v": "inf" if f > 0 else "-inf"}
        return {"k": "num", "v": str(round(f, 6)).rstrip("0").rstrip(".") if f != int(f) else str(int(f))}
    if isinstance(val, (int, np.integer)):
        return {"k": "num", "v": str(int(val))}
    if isinstance(val, (pd.Timestamp,)):
        if pd.isna(val): return {"k": "NaT", "v": "NaT"}
        return {"k": "date", "v": val.strftime("%Y-%m-%d") if val.hour == 0 and val.minute == 0 and val.second == 0 else val.strftime("%Y-%m-%d %H:%M:%S")}
    if isinstance(val, str):
        if val == "": return {"k": "empty", "v": '""'}
        return {"k": "str", "v": val}
    try:
        if pd.isna(val): return {"k": "nan", "v": "NaN"}
    except Exception:
        pass
    return {"k": "str", "v": str(val)[:120]}

def _df_to_preview(obj, label="Result"):
    if isinstance(obj, pd.Series):
        df = obj.to_frame(name=str(obj.name) if obj.name is not None else "value")
        kind = "series"
    elif isinstance(obj, pd.DataFrame):
        df = obj
        kind = "dataframe"
    else:
        return {
            "kind": "scalar",
            "label": label,
            "value": _cell_payload(obj),
            "repr": repr(obj)[:500],
            "pyType": type(obj).__name__,
        }

    total_rows, total_cols = df.shape
    sub = df.iloc[:_MAX_PREVIEW_ROWS, :_MAX_PREVIEW_COLS]
    cols = []
    for c in sub.columns:
        s = sub[c]
        null_cnt = int(s.isna().sum())
        non_null = int(len(s) - null_cnt)
        is_num = pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s)
        try:
            uniq_cnt = int(s.nunique(dropna=True))
        except TypeError:
            uniq_cnt = int(s.dropna().astype(str).nunique())
        stats = {
            "name": str(c),
            "dtype": str(s.dtype),
            "nonNull": non_null,
            "nullCount": null_cnt,
            "unique": uniq_cnt,
        }
        if is_num and non_null > 0:
            stats["min"] = float(s.min())
            stats["max"] = float(s.max())
            stats["mean"] = round(float(s.mean()), 4)
            stats["median"] = round(float(s.median()), 4)
        else:
            vc = s.dropna().astype(str).value_counts().head(3)
            if len(vc) > 0:
                stats["top"] = [{"value": str(k), "count": int(v)} for k, v in vc.items()]
        cols.append(stats)

    index_vals = [str(x) for x in sub.index.tolist()]
    rows = []
    for ridx in range(len(sub)):
        rows.append([_cell_payload(sub.iat[ridx, cidx]) for cidx in range(len(sub.columns))])

    return {
        "kind": kind,
        "label": label,
        "shape": [int(total_rows), int(total_cols)],
        "columns": cols,
        "indexName": str(sub.index.name) if sub.index.name is not None else "",
        "index": index_vals,
        "rows": rows,
        "truncatedRows": total_rows > _MAX_PREVIEW_ROWS,
        "truncatedCols": total_cols > _MAX_PREVIEW_COLS,
    }

def _build_df_from_spec(spec):
    if isinstance(spec, dict) and spec.get("__df__"):
        df = pd.DataFrame(spec["rows"], columns=spec["columns"])
        for col, dt in (spec.get("dtypes") or {}).items():
            if dt == "datetime":
                df[col] = pd.to_datetime(df[col], errors="coerce")
            elif dt == "Int64":
                df[col] = pd.to_numeric(df[col], errors="coerce").astype("Int64")
            elif dt == "float64":
                df[col] = pd.to_numeric(df[col], errors="coerce").astype("float64")
            elif dt == "bool":
                df[col] = df[col].astype("bool")
            elif dt == "string":
                df[col] = df[col].astype("string")
        return df
    return spec

def _diff_frames(actual, expected, check_order=True, check_index=False):
    if not isinstance(actual, pd.DataFrame) or not isinstance(expected, pd.DataFrame):
        return {
            "compatible": False,
            "summary": f"Type mismatch: got {type(actual).__name__}, expected {type(expected).__name__}.",
            "missingCols": [],
            "extraCols": [],
            "colOrderMismatch": False,
            "missingRows": 0,
            "extraRows": 0,
        }
    act_cols = [str(c) for c in actual.columns]
    exp_cols = [str(c) for c in expected.columns]
    missing = [c for c in exp_cols if c not in act_cols]
    extra = [c for c in act_cols if c not in exp_cols]
    order_mismatch = (not missing and not extra and act_cols != exp_cols)
    if missing or extra:
        return {
            "compatible": False,
            "summary": "Column schemas do not match.",
            "missingCols": missing,
            "extraCols": extra,
            "colOrderMismatch": False,
            "missingRows": 0,
            "extraRows": 0,
        }
    row_diff = len(actual) - len(expected)
    issues = []
    if order_mismatch:
        issues.append("Column order differs from expected.")
    if row_diff < 0:
        issues.append(f"Missing {abs(row_diff)} row(s).")
    elif row_diff > 0:
        issues.append(f"{row_diff} extra row(s) returned.")
    if check_index and not actual.index.equals(expected.index):
        issues.append("Row index labels differ from expected.")
    return {
        "compatible": True,
        "summary": " ".join(issues) if issues else "Cell values differ from expected output.",
        "missingCols": [],
        "extraCols": [],
        "colOrderMismatch": order_mismatch,
        "missingRows": max(0, -row_diff),
        "extraRows": max(0, row_diff),
    }

def _compare_pd(actual, expected, opts):
    check_order = bool(opts.get("checkOrder", True))
    check_index = bool(opts.get("checkIndex", False))
    check_dtype = bool(opts.get("checkDtype", False))
    check_col_order = bool(opts.get("checkColOrder", True))
    tol = float(opts.get("atol", 1e-4))

    if isinstance(expected, pd.DataFrame):
        if not isinstance(actual, pd.DataFrame):
            return False, f"Expected DataFrame, got {type(actual).__name__}."
        a = actual.copy()
        e = expected.copy()
        if [str(c) for c in a.columns] != [str(c) for c in e.columns]:
            if not check_col_order and sorted([str(c) for c in a.columns]) == sorted([str(c) for c in e.columns]):
                a = a[e.columns]
            else:
                return False, "Column names or order do not match."
        if not check_index:
            a = a.reset_index(drop=True)
            e = e.reset_index(drop=True)
        if not check_order and len(a) == len(e) and len(a.columns) > 0:
            sort_cols = list(e.columns)
            a = a.assign(__sk=a[sort_cols].astype(str).agg("|".join, axis=1)).sort_values("__sk", kind="mergesort").drop(columns="__sk").reset_index(drop=True)
            e = e.assign(__sk=e[sort_cols].astype(str).agg("|".join, axis=1)).sort_values("__sk", kind="mergesort").drop(columns="__sk").reset_index(drop=True)
        try:
            pd.testing.assert_frame_equal(
                a, e,
                check_dtype=check_dtype,
                check_index_type=False,
                check_column_type=False,
                check_like=(not check_col_order),
                atol=tol,
                rtol=1e-4,
            )
            return True, None
        except AssertionError as ae:
            return False, str(ae).splitlines()[0][:240]

    if isinstance(expected, pd.Series):
        if not isinstance(actual, pd.Series):
            return False, f"Expected Series, got {type(actual).__name__}."
        a = actual.copy()
        e = expected.copy()
        if not check_index:
            a = a.reset_index(drop=True)
            e = e.reset_index(drop=True)
        try:
            pd.testing.assert_series_equal(a, e, check_dtype=check_dtype, check_names=False, atol=tol, rtol=1e-4)
            return True, None
        except AssertionError as ae:
            return False, str(ae).splitlines()[0][:240]

    # Scalar / dict / list / bool
    if isinstance(expected, bool):
        return (isinstance(actual, (bool, np.bool_)) and bool(actual) == expected), None
    if isinstance(expected, (int, float)):
        if isinstance(actual, (bool, np.bool_)) or not isinstance(actual, (int, float, np.number)):
            return False, f"Expected number, got {type(actual).__name__}."
        return math.isclose(float(actual), float(expected), rel_tol=1e-4, abs_tol=tol), None
    if isinstance(actual, (np.integer, np.floating)):
        actual = actual.item()
    return _compare(actual, expected, "numeric"), None

def _run_pandas_suite(payload_json):
    payload = json.loads(payload_json)
    user_code = payload["code"]
    ref_code = payload.get("refCode") or ""
    fn_name = payload["functionName"]
    inputs_spec = payload["inputs"]
    alt_inputs_spec = payload.get("altInputs") or []
    opts = payload.get("compareOptions") or {}
    mode = payload.get("mode", "run")

    stdout_buf = _CappedStream(_MAX_STDOUT)
    old_stdout = sys.stdout
    sys.stdout = stdout_buf

    try:
        try:
            user_compiled = compile(user_code, "main.py", "exec")
        except SyntaxError as se:
            return json.dumps({"ok": False, "error": f"SyntaxError on line {se.lineno}: {se.msg}", "stdout": stdout_buf.getvalue()})

        def _invoke(compiled_src, spec_dict):
            ns = {"pd": pd, "np": np}
            exec(compiled_src, ns)
            fn = ns.get(fn_name)
            if not callable(fn):
                raise RuntimeError(f"Function '{fn_name}' is not defined or not callable.")
            kwargs = {k: _build_df_from_spec(v) for k, v in spec_dict.items()}
            return fn(**kwargs)

        ref_compiled = compile(ref_code, "ref.py", "exec") if ref_code else None
        actual_out = _invoke(user_compiled, inputs_spec)
        expected_out = _invoke(ref_compiled, inputs_spec) if ref_compiled else None

        matched_primary = False
        err_primary = None
        diff_info = None
        if expected_out is not None:
            matched_primary, err_primary = _compare_pd(actual_out, expected_out, opts)
            if not matched_primary:
                diff_info = _diff_frames(actual_out, expected_out, bool(opts.get("checkOrder", True)), bool(opts.get("checkIndex", False)))

        alt_passed = 0
        alt_total = len(alt_inputs_spec) if mode == "check" else 0
        alt_error = None
        if mode == "check" and ref_compiled:
            for alt_spec in alt_inputs_spec:
                try:
                    a_out = _invoke(user_compiled, alt_spec)
                    e_out = _invoke(ref_compiled, alt_spec)
                    ok_alt, msg_alt = _compare_pd(a_out, e_out, opts)
                    if ok_alt:
                        alt_passed += 1
                    elif alt_error is None:
                        alt_error = msg_alt or "Alternate dataset output mismatch."
                except Exception as ex:
                    if alt_error is None:
                        alt_error = "".join(traceback.format_exception_only(type(ex), ex)).strip()

        passed_all = matched_primary and (mode != "check" or alt_passed == alt_total)
        return json.dumps({
            "ok": True,
            "mode": mode,
            "passedAll": passed_all,
            "primaryMatched": matched_primary,
            "primaryError": err_primary,
            "altPassed": alt_passed,
            "altTotal": alt_total,
            "altError": alt_error,
            "actualPreview": _df_to_preview(actual_out, "Output"),
            "expectedPreview": _df_to_preview(expected_out, "Expected") if expected_out is not None else None,
            "diff": diff_info,
            "stdout": stdout_buf.getvalue(),
            "stdoutTruncated": stdout_buf.truncated,
        })
    except Exception as ex:
        return json.dumps({
            "ok": False,
            "error": "".join(traceback.format_exception_only(type(ex), ex)).strip(),
            "stdout": stdout_buf.getvalue(),
        })
    finally:
        sys.stdout = old_stdout

def _viz_pandas_steps(payload_json):
    payload = json.loads(payload_json)
    stages = payload.get("stages") or []
    inputs_spec = payload.get("inputs") or {}
    out_steps = []
    for st in stages:
        try:
            ns = {"pd": pd, "np": np}
            for k, v in inputs_spec.items():
                ns[k] = _build_df_from_spec(v)
            val = eval(st["expr"], ns) if st.get("kind") == "expr" else None
            if st.get("kind") == "exec":
                exec(st["code"], ns)
                val = ns.get(st.get("target", "result"))
            out_steps.append({
                "title": st["title"],
                "explanation": st["explanation"],
                "code": st.get("code") or st.get("expr") or "",
                "highlightCols": st.get("highlightCols") or [],
                "preview": _df_to_preview(val, st["title"]),
            })
        except Exception as ex:
            return json.dumps({"ok": False, "error": str(ex)})
    return json.dumps({"ok": True, "steps": out_steps})

import ast as _pd_ast

def _classify_pd_op(src):
    low = src.lower()
    ops = []
    if ".merge(" in low or "pd.merge(" in low: ops.append("merge")
    if ".groupby(" in low: ops.append("groupby")
    if ".explode(" in low: ops.append("explode")
    if ".fillna(" in low or ".dropna(" in low or ".isna(" in low: ops.append("missing")
    if ".sort_values(" in low or ".sort_index(" in low: ops.append("sort")
    if "[" in src and ("==" in src or ">" in src or "<" in src or ".isin(" in src or ".query(" in src or ".loc[" in src):
        ops.append("filter")
    if "=" in src and not src.strip().startswith("return"):
        ops.append("assign")
    if src.count(".") >= 2:
        ops.append("chain")
    if src.strip().startswith("return"):
        ops.append("return")
    return ops or ["transform"]

def _df_meta_summary(val):
    if isinstance(val, pd.DataFrame):
        return {
            "shape": [int(val.shape[0]), int(val.shape[1])],
            "cols": [str(c) for c in val.columns.tolist()],
            "nulls": int(val.isna().sum().sum()),
            "dups": int(val.duplicated().sum()) if len(val) > 0 else 0,
        }
    if isinstance(val, pd.Series):
        return {
            "shape": [int(val.shape[0]), 1],
            "cols": [str(val.name if val.name is not None else "value")],
            "nulls": int(val.isna().sum()),
            "dups": int(val.duplicated().sum()) if len(val) > 0 else 0,
        }
    return None

def _viz_pandas_user_code(payload_json):
    payload = json.loads(payload_json)
    user_code = str(payload.get("code") or "")
    fn_name = str(payload.get("functionName") or "").strip()
    inputs_spec = payload.get("inputs") or {}
    MAX_STEPS = 25

    if not user_code.strip():
        return json.dumps({"ok": False, "error": "Write Pandas code first before visualizing.", "unsupportedConstructs": []})

    try:
        tree = _pd_ast.parse(user_code, filename="user_pandas.py")
    except SyntaxError as se:
        return json.dumps({"ok": False, "error": f"SyntaxError on line {se.lineno}: {se.msg}", "unsupportedConstructs": []})

    target_fn = None
    for node in tree.body:
        if isinstance(node, _pd_ast.FunctionDef) and node.name == fn_name:
            target_fn = node
            break
    if target_fn is None:
        return json.dumps({
            "ok": False,
            "error": f"Could not find function '{fn_name}' in your editor.",
            "unsupportedConstructs": ["missing-target-function"],
        })

    # Inspect unsupported constructs inside the function body honestly (never silently fake!)
    unsupported = []
    for node in _pd_ast.walk(target_fn):
        if isinstance(node, (_pd_ast.AsyncFunctionDef, _pd_ast.ClassDef)):
            unsupported.append(type(node).__name__)
        elif isinstance(node, _pd_ast.While):
            unsupported.append("while-loop")
        elif isinstance(node, _pd_ast.Try):
            unsupported.append("try/except")
        elif isinstance(node, _pd_ast.FunctionDef) and node is not target_fn:
            unsupported.append("nested-function")
        elif isinstance(node, _pd_ast.Call) and isinstance(node.func, _pd_ast.Name) and node.func.id in ("eval", "exec", "open"):
            unsupported.append(node.func.id)
    if unsupported:
        uniq = sorted(set(unsupported))
        return json.dumps({
            "ok": False,
            "error": f"Learner-code visualization does not instrument: {', '.join(uniq)}. Try Run/Check for actual results or switch to Guided examples.",
            "unsupportedConstructs": uniq,
        })

    src_lines = user_code.splitlines()
    out_steps = []
    truncated = [False]
    last_meta = [None]

    def _record_step(title, explanation, code_snippet, val, op_tags, lineno):
        if len(out_steps) >= MAX_STEPS:
            truncated[0] = True
            return val
        is_df_or_ser = isinstance(val, (pd.DataFrame, pd.Series))
        is_return_step = "return" in (op_tags or [])
        if not is_df_or_ser and not is_return_step:
            return val
        meta = _df_meta_summary(val) if is_df_or_ser else None
        prev_m = last_meta[0]
        deltas = None
        highlight_cols = []
        if meta and prev_m:
            cols_added = [c for c in meta["cols"] if c not in prev_m["cols"]]
            cols_removed = [c for c in prev_m["cols"] if c not in meta["cols"]]
            deltas = {
                "rowsDelta": meta["shape"][0] - prev_m["shape"][0],
                "colsAdded": cols_added,
                "colsRemoved": cols_removed,
                "nullsDelta": meta["nulls"] - prev_m["nulls"],
                "dupCount": meta["dups"],
            }
            highlight_cols = cols_added[:6]
        if meta is not None:
            last_meta[0] = meta
        preview_obj = _df_to_preview(val.copy(), title) if is_df_or_ser else _df_to_preview(val, title)
        final_expl = explanation if is_df_or_ser else f"Returned {type(val).__name__}: {repr(val)[:80]}"
        final_ops = op_tags if is_df_or_ser else list(op_tags or []) + [type(val).__name__]
        out_steps.append({
            "title": title,
            "explanation": final_expl,
            "code": code_snippet,
            "line": lineno,
            "ops": final_ops,
            "highlightCols": highlight_cols,
            "deltas": deltas,
            "preview": preview_obj,
        })
        return val

    # Build fresh deep-copied inputs & record initial Input step(s)
    args_kwargs = {}
    for k, v in inputs_spec.items():
        df_copy = _build_df_from_spec(v).copy(deep=True)
        args_kwargs[k] = df_copy
        _record_step(
            f"Input: {k}",
            f"Fresh copy of input dataset '{k}' ({df_copy.shape[0]} rows × {df_copy.shape[1]} cols).",
            f"{k}  # input DataFrame",
            df_copy,
            ["input"],
            target_fn.lineno,
        )

    # AST-instrument top-level statements inside target_fn (single execution — NO double eval!)
    new_body = []
    for stmt in target_fn.body:
        ln = getattr(stmt, "lineno", target_fn.lineno)
        end_ln = getattr(stmt, "end_lineno", ln)
        snippet = "\\n".join(src_lines[ln - 1:end_ln]).strip()
        ops = _classify_pd_op(snippet)
        new_body.append(stmt)
        if isinstance(stmt, _pd_ast.Assign) and len(stmt.targets) == 1:
            tgt = stmt.targets[0]
            if isinstance(tgt, _pd_ast.Name):
                tname = tgt.id
                rec_stmt = _pd_ast.Expr(
                    value=_pd_ast.Call(
                        func=_pd_ast.Name(id="_sozo_pd_rec", ctx=_pd_ast.Load()),
                        args=[
                            _pd_ast.Constant(value=f"Assign {tname}"),
                            _pd_ast.Constant(value=f"Updated '{tname}' via {', '.join(ops)}."),
                            _pd_ast.Constant(value=snippet[:240]),
                            _pd_ast.Name(id=tname, ctx=_pd_ast.Load()),
                            _pd_ast.List(elts=[_pd_ast.Constant(value=o) for o in ops], ctx=_pd_ast.Load()),
                            _pd_ast.Constant(value=ln),
                        ],
                        keywords=[],
                    )
                )
                new_body.append(rec_stmt)
            elif isinstance(tgt, _pd_ast.Subscript) and isinstance(tgt.value, _pd_ast.Name):
                tname = tgt.value.id
                rec_stmt = _pd_ast.Expr(
                    value=_pd_ast.Call(
                        func=_pd_ast.Name(id="_sozo_pd_rec", ctx=_pd_ast.Load()),
                        args=[
                            _pd_ast.Constant(value=f"Update column on {tname}"),
                            _pd_ast.Constant(value=f"Column mutation on '{tname}' (line {ln})."),
                            _pd_ast.Constant(value=snippet[:240]),
                            _pd_ast.Name(id=tname, ctx=_pd_ast.Load()),
                            _pd_ast.List(elts=[_pd_ast.Constant(value="assign")], ctx=_pd_ast.Load()),
                            _pd_ast.Constant(value=ln),
                        ],
                        keywords=[],
                    )
                )
                new_body.append(rec_stmt)
        elif isinstance(stmt, _pd_ast.Return) and stmt.value is not None:
            # Wrap return value ONCE in _sozo_pd_rec(ret) so expression is evaluated strictly once!
            new_body.pop()
            wrapped = _pd_ast.Return(
                value=_pd_ast.Call(
                    func=_pd_ast.Name(id="_sozo_pd_rec", ctx=_pd_ast.Load()),
                    args=[
                        _pd_ast.Constant(value="Return result"),
                        _pd_ast.Constant(value=f"Final returned object (line {ln})."),
                        _pd_ast.Constant(value=snippet[:240]),
                        stmt.value,
                        _pd_ast.List(elts=[_pd_ast.Constant(value=o) for o in ops], ctx=_pd_ast.Load()),
                        _pd_ast.Constant(value=ln),
                    ],
                    keywords=[],
                )
            )
            new_body.append(wrapped)

    target_fn.body = new_body
    _pd_ast.fix_missing_locations(tree)

    ns = {"pd": pd, "np": np, "_sozo_pd_rec": _record_step}
    stdout_buf = _CappedStream(_MAX_STDOUT)
    old_stdout = sys.stdout
    sys.stdout = stdout_buf
    try:
        compiled = compile(tree, "user_pandas.py", "exec")
        exec(compiled, ns)
        fn = ns.get(fn_name)
        if not callable(fn):
            return json.dumps({"ok": False, "error": f"'{fn_name}' is not callable.", "unsupportedConstructs": []})
        final_val = fn(**args_kwargs)
        # If no explicit Return captured final frame or scalar, record it honestly
        if not out_steps or out_steps[-1]["title"] != "Return result":
            _record_step("Return result", f"Final output returned ({type(final_val).__name__}).", "return", final_val, ["return"], target_fn.lineno)
        return json.dumps({
            "ok": True,
            "mode": "user_ast",
            "steps": out_steps,
            "truncated": truncated[0],
            "supportedOps": sorted({o for s in out_steps for o in s.get("ops", [])}),
            "stdout": stdout_buf.getvalue(),
        })
    except Exception as ex:
        return json.dumps({
            "ok": False,
            "error": "".join(traceback.format_exception_only(type(ex), ex)).strip(),
            "unsupportedConstructs": [],
        })
    finally:
        sys.stdout = old_stdout
`;

self.onmessage = async function (event) {
  const msg = event.data;
  if (!msg || typeof msg.id !== 'number') return;

  if (msg.type === 'init') {
    try {
      const tStart = performance.now();
      baseUrl = String(msg.baseUrl || '');
      const indexURL = baseUrl + '/vendor/pyodide/';
      const tScript0 = performance.now();
      importScripts(indexURL + 'pyodide.js');
      const scriptLoadMs = Math.round(performance.now() - tScript0);

      const loadOpts = { indexURL: indexURL };
      let wasmReused = false;
      if (msg.wasmModule) {
        wasmReused = true;
        loadOpts.instantiateWasm = function (imports, callback) {
          WebAssembly.instantiate(msg.wasmModule, imports).then(function (inst) {
            callback(inst, msg.wasmModule);
          });
          return {};
        };
      }

      const tPy0 = performance.now();
      pyodide = await self.loadPyodide(loadOpts);
      const pyodideInitMs = Math.round(performance.now() - tPy0);

      const tHar0 = performance.now();
      await pyodide.runPythonAsync(HARNESS_PY);
      const harnessInitMs = Math.round(performance.now() - tHar0);

      // Keep fetch unlocked ONLY long enough if caller explicitly asks for Pandas later?
      // Security: lock XHR/WS/EventSource immediately; allow controlled internal loader ONLY
      // via saved reference before locking global self.fetch!
      self.__sozoLoadPandasRef = async function () {
        await pyodide.loadPackage(['six', 'pytz', 'python-dateutil', 'numpy', 'pandas']);
        await pyodide.runPythonAsync(PANDAS_HARNESS_PY);
        const vers = JSON.parse(String(await pyodide.runPythonAsync('_pd_versions()')));
        pandasReady = true;
        return vers;
      };
      // Lock globals strictly right now; Pandas wheel loader uses pyodide's captured fetch OR explicit wheel load
      const totalInitMs = Math.round(performance.now() - tStart);
      self.postMessage({
        id: msg.id,
        type: 'init',
        ok: true,
        metrics: { scriptLoadMs, pyodideInitMs, harnessInitMs, totalInitMs, wasmReused },
      });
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

  if (msg.type === 'load_pandas') {
    if (!pyodide) {
      self.postMessage({ id: msg.id, type: 'load_pandas', ok: false, error: 'Pyodide not initialized.' });
      return;
    }
    try {
      const t0 = performance.now();
      const indexURL = baseUrl + '/vendor/pyodide/';
      const wheels = [
        'six-1.16.0-py2.py3-none-any.whl',
        'pytz-2024.1-py2.py3-none-any.whl',
        'python_dateutil-2.9.0.post0-py2.py3-none-any.whl',
        'numpy-2.0.2-cp312-cp312-pyodide_2024_0_wasm32.whl',
        'pandas-2.2.3-cp312-cp312-pyodide_2024_0_wasm32.whl',
      ];
      if (!pandasReady) {
        await pyodide.loadPackage(wheels.map((w) => indexURL + w));
        await pyodide.runPythonAsync(PANDAS_HARNESS_PY);
        pandasReady = true;
      }
      const versions = JSON.parse(String(await pyodide.runPythonAsync('_pd_versions()')));
      versions.pyodide = pyodide.version || '0.27.7';
      lockWorkerGlobals();
      self.postMessage({
        id: msg.id,
        type: 'load_pandas',
        ok: true,
        versions,
        loadMs: Math.round(performance.now() - t0),
      });
    } catch (err) {
      self.postMessage({
        id: msg.id,
        type: 'load_pandas',
        ok: false,
        error: err && err.message ? String(err.message) : 'Failed to load Pandas stack.',
      });
    }
    return;
  }

  if (msg.type === 'lock') {
    lockWorkerGlobals();
    self.postMessage({ id: msg.id, type: 'lock', ok: true });
    return;
  }

  if (msg.type === 'eval' || msg.type === 'trace' || msg.type === 'pandas_eval' || msg.type === 'pandas_viz' || msg.type === 'pandas_viz_user' || msg.type === 'program_eval' || msg.type === 'program_trace') {
    if (!pyodide) {
      self.postMessage({ id: msg.id, type: msg.type, ok: false, error: 'Pyodide runtime not initialized.' });
      return;
    }
    if ((msg.type === 'pandas_eval' || msg.type === 'pandas_viz' || msg.type === 'pandas_viz_user') && !pandasReady) {
      self.postMessage({ id: msg.id, type: msg.type, ok: false, error: 'Pandas runtime is not loaded yet.' });
      return;
    }
    const t0 = performance.now();
    try {
      pyodide.globals.set('_sozo_payload_json', JSON.stringify(msg.payload));
      const fnMap = {
        eval: '_run_suite(_sozo_payload_json)',
        trace: '_trace_code(_sozo_payload_json)',
        pandas_eval: '_run_pandas_suite(_sozo_payload_json)',
        pandas_viz: '_viz_pandas_steps(_sozo_payload_json)',
        pandas_viz_user: '_viz_pandas_user_code(_sozo_payload_json)',
        program_eval: '_run_program_suite(_sozo_payload_json)',
        program_trace: '_trace_program(_sozo_payload_json)',
      };
      const rawJson = await pyodide.runPythonAsync(fnMap[msg.type]);
      pyodide.globals.delete('_sozo_payload_json');
      const parsed = JSON.parse(String(rawJson));
      parsed.executionMs = Math.round(performance.now() - t0);
      self.postMessage(Object.assign({ id: msg.id, type: msg.type }, parsed));
    } catch (err) {
      self.postMessage({
        id: msg.id,
        type: msg.type,
        ok: false,
        error: err && err.message ? String(err.message) : 'Execution failed.',
      });
    }
  }
};
