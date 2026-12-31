'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  History,
  Layers,
  Terminal,
  X,
} from 'lucide-react';
import type { PythonSandboxClient } from '@/lib/python/runnerClient';
import type { PythonTraceError, PythonTraceResult, PythonTraceVar } from '@/lib/python/types';
import SharedPlaybackBar from '@/components/visualizer/SharedPlaybackBar';
import type { VizPlaybackSpeed } from '@/lib/visualizer/types';

export interface PythonVizPreset {
  id: string;
  label: string;
  concept: string;
  code: string;
}

export const PYTHON_VIZ_PRESETS: PythonVizPreset[] = [
  {
    id: 'variables',
    label: 'Variables',
    concept: 'Assignment & updates',
    code: `price = 120
discount = 15
final = price - discount
label = f"Total: {final}"
print(label)`,
  },
  {
    id: 'loop',
    label: 'Loop',
    concept: 'Running accumulator',
    code: `nums = [4, 7, 2, 9]
total = 0
for n in nums:
    total += n
print("sum =", total)`,
  },
  {
    id: 'list',
    label: 'List',
    concept: 'Indexed cells & mutation',
    code: `items = ["a", "b", "c"]
items.append("d")
items[1] = "B"
print(items)`,
  },
  {
    id: 'dict',
    label: 'Dictionary',
    concept: 'Frequency counter',
    code: `counts = {}
for ch in "sozo":
    counts[ch] = counts.get(ch, 0) + 1
print(counts)`,
  },
  {
    id: 'mutability',
    label: 'Mutability',
    concept: 'References & aliasing',
    code: `a = [1, 2]
b = a
c = list(a)
b.append(3)
print(a, b, c)`,
  },
  {
    id: 'recursion',
    label: 'Recursion',
    concept: 'Call stack unwind',
    code: `def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)

result = factorial(4)
print(result)`,
  },
  {
    id: 'binary-search',
    label: 'Binary search',
    concept: 'Shrink search window',
    code: `arr = [2, 5, 8, 12, 16, 23]
target = 12
lo, hi = 0, len(arr) - 1
found = -1
while lo <= hi:
    mid = (lo + hi) // 2
    if arr[mid] == target:
        found = mid
        break
    elif arr[mid] < target:
        lo = mid + 1
    else:
        hi = mid - 1
print("found at", found)`,
  },
];

