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
            entry = {"name": k, "type": type(v).__name__, "repr": rep, "changed": changed}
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
        if event == "call" and len(call_stack) < _MAX_FRAMES:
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

  if (msg.type === 'eval' || msg.type === 'trace' || msg.type === 'pandas_eval' || msg.type === 'pandas_viz') {
    if (!pyodide) {
      self.postMessage({ id: msg.id, type: msg.type, ok: false, error: 'Pyodide runtime not initialized.' });
      return;
    }
    if ((msg.type === 'pandas_eval' || msg.type === 'pandas_viz') && !pandasReady) {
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