interface PythonVisualizerModalProps {
  open: boolean;
  clientRef: React.RefObject<PythonSandboxClient | null>;
  userCode: string;
  userFunctionName: string;
  sampleArgsRepr?: string;
  vfs?: Record<string, string>;
  initialMode?: 'user' | 'preset';
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

function buildRunnableUserSnippet(
  userCode: string,
  fnName: string,
  sampleArgsRepr?: string
): { code: string; autoCalled: boolean } {
  const trimmed = userCode.trim();
  if (!trimmed) return { code: '', autoCalled: false };
  // If user code already invokes the function at top-level or has print(), keep as-is.
  const hasTopLevelCall = new RegExp(`^(?!def\\s).*\\b${fnName}\\s*\\(`, 'm').test(trimmed);
  if (hasTopLevelCall || !trimmed.includes(`def ${fnName}`)) {
    return { code: trimmed, autoCalled: false };
  }
  const argsStr = sampleArgsRepr ?? '';
  return {
    code: `${trimmed}\n\n# Visualizer auto-call using first visible example\n_result = ${fnName}(${argsStr})\nprint("=>", _result)`,
    autoCalled: true,
  };
}

function VariableVisualCard({
  v,
  selected,
  onSelect,
}: {
  v: PythonTraceVar;
  selected?: boolean;
  onSelect?: (name: string) => void;
}) {
  const isString = v.type === 'str' && v.repr.length >= 2 && v.repr.length <= 28;
  const unquoted = isString ? v.repr.slice(1, -1) : '';

  return (
    <button
      type="button"
      onClick={() => onSelect?.(v.name)}
      aria-pressed={Boolean(selected)}
      className="w-full text-left rounded-[6px] border p-2.5 transition-colors duration-150 cursor-pointer"
      style={{
        backgroundColor: v.changed ? 'var(--accent-soft)' : 'var(--bg-header)',
        borderColor: selected ? 'var(--accent)' : v.changed ? 'var(--accent-border)' : 'var(--border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[12px]">
          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {v.name}
          </span>
          <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            {v.type}
          </span>
          {v.objId && (
            <span
              className="rounded-[3px] border px-1 py-0 text-[10px]"
              style={{
                borderColor: v.isAlias ? 'var(--warn-border)' : 'var(--border)',
                backgroundColor: v.isAlias ? 'var(--warn-soft)' : 'var(--bg-app)',
                color: v.isAlias ? 'var(--warn)' : 'var(--text-muted)',
              }}
              title={
                v.isAlias && v.aliasPartners?.length
                  ? `Shares ${v.objId} in memory with: ${v.aliasPartners.join(', ')}`
                  : 'Object reference ID'
              }
            >
              {v.objId}
              {v.isAlias && v.aliasPartners?.length ? ` · alias w/ ${v.aliasPartners.join(', ')}` : v.isAlias ? ' · alias' : ''}
            </span>
          )}
        </div>
        {v.changed && (
          <span className="font-mono text-[10px] font-medium" style={{ color: v.mutatedInPlace ? 'var(--warn)' : 'var(--accent)' }}>
            {v.mutatedInPlace ? 'mutated' : 'updated'}
          </span>
        )}
      </div>

      {v.previousValue !== undefined && v.changed && (
        <div className="mt-1 font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
          was <span className="line-through">{v.previousValue}</span> → <span style={{ color: 'var(--text-primary)' }}>{v.repr}</span>
        </div>
      )}

      {/* Indexed list/tuple/set cells */}
      {v.items && v.items.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {v.items.map((item, idx) => (
            <div
              key={idx}
              className="flex flex-col items-center rounded-[4px] border px-2 py-1 font-mono text-[11px]"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
            >
              <span className="text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                {v.type === 'set' ? '•' : idx}
              </span>
              <span style={{ color: 'var(--text-primary)' }}>{item}</span>
            </div>
          ))}
          {Boolean(v.truncatedCount && v.truncatedCount > 0) && (
            <span className="self-center px-1 font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              +{v.truncatedCount} more
            </span>
          )}
        </div>
      )}

      {/* Dictionary key-value table */}
      {v.entries && v.entries.length > 0 && (
        <div
          className="mt-2 overflow-hidden rounded-[4px] border font-mono text-[11px]"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}
        >
          {v.entries.map((entry, idx) => (
            <div
              key={idx}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] border-b last:border-b-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="truncate px-2 py-1 font-medium" style={{ color: 'var(--sql-keyword)' }}>
                {entry.k}
              </span>
              <span className="truncate border-l px-2 py-1" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                {entry.v}
              </span>
            </div>
          ))}
          {Boolean(v.truncatedCount && v.truncatedCount > 0) && (
            <div className="px-2 py-1 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              +{v.truncatedCount} more entries
            </div>
          )}
        </div>
      )}

      {/* String character index ruler */}
      {isString && unquoted.length > 0 && !v.items && !v.entries && (
        <div className="mt-2 flex flex-wrap gap-0.5 font-mono text-[11px]">
          {unquoted.split('').map((ch, idx) => (
            <div
              key={idx}
              className="flex min-w-[20px] flex-col items-center rounded-[3px] border px-1 py-0.5"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
                {idx}
              </span>
              <span style={{ color: 'var(--sql-string)' }}>{ch === ' ' ? '·' : ch}</span>
            </div>
          ))}
        </div>
      )}

      {/* Scalar / empty collection / fallback repr */}
      {(!v.items || v.items.length === 0) &&
        (!v.entries || v.entries.length === 0) &&
        !(isString && unquoted.length > 0) && (
          <p className="mt-1.5 break-all font-mono text-[12px]" style={{ color: 'var(--sql-number)' }}>
            {v.repr}
          </p>
        )}
    </button>
  );
}

export default function PythonVisualizerModal({
  open,
  clientRef,
  userCode,
  userFunctionName,
  sampleArgsRepr,
  vfs,
  initialMode = 'user',
  triggerRef,
  onClose,
}: PythonVisualizerModalProps) {
  const [sourceMode, setSourceMode] = useState<'user' | 'preset'>(initialMode);
  const [presetId, setPresetId] = useState<string>(PYTHON_VIZ_PRESETS[0].id);
  const [mobilePane, setMobilePane] = useState<'code' | 'state'>('state');
  const [loading, setLoading] = useState(false);
  const [traceRes, setTraceRes] = useState<PythonTraceResult | PythonTraceError | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<VizPlaybackSpeed>(1);
  const [selectedVarName, setSelectedVarName] = useState<string | null>(null);
  const [autoCalledNote, setAutoCalledNote] = useState(false);
  const reqSeqRef = useRef(0);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const activePreset = useMemo(
    () => PYTHON_VIZ_PRESETS.find((p) => p.id === presetId) ?? PYTHON_VIZ_PRESETS[0],
    [presetId]
  );

  const activeSource = useMemo(() => {
    if (sourceMode === 'preset') {
      return { code: activePreset.code, autoCalled: false };
    }
    return buildRunnableUserSnippet(userCode, userFunctionName, sampleArgsRepr);
  }, [sourceMode, activePreset, userCode, userFunctionName, sampleArgsRepr]);

  const sourceLines = useMemo(() => activeSource.code.split('\n'), [activeSource.code]);

  const runTrace = useCallback(
    async (codeToTrace: string, autoCalled: boolean) => {
      const client = clientRef.current;
      const myReq = ++reqSeqRef.current;
      setIsPlaying(false);
      setStepIdx(0);
      setAutoCalledNote(autoCalled);

      if (!codeToTrace.trim()) {
        setLoading(false);
        setTraceRes({ ok: false, error: 'Write some Python code first or pick a guided preset.' });
        return;
      }
      if (!client) {
        setLoading(false);
        setTraceRes({ ok: false, error: 'Python runtime is not initialized yet.' });
        return;
      }
      setLoading(true);
      setTraceRes(null);
      const res = await client.trace({ code: codeToTrace, vfs, timeoutMs: 5000 });
      if (myReq !== reqSeqRef.current) return; // Discard stale trace!
      setLoading(false);
      setTraceRes(res);
      setStepIdx(0);
    },
    [clientRef, vfs]
  );

  // Sync mode when modal opens and trigger initial trace (always starts PAUSED)
  useEffect(() => {
    if (!open) {
      queueMicrotask(() => setIsPlaying(false));
      return;
    }
    queueMicrotask(() => setSourceMode(initialMode));
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(t);
    };
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      void runTrace(activeSource.code, activeSource.autoCalled);
    });
  }, [open, activeSource.code, activeSource.autoCalled, runTrace]);

  const steps = traceRes && traceRes.ok ? traceRes.steps : [];
  const currentStep = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))] ?? null;

  // Auto-advance timer when playing
  useEffect(() => {
    if (!open || !isPlaying || steps.length <= 1) return undefined;
    if (stepIdx >= steps.length - 1) {
      queueMicrotask(() => setIsPlaying(false));
      return undefined;
    }
    const ms = Math.round(900 / speed);
    const id = window.setTimeout(() => setStepIdx((i) => Math.min(steps.length - 1, i + 1)), ms);
    return () => window.clearTimeout(id);
  }, [open, isPlaying, stepIdx, steps.length, speed]);

  // Keyboard shortcuts + focus return
  useEffect(() => {
    if (!open) return undefined;
    const trig = triggerRef?.current ?? null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((i) => Math.min(Math.max(0, steps.length - 1), i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((i) => Math.max(0, i - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => (stepIdx >= steps.length - 1 ? false : !p));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trig?.focus();
    };
  }, [open, steps.length, stepIdx, onClose, triggerRef]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.62)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Python execution visualizer"
        className="flex h-[94dvh] w-full max-w-[1160px] flex-col overflow-hidden rounded-[8px] border"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* Modal Header */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4"
          style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em]">
              Python execution visualizer
            </h2>
            <div
              role="group"
              aria-label="Trace source"
              className="flex items-center rounded-[5px] border p-0.5 text-[11.5px]"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
            >
              {(['user', 'preset'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={sourceMode === m}
                  onClick={() => setSourceMode(m)}
                  className="rounded-[3px] px-2 py-0.5 font-medium cursor-pointer"
                  style={{
                    backgroundColor: sourceMode === m ? 'var(--bg-elevated)' : 'transparent',
                    color: sourceMode === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m === 'user' ? 'Your code' : 'Guided examples'}
                </button>
              ))}
            </div>
            <span className="hidden md:inline font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              Real CPython sys.settrace · starts paused
            </span>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Close visualizer"
            onClick={onClose}
            className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[5px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Guided Presets Strip (shown in preset mode) */}
        {sourceMode === 'preset' && (
          <div
            className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b px-3 py-2 sm:px-4"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            {PYTHON_VIZ_PRESETS.map((p) => {
              const active = presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPresetId(p.id)}
                  className="shrink-0 rounded-[4px] border px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile pane switcher */}
        <div
          className="grid h-[38px] shrink-0 grid-cols-2 border-b md:hidden"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {(['code', 'state'] as const).map((pane) => (
            <button
              key={pane}
              type="button"
              onClick={() => setMobilePane(pane)}
              className="relative text-[12px] font-medium capitalize cursor-pointer"
              style={{ color: mobilePane === pane ? 'var(--text-primary)' : 'var(--text-secondary)' }}
            >
              {pane === 'code' ? 'Source' : 'Memory & output'}
              {mobilePane === pane && (
                <span aria-hidden="true" className="absolute inset-x-6 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />
              )}
            </button>
          ))}
        </div>

        {/* Main 40% Source / 60% State Split */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* LEFT 40%: Read-only Source */}
          <div
            className={`${mobilePane === 'code' ? 'flex' : 'hidden'} md:flex h-full w-full md:w-[40%] shrink-0 flex-col md:border-r`}
            style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}
          >
            <div
              className="flex h-[34px] shrink-0 items-center justify-between border-b px-3 font-mono text-[11px]"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span>{sourceMode === 'preset' ? `${activePreset.id}.py` : 'main.py'}</span>
              {autoCalledNote && <span style={{ color: 'var(--accent)' }}>auto-called with example 1</span>}
            </div>
            <div className="min-h-0 flex-1 overflow-auto py-3 font-mono text-[12.5px] leading-[1.65]">
              {sourceLines.map((ln, idx) => {
                const lineNum = idx + 1;
                const isActive = currentStep?.line === lineNum;
                return (
                  <div
                    key={idx}
                    className="flex items-start px-2"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                      borderLeft: isActive ? '3px solid var(--accent)' : '3px solid transparent',
                    }}
                  >
                    <span
                      className="w-[30px] shrink-0 select-none pr-2 text-right tabular-nums text-[11px]"
                      style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      {lineNum}
                    </span>
                    <pre className="whitespace-pre font-mono" style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                      {ln || ' '}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT 60%: Variables, Call Stack, Output, Explanation */}
          <div
            className={`${mobilePane === 'state' ? 'flex' : 'hidden'} md:flex min-w-0 flex-1 flex-col overflow-hidden`}
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            {loading && (
              <div className="flex flex-1 items-center justify-center p-6 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                Capturing real Python execution trace…
              </div>
            )}

            {!loading && traceRes && !traceRes.ok && (
              <div className="m-4 flex items-start gap-2 rounded-[6px] border p-4 text-[13px]" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Unable to trace this snippet</p>
                  <p className="mt-1 font-mono text-[12px] whitespace-pre-wrap">{traceRes.error}</p>
                  <p className="mt-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Try one of the <strong>Guided examples</strong> above or ensure your code runs cleanly without syntax errors.
                  </p>
                </div>
              </div>
            )}

            {!loading && traceRes && traceRes.ok && steps.length === 0 && (
              <div className="p-6 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                No executable steps were captured. Ensure the snippet executes at least one statement.
              </div>
            )}

            {!loading && currentStep && (
              <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4">
                {/* Step Explanation Banner */}
                <div
                  className="rounded-[6px] border px-3 py-2.5"
                  style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      Step {stepIdx + 1} / {steps.length} · Line {currentStep.line} ·{' '}
                      <span style={{ color: currentStep.completed === false ? 'var(--warn)' : 'var(--accent)' }}>
                        {currentStep.completed === false ? 'about to run' : `completed (${currentStep.event})`}
                      </span>
                    </span>
                    {traceRes && traceRes.ok && traceRes.truncated && (
                      <span style={{ color: 'var(--warn)' }}>capped at {steps.length} steps</span>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] leading-[1.5]" style={{ color: 'var(--text-primary)' }}>
                    {currentStep.note}
                  </p>
                  {currentStep.returnValue !== undefined && (
                    <p className="mt-1 font-mono text-[12px]" style={{ color: 'var(--accent)' }}>
                      Return value: {currentStep.returnValue}
                    </p>
                  )}
                  {currentStep.error && (
                    <p className="mt-1 font-mono text-[12px]" style={{ color: 'var(--error)' }}>
                      Exception: {currentStep.error}
                    </p>
                  )}
                </div>

                {/* Variables / Memory */}
                <section aria-label="Variables in scope">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
                      Variables ({currentStep.vars.length})
                    </h3>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Click a variable to inspect its history
                    </span>
                  </div>
                  {currentStep.vars.length === 0 ? (
                    <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                      No local variables defined in this frame yet.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {currentStep.vars.map((v) => (
                        <VariableVisualCard
                          key={v.name}
                          v={v}
                          selected={selectedVarName === v.name}
                          onSelect={(name) => setSelectedVarName((cur) => (cur === name ? null : name))}
                        />
                      ))}
                    </div>
                  )}
                </section>

                {/* Collapsible Memory & Variable History Inspector (click-to-jump!) */}
                {selectedVarName && (
                  <details
                    open
                    className="rounded-[6px] border overflow-hidden"
                    style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--bg-sidebar)' }}
                  >
                    <summary
                      className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[12px] font-semibold"
                      style={{ backgroundColor: 'var(--bg-header)', color: 'var(--text-primary)' }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                        <span>Memory &amp; history for <code className="font-mono">{selectedVarName}</code></span>
                      </span>
                      <span className="font-mono text-[10.5px] font-normal" style={{ color: 'var(--text-muted)' }}>
                        click any step to jump
                      </span>
                    </summary>
                    <div className="divide-y max-h-[180px] overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
                      {steps
                        .map((st, idx) => ({
                          idx,
                          step: st.step,
                          line: st.line,
                          fn: st.fn,
                          v: st.vars.find((x) => x.name === selectedVarName),
                        }))
                        .filter((r) => Boolean(r.v && (r.v.changed || r.idx === 0 || r.idx === stepIdx)))
                        .map((r) => (
                          <button
                            key={`${r.idx}-${r.step}`}
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setStepIdx(r.idx);
                            }}
                            className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] hover:bg-white/5 cursor-pointer"
                            style={{
                              backgroundColor: r.idx === stepIdx ? 'var(--accent-soft)' : 'transparent',
                            }}
                          >
                            <span style={{ color: r.idx === stepIdx ? 'var(--accent)' : 'var(--text-secondary)' }}>
                              Step {r.step} · Ln {r.line} ({r.fn === '<module>' ? 'global' : `${r.fn}()`})
                            </span>
                            <span className="truncate max-w-[240px]" style={{ color: 'var(--text-primary)' }}>
                              {r.v?.objId ? `[${r.v.objId}] ` : ''}
                              {r.v?.previousValue !== undefined ? `${r.v.previousValue} → ` : ''}
                              {r.v?.repr}
                              {r.v?.aliasPartners?.length ? ` (alias w/ ${r.v.aliasPartners.join(', ')})` : ''}
                            </span>
                          </button>
                        ))}
                    </div>
                  </details>
                )}

                {/* Call Stack & Output side-by-side on wider viewports */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <section aria-label="Call stack">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Call stack ({currentStep.stack.length})</span>
                    </div>
                    <div className="space-y-1">
                      {currentStep.stack.map((f, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded-[4px] border px-2.5 py-1.5 font-mono text-[11.5px]"
                          style={{
                            backgroundColor: i === currentStep.stack.length - 1 ? 'var(--accent-soft)' : 'var(--bg-header)',
                            borderColor: i === currentStep.stack.length - 1 ? 'var(--accent-border)' : 'var(--border)',
                            color: i === currentStep.stack.length - 1 ? 'var(--accent)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className="truncate">{f.fn === '<module>' ? 'global' : `${f.fn}()`}</span>
                          <span>Ln {f.line}</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section aria-label="Program stdout">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
                      <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Output</span>
                    </div>
                    <pre
                      className="min-h-[60px] max-h-[140px] overflow-auto rounded-[4px] border p-2.5 font-mono text-[11.5px]"
                      style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      {currentStep.stdout || '(no output yet)'}
                    </pre>
                  </section>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Unified Accessible Playback Transport Bar */}
        <SharedPlaybackBar
          stepIndex={stepIdx}
          totalSteps={steps.length}
          isPlaying={isPlaying}
          speed={speed}
          onRestart={() => {
            setIsPlaying(false);
            setStepIdx(0);
          }}
          onPrev={() => {
            setIsPlaying(false);
            setStepIdx((i) => Math.max(0, i - 1));
          }}
          onNext={() => {
            setIsPlaying(false);
            setStepIdx((i) => Math.min(steps.length - 1, i + 1));
          }}
          onTogglePlay={() => {
            if (stepIdx >= steps.length - 1) setStepIdx(0);
            setIsPlaying((p) => !p);
          }}
          onSeek={(idx) => {
            setIsPlaying(false);
            setStepIdx(idx);
          }}
          onSpeedChange={setSpeed}
        />
      </div>
    </div>
  );
}
