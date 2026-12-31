'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Flag,
  Lightbulb,
  Menu,
  Play,
  RotateCcw,
  Square,
  WrapText,
} from 'lucide-react';
import questionsRaw from '@/data/python/questions.json';
import solutionsRaw from '@/data/python/solutions.json';
import hiddenRaw from '@/data/python/hidden-tests.json';
import virtualFsRaw from '@/data/python/virtual-fs.json';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
import { diagnosePythonAttempt } from '@/lib/python/coach';
import { recordPythonCheckAttempt } from '@/lib/python/learningStore';
import {
  PY_BOOKMARKS_KEY,
  PY_SOLVED_KEY,
  loadPythonActiveQId,
  loadPythonDrafts,
  loadPythonStringSet,
  savePythonActiveQId,
  savePythonDrafts,
  savePythonStringSet,
} from '@/lib/python/storage';
import type {
  PythonEvalError,
  PythonEvalResult,
  PythonQuestion,
  PythonRunMode,
  PythonSolutionEntry,
  PythonTestCase,
} from '@/lib/python/types';
import PythonQuestionDrawer from './PythonQuestionDrawer';
import PythonCodeEditor from './PythonCodeEditor';
import PythonVisualizerModal from './PythonVisualizerModal';
import ReportProblemDialog from '@/components/feedback/ReportProblemDialog';

const PYTHON_QUESTIONS = questionsRaw as PythonQuestion[];
const PYTHON_SOLUTIONS = solutionsRaw as Record<string, PythonSolutionEntry>;
const PYTHON_HIDDEN = hiddenRaw as Record<string, PythonTestCase[]>;
const PYTHON_VFS = virtualFsRaw as Record<string, string>;

export interface PythonRuntimeStatusInfo {
  state: 'loading' | 'ready' | 'error';
  label: string;
  initMs?: number;
  error?: string;
}

interface BoundEvalOutcome {
  questionId: string;
  sourceSnapshot: string;
  executionId: number;
  outcome: PythonEvalResult | PythonEvalError;
}

interface PythonWorkspaceProps {
  fontSize: number;
  isFocusMode: boolean;
  onExitFocus?: () => void;
  onSolvedCountChange?: (solved: number, total: number) => void;
  onRuntimeStatusChange?: (status: PythonRuntimeStatusInfo) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
}

function fmtPyValue(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (val === null) return 'None';
  if (typeof val === 'string') return JSON.stringify(val);
  if (val && typeof val === 'object' && !Array.isArray(val) && '$type' in val && 'v' in val) {
    const typed = val as { $type: string; v: unknown };
    if (typed.$type === 'float' && typeof typed.v === 'number') {
      return Number.isInteger(typed.v) ? `${typed.v}.0` : String(typed.v);
    }
    if (typed.$type === 'int') return String(typed.v);
    if (typed.$type === 'tuple' && Array.isArray(typed.v)) {
      return `(${typed.v.map(fmtPyValue).join(', ')})`;
    }
  }
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export default function PythonWorkspace({
  fontSize,
  isFocusMode,
  onSolvedCountChange,
  onRuntimeStatusChange,
  onCursorChange,
}: PythonWorkspaceProps) {
  const [activeId, setActiveId] = useState<string>(PYTHON_QUESTIONS[0].id);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [leftTab, setLeftTab] = useState<'problem' | 'hints' | 'solution'>('problem');
  const [mobileTab, setMobileTab] = useState<'problem' | 'editor' | 'output'>('problem');
  const [hintsShown, setHintsShown] = useState(1);
  const [solutionRevealed, setSolutionRevealed] = useState(false);
  const [solutionKind, setSolutionKind] = useState<'reference' | 'alternative'>('reference');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [vizOpen, setVizOpen] = useState(false);
  const [vizMode, setVizMode] = useState<'user' | 'preset'>('user');
  const [wordWrap, setWordWrap] = useState(false);
  const [copiedSol, setCopiedSol] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Runtime lifecycle & cold/warm startup measurement
  const [runtimeState, setRuntimeState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [initMs, setInitMs] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [boundOutcome, setBoundOutcome] = useState<BoundEvalOutcome | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const clientRef = useRef<PythonSandboxClient | null>(null);
  const drawerBtnRef = useRef<HTMLButtonElement>(null);
  const vizBtnRef = useRef<HTMLButtonElement>(null);
  const execSeqRef = useRef(0);
  const activeIdRef = useRef(activeId);
  const runtimeCbRef = useRef(onRuntimeStatusChange);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    runtimeCbRef.current = onRuntimeStatusChange;
  }, [onRuntimeStatusChange]);

  const notifyRuntime = useCallback(
    (state: 'loading' | 'ready' | 'error', ms?: number, error?: string) => {
      setRuntimeState(state);
      setRuntimeError(error ?? null);
      if (typeof ms === 'number') setInitMs(ms);
      const label =
        state === 'ready'
          ? `Python 3.12 · Sandboxed locally${typeof ms === 'number' ? ` (${(ms / 1000).toFixed(1)}s)` : ''}`
          : state === 'loading'
            ? 'Initializing Pyodide runtime…'
            : 'Python runtime unavailable · Retry';
      runtimeCbRef.current?.({ state, label, initMs: ms, error });
    },
    []
  );

  // Hydrate Python-ONLY localStorage keys safely after mount
  useEffect(() => {
    queueMicrotask(() => {
      const savedQ = loadPythonActiveQId();
      if (savedQ && PYTHON_QUESTIONS.some((q) => q.id === savedQ)) setActiveId(savedQ);
      setDrafts(loadPythonDrafts());
      const s = loadPythonStringSet(PY_SOLVED_KEY);
      setSolvedIds(s);
      setBookmarkedIds(loadPythonStringSet(PY_BOOKMARKS_KEY));
      setWordWrap(window.innerWidth < 768);
      onSolvedCountChange?.(s.size, PYTHON_QUESTIONS.length);
    });
  }, [onSolvedCountChange]);

  // Lazy-initialize isolated Pyodide sandbox iframe ONLY when PythonWorkspace mounts
  const initSandbox = useCallback(async () => {
    notifyRuntime('loading');
    if (!clientRef.current) {
      clientRef.current = new PythonSandboxClient();
    }
    const t0 = performance.now();
    const res = await clientRef.current.init({ lockImmediately: true });
    const elapsed = Math.round(performance.now() - t0);
    if (res.ok) {
      notifyRuntime('ready', elapsed);
    } else {
      notifyRuntime('error', undefined, res.error ?? 'Failed to start Python runtime.');
    }
  }, [notifyRuntime]);

  useEffect(() => {
    const client = new PythonSandboxClient();
    clientRef.current = client;
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) notifyRuntime('loading');
    });
    const t0 = performance.now();
    void client.init({ lockImmediately: true }).then((res) => {
      if (disposed) return;
      const elapsed = Math.round(performance.now() - t0);
      if (res.ok) notifyRuntime('ready', elapsed);
      else notifyRuntime('error', undefined, res.error ?? 'Offline or blocked: could not initialize Pyodide.');
    });
    return () => {
      disposed = true;
      client.dispose();
      clientRef.current = null;
    };
  }, [notifyRuntime]);

  const qIndex = useMemo(
    () => Math.max(0, PYTHON_QUESTIONS.findIndex((q) => q.id === activeId)),
    [activeId]
  );
  const question = PYTHON_QUESTIONS[qIndex] ?? PYTHON_QUESTIONS[0];
  const solution = PYTHON_SOLUTIONS[question.id];
  const code = drafts[question.id] ?? question.starter;

  const isStale = Boolean(
    boundOutcome &&
      boundOutcome.questionId === question.id &&
      boundOutcome.sourceSnapshot !== code
  );
  const evalOutput =
    boundOutcome && boundOutcome.questionId === question.id ? boundOutcome.outcome : null;

  const coachNotes = useMemo(() => {
    if (!evalOutput || isStale) return [];
    return diagnosePythonAttempt(question, code, evalOutput);
  }, [question, code, evalOutput, isStale]);

  const selectQuestion = useCallback((id: string) => {
    setActiveId(id);
    savePythonActiveQId(id);
    setLeftTab('problem');
    setHintsShown(1);
    setSolutionRevealed(false);
    setSolutionKind('reference');
    setBoundOutcome(null);
    setDetailsOpen(false);
    if (window.innerWidth < 768) setMobileTab('problem');
  }, []);

  const updateCode = useCallback(
    (next: string) => {
      setDrafts((prev) => {
        const updated = { ...prev, [question.id]: next };
        savePythonDrafts(updated);
        return updated;
      });
    },
    [question.id]
  );

  const handleToggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      savePythonStringSet(PY_BOOKMARKS_KEY, next);
      return next;
    });
  }, []);

  const runEval = useCallback(
    async (mode: PythonRunMode) => {
      const client = clientRef.current;
      if (!client || runtimeState !== 'ready') return;
      const myExecId = ++execSeqRef.current;
      const snapshotQId = question.id;
      const snapshotCode = code;

      setIsRunning(true);
      setDetailsOpen(false);
      if (window.innerWidth < 768) setMobileTab('output');

      const res = await client.evaluate({
        code: snapshotCode,
        functionName: question.function,
        examples: question.examples,
        hidden: PYTHON_HIDDEN[question.id] ?? [],
        vfs: question.usesVirtualFs ? PYTHON_VFS : undefined,
        comparePolicy: question.comparePolicy,
        mode,
        timeoutMs: 5000,
      });

      // Discard out-of-order async executions cleanly!
      if (myExecId !== execSeqRef.current) return;
      setIsRunning(false);

      if (activeIdRef.current === snapshotQId) {
        setBoundOutcome({
          questionId: snapshotQId,
          sourceSnapshot: snapshotCode,
          executionId: myExecId,
          outcome: res,
        });
      }

      if (res.ok || res.timedOut || res.cancelled) {
        notifyRuntime('ready', initMs ?? undefined);
      }

      // Record honest local analytics & mark solved ONLY on passing Check!
      if (mode === 'check' && (res.ok || !res.cancelled)) {
        const notes = diagnosePythonAttempt(question, snapshotCode, res);
        recordPythonCheckAttempt({
          questionId: snapshotQId,
          passed: Boolean(res.ok && res.passedAll),
          mistakeTitle: notes[0]?.title,
        });
        if (res.ok && res.passedAll) {
          setSolvedIds((prev) => {
            const next = new Set(prev);
            next.add(snapshotQId);
            savePythonStringSet(PY_SOLVED_KEY, next);
            onSolvedCountChange?.(next.size, PYTHON_QUESTIONS.length);
            return next;
          });
        }
      }
    },
    [code, question, runtimeState, initMs, notifyRuntime, onSolvedCountChange]
  );

  const handleCancel = useCallback(() => {
    execSeqRef.current += 1;
    clientRef.current?.cancel();
    setIsRunning(false);
    setBoundOutcome({
      questionId: question.id,
      sourceSnapshot: code,
      executionId: execSeqRef.current,
      outcome: { ok: false, cancelled: true, error: 'Execution cancelled.' },
    });
  }, [question.id, code]);

  const handleCursor = useCallback(
    (pos: { line: number; col: number }) => {
      setCursorPos(pos);
      onCursorChange?.(pos);
    },
    [onCursorChange]
  );

  const firstExampleArgsRepr = useMemo(() => {
    const first = question.examples[0];
    if (!first) return '';
    return first.args.map(fmtPyValue).join(', ');
  }, [question.examples]);

  const diffColor =
    question.difficulty === 'Easy'
      ? 'var(--diff-easy)'
      : question.difficulty === 'Medium'
        ? 'var(--diff-medium)'
        : 'var(--diff-hard)';

  const hasNext = qIndex < PYTHON_QUESTIONS.length - 1;
  const totalTests = evalOutput && evalOutput.ok
    ? evalOutput.mode === 'check'
      ? evalOutput.examplesTotal + evalOutput.hiddenTotal
      : evalOutput.examplesTotal
    : 0;
  const passedTests = evalOutput && evalOutput.ok
    ? evalOutput.mode === 'check'
      ? evalOutput.examplesPassed + evalOutput.hiddenPassed
      : evalOutput.examplesPassed
    : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Single Primary Mobile Tab Switcher (Problem | Editor | Output) */}
      <nav
        aria-label="Python workspace tabs"
        className="grid h-[42px] shrink-0 grid-cols-3 border-b md:hidden"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        {(['problem', 'editor', 'output'] as const).map((t) => {
          const active = mobileTab === t;
          return (
            <button
              key={t}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileTab(t)}
              className="relative flex items-center justify-center text-[13px] font-medium capitalize cursor-pointer"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
            >
              {t}
              {active && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
            </button>
          );
        })}
      </nav>

      {/* Main Split Workspace — NO redundant secondary toolbar! */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANEL: Problem | Hints | Solution */}
        {!isFocusMode && (
          <aside
            className={`${mobileTab === 'problem' ? 'flex' : 'hidden'} md:flex h-full min-h-0 w-full md:w-[33%] shrink-0 flex-col md:border-r`}
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <div
              className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <div className="flex h-full items-center gap-3 sm:gap-4 min-w-0">
                <button
                  ref={drawerBtnRef}
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Quick switch Python exercises"
                  title={`Browse all ${PYTHON_QUESTIONS.length} Python exercises`}
                  className="ide-icon-btn inline-flex h-[28px] shrink-0 items-center gap-1 rounded-[4px] border px-2 text-[12px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-app)' }}
                >
                  <Menu className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick switch</span>
                </button>

                <div role="tablist" aria-label="Python problem tabs" className="flex h-full items-center gap-3 sm:gap-4">
                  {(['problem', 'hints', 'solution'] as const).map((t) => {
                    const active = leftTab === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setLeftTab(t)}
                        className="relative flex h-full items-center text-[12.5px] font-medium capitalize cursor-pointer"
                        style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                      >
                        {t === 'problem' ? (
                          <>
                            <span className="md:hidden">Task</span>
                            <span className="hidden md:inline">Problem</span>
                          </>
                        ) : (
                          t
                        )}
                        {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label="Previous Python exercise"
                  disabled={qIndex === 0}
                  onClick={() => selectQuestion(PYTHON_QUESTIONS[qIndex - 1].id)}
                  className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] disabled:opacity-30 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next Python exercise"
                  disabled={!hasNext}
                  onClick={() => selectQuestion(PYTHON_QUESTIONS[qIndex + 1].id)}
                  className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] disabled:opacity-30 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              {leftTab === 'problem' && (
                <div>
                  <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>{question.track}</span>
                    <span>/</span>
                    <span>{question.topic}</span>
                    <span>·</span>
                    <span style={{ color: diffColor, fontWeight: 500 }}>{question.difficulty}</span>
                    {question.format === 'predict' && (
                      <span
                        className="rounded-[3px] border px-1.5 py-0 text-[10.5px] font-medium"
                        style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}
                      >
                        Predict output
                      </span>
                    )}
                    {question.format === 'debug' && (
                      <span
                        className="rounded-[3px] border px-1.5 py-0 text-[10.5px] font-medium"
                        style={{ borderColor: 'var(--warn-border)', color: 'var(--warn)', backgroundColor: 'var(--warn-soft)' }}
                      >
                        Debug code
                      </span>
                    )}
                    {solvedIds.has(question.id) && (
                      <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Solved
                      </span>
                    )}
                  </p>

                  <h1 className="mt-2 text-[21px] font-semibold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
                    {question.title}
                  </h1>
                  <p className="mt-2.5 text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                    {question.task}
                  </p>

                  {question.snippet && (
                    <div className="mt-3">
                      <p className="mb-1 font-mono text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>
                        Reference snippet
                      </p>
                      <pre
                        className="overflow-x-auto rounded-[5px] border p-3 font-mono text-[12px] leading-[1.55]"
                        style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        {question.snippet}
                      </pre>
                    </div>
                  )}

                  {question.usesVirtualFs && (
                    <p className="mt-2.5 rounded-[4px] border px-2.5 py-1.5 font-mono text-[11px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                      Virtual files mounted in sandbox: {Object.keys(PYTHON_VFS).join(', ')}
                    </p>
                  )}

                  <p className="mt-3 font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    Function: <span style={{ color: 'var(--accent)' }}>{question.function}(…)</span>
                  </p>

                  <hr className="my-4 border-0 border-t" style={{ borderColor: 'var(--border)' }} />

                  <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Visible examples ({question.examples.length})
                  </h2>
                  <div className="mt-2.5 space-y-2">
                    {question.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="rounded-[5px] border p-3 font-mono text-[12px] leading-[1.55]"
                        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
                      >
                        <div className="break-all" style={{ color: 'var(--text-secondary)' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Call: </span>
                          {question.function}({ex.args.map(fmtPyValue).join(', ')})
                        </div>
                        <div className="mt-0.5 break-all" style={{ color: 'var(--accent)' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Expected: </span>
                          {fmtPyValue(ex.expected)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    Run evaluates visible examples. Check evaluates examples plus {(PYTHON_HIDDEN[question.id] ?? []).length} hidden tests.
                  </p>
                </div>
              )}

              {leftTab === 'hints' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <Lightbulb className="h-4 w-4" style={{ color: 'var(--warn)' }} aria-hidden="true" />
                    <span>Progressive hints</span>
                  </div>
                  {question.hints.slice(0, hintsShown).map((h, i) => (
                    <div
                      key={i}
                      className="rounded-[5px] border p-3 text-[13.5px] leading-[1.55]"
                      style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                    >
                      <p className="mb-1 font-mono text-[11px] uppercase" style={{ color: 'var(--accent)' }}>
                        Hint {i + 1} / {question.hints.length}
                      </p>
                      <p>{h}</p>
                    </div>
                  ))}
                  {hintsShown < question.hints.length && (
                    <button
                      type="button"
                      onClick={() => setHintsShown((n) => Math.min(question.hints.length, n + 1))}
                      className="rounded-[5px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-elevated)' }}
                    >
                      Show hint {hintsShown + 1}
                    </button>
                  )}
                </div>
              )}

              {leftTab === 'solution' && (
                <div className="space-y-4">
                  {!solutionRevealed ? (
                    <div className="rounded-[6px] border p-4 text-center" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
                      <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                        Try solving with hints first. Reference and alternative solutions stay hidden until requested.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSolutionRevealed(true)}
                        className="mt-3 rounded-[5px] border px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
                        style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}
                      >
                        Reveal solutions
                      </button>
                    </div>
                  ) : (
                    solution && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex gap-1.5">
                            {(['reference', 'alternative'] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                aria-pressed={solutionKind === k}
                                onClick={() => setSolutionKind(k)}
                                className="rounded-[4px] border px-2.5 py-1 text-[12px] font-medium capitalize cursor-pointer"
                                style={{
                                  borderColor: solutionKind === k ? 'var(--accent-border)' : 'var(--border)',
                                  backgroundColor: solutionKind === k ? 'var(--accent-soft)' : 'var(--bg-header)',
                                  color: solutionKind === k ? 'var(--accent)' : 'var(--text-secondary)',
                                }}
                              >
                                {k}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(solution[solutionKind]);
                              setCopiedSol(true);
                              setTimeout(() => setCopiedSol(false), 1500);
                            }}
                            className="ide-icon-btn inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11.5px] cursor-pointer"
                            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>{copiedSol ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        <pre
                          className="overflow-x-auto rounded-[6px] border p-3.5 font-mono text-[12.5px] leading-[1.6]"
                          style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        >
                          {solution[solutionKind]}
                        </pre>

                        <div className="space-y-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                          <p><strong style={{ color: 'var(--text-primary)' }}>Approach:</strong> {solution.explanation}</p>
                          <p className="font-mono text-[12px]"><strong className="font-sans" style={{ color: 'var(--text-primary)' }}>Complexity:</strong> {solution.complexity}</p>
                          {solution.commonMistakes.length > 0 && (
                            <div>
                              <strong style={{ color: 'var(--text-primary)' }}>Common mistakes:</strong>
                              <ul className="mt-1 space-y-0.5 pl-4 list-disc">
                                {solution.commonMistakes.map((m, i) => <li key={i}>{m}</li>)}
                              </ul>
                            </div>
                          )}
                        </div>
                      </>
                    )
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT PANEL: main.py editor + output */}
        <div className={`${mobileTab === 'problem' ? 'hidden' : 'flex'} md:flex min-w-0 flex-1 flex-col min-h-0`}>
          {/* Editor */}
          <div className={`${mobileTab === 'output' ? 'hidden' : 'flex'} md:flex min-h-[200px] flex-1 flex-col overflow-hidden md:h-[58%] md:flex-none`}>
            <div
              className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <span className="truncate font-mono text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                main.py
              </span>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  aria-label="Toggle word wrap"
                  aria-pressed={wordWrap}
                  onClick={() => setWordWrap((w) => !w)}
                  className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer"
                  style={{ color: wordWrap ? 'var(--accent)' : 'var(--text-secondary)' }}
                >
                  <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Reset starter code"
                  onClick={() => updateCode(question.starter)}
                  className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Report a problem"
                  title="Report a problem (local JSON only)"
                  onClick={() => setReportOpen(true)}
                  className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  ref={vizBtnRef}
                  type="button"
                  disabled={runtimeState !== 'ready'}
                  onClick={() => {
                    setVizMode('user');
                    setVizOpen(true);
                  }}
                  aria-label="Visualize Python execution"
                  title="Step through execution line by line (sys.settrace)"
                  className="inline-flex h-[32px] md:h-[30px] items-center gap-1.5 rounded-[5px] border px-2 text-[12.5px] font-medium disabled:opacity-45 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Visualize</span>
                </button>

                {isRunning && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex h-[32px] md:h-[30px] items-center gap-1 rounded-[5px] border px-2.5 text-[12.5px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--error-border)', backgroundColor: 'var(--error-soft)', color: 'var(--error)' }}
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRunning || runtimeState !== 'ready'}
                  onClick={() => void runEval('check')}
                  aria-label="Check Python"
                  title="Evaluate visible examples + hidden tests (Ctrl+Shift+Enter)"
                  className="inline-flex h-[32px] md:h-[30px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[13px] font-medium disabled:opacity-45 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Check</span>
                </button>

                <button
                  type="button"
                  disabled={isRunning || runtimeState !== 'ready'}
                  onClick={() => void runEval('run')}
                  aria-label={isRunning ? 'Running Python' : runtimeState === 'loading' ? 'Loading Python…' : 'Run Python'}
                  title="Run visible examples only (Ctrl+Enter)"
                  className="inline-flex h-[32px] md:h-[30px] items-center gap-1.5 rounded-[5px] px-3 text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>{isRunning ? 'Running' : runtimeState === 'loading' ? 'Loading…' : 'Run'}</span>
                </button>
              </div>
            </div>

            <PythonCodeEditor
              value={code}
              fontSize={fontSize}
              wordWrap={wordWrap}
              onChange={updateCode}
              onRun={() => {
                if (!isRunning && runtimeState === 'ready') void runEval('run');
              }}
              onCheck={() => {
                if (!isRunning && runtimeState === 'ready') void runEval('check');
              }}
              onCursorChange={handleCursor}
            />
          </div>

          {/* Output Panel */}
          <div
            role="region"
            aria-label="Python execution output"
            tabIndex={0}
            className={`${mobileTab === 'editor' ? 'hidden' : 'flex'} md:flex min-h-[140px] flex-1 flex-col overflow-hidden border-t`}
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
          >
            <div
              className="flex h-[38px] shrink-0 items-center justify-between border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  Test output
                </span>
                {isStale && (
                  <span
                    className="rounded-[3px] border px-1.5 py-0 font-mono text-[10.5px]"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)', backgroundColor: 'var(--bg-app)' }}
                  >
                    Code modified · previous results
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {evalOutput && evalOutput.ok
                  ? `${evalOutput.mode === 'check' ? 'Check' : 'Examples'} · ${evalOutput.executionMs} ms`
                  : `Ln ${cursorPos.line}, Col ${cursorPos.col}`}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3 text-[13px]">
              {runtimeState === 'error' && runtimeError && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-[5px] border p-3" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-medium">Python runtime unavailable</p>
                      <p className="mt-0.5 text-[12px]">{runtimeError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void initSandbox()}
                    className="rounded-[4px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--error-border)', color: 'var(--error)', backgroundColor: 'var(--bg-app)' }}
                  >
                    Retry initialization
                  </button>
                </div>
              )}

              {runtimeState === 'loading' && !evalOutput && (
                <div className="space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Initializing Python 3.12 runtime…
                  </p>
                  <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                    You can read the problem and write code right away. Execution unlocks as soon as Pyodide finishes loading locally.
                  </p>
                </div>
              )}

              {!evalOutput && runtimeState === 'ready' && (
                <p style={{ color: 'var(--text-muted)' }}>
                  Click <strong>Run</strong> to test visible examples, <strong>Check</strong> for examples + hidden tests, or <strong>Visualize</strong> to trace execution step by step.
                </p>
              )}

              {/* Stale neutral notice (replaces outdated success/error banners!) */}
              {evalOutput && isStale && (
                <div
                  className="rounded-[5px] border px-3 py-2 text-[12.5px]"
                  style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  Code modified — showing previous results
                  {solvedIds.has(question.id) ? ' · Previously solved' : ''}. Run or Check again to verify your latest changes.
                </div>
              )}

              {/* Non-stale error banner */}
              {evalOutput && !evalOutput.ok && !isStale && (
                <div className="rounded-[5px] border p-3 font-mono text-[12.5px] whitespace-pre-wrap" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                  {evalOutput.error}
                </div>
              )}

              {/* Non-stale evaluation result */}
              {evalOutput && evalOutput.ok && (
                <>
                  {!isStale && (
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border p-3"
                      style={{
                        backgroundColor: evalOutput.passedAll ? 'var(--accent-soft)' : 'var(--error-soft)',
                        borderColor: evalOutput.passedAll ? 'var(--accent-border)' : 'var(--error-border)',
                        color: evalOutput.passedAll ? 'var(--accent)' : 'var(--error)',
                      }}
                    >
                      <div>
                        <p className="font-semibold">
                          {evalOutput.passedAll
                            ? evalOutput.mode === 'check'
                              ? 'Accepted'
                              : 'Examples passed'
                            : solvedIds.has(question.id)
                              ? 'Failed · Previously solved'
                              : 'Some tests failed'}
                        </p>
                        <p className="mt-0.5 font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>
                          {passedTests} / {totalTests} tests passed
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailsOpen((d) => !d)}
                          className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11.5px] font-medium cursor-pointer"
                          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
                        >
                          <span>{detailsOpen ? 'Hide details' : 'Details'}</span>
                          <ChevronDown className={`h-3 w-3 transition-transform ${detailsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        {evalOutput.passedAll && evalOutput.mode === 'check' && hasNext && (
                          <button
                            type="button"
                            onClick={() => selectQuestion(PYTHON_QUESTIONS[qIndex + 1].id)}
                            className="inline-flex items-center gap-1 rounded-[4px] px-2.5 py-1 text-[12px] font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                          >
                            <span>Next exercise</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {detailsOpen && (
                    <div className="rounded-[5px] border p-3 font-mono text-[12px] space-y-1" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                      <p>Visible examples: {evalOutput.examplesPassed} / {evalOutput.examplesTotal}</p>
                      {evalOutput.mode === 'check' && (
                        <p>Hidden tests: {evalOutput.hiddenPassed} / {evalOutput.hiddenTotal} (inputs concealed)</p>
                      )}
                      <p>Execution time: {evalOutput.executionMs} ms</p>
                    </div>
                  )}

                  {evalOutput.firstExampleFailure && (
                    <div className="rounded-[5px] border p-3 font-mono text-[12px] space-y-1" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                      <p className="font-sans text-[12.5px] font-semibold" style={{ color: 'var(--error)' }}>
                        First failing example (#{evalOutput.firstExampleFailure.index})
                      </p>
                      <p className="break-all" style={{ color: 'var(--text-secondary)' }}>
                        Input: {question.function}({evalOutput.firstExampleFailure.args.map(fmtPyValue).join(', ')})
                      </p>
                      <p className="break-all" style={{ color: 'var(--accent)' }}>
                        Expected: {fmtPyValue(evalOutput.firstExampleFailure.expected)}
                      </p>
                      {evalOutput.firstExampleFailure.error ? (
                        <p className="break-all" style={{ color: 'var(--error)' }}>Error: {evalOutput.firstExampleFailure.error}</p>
                      ) : (
                        <p className="break-all" style={{ color: 'var(--error)' }}>Actual: {fmtPyValue(evalOutput.firstExampleFailure.actual)}</p>
                      )}
                      {evalOutput.firstExampleFailure.inputMutated && (
                        <p style={{ color: 'var(--warn)' }}>Warning: input argument was mutated in place.</p>
                      )}
                    </div>
                  )}

                  {evalOutput.hiddenFailureSummary && (
                    <p className="text-[12.5px]" style={{ color: 'var(--warn)' }}>
                      {evalOutput.hiddenFailureSummary}
                    </p>
                  )}
                </>
              )}

              {/* Python Coach diagnostic notes (non-stale failures only, never reveals full solution!) */}
              {coachNotes.length > 0 && !isStale && (
                <div className="space-y-2 pt-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
                    Python Coach
                  </p>
                  {coachNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-[5px] border p-3 text-[12.5px]"
                      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {note.title}
                        </span>
                        <span
                          className="rounded-[3px] border px-1.5 py-0 font-mono text-[10px] uppercase"
                          style={{
                            borderColor: note.confidence === 'confirmed' ? 'var(--error-border)' : 'var(--border)',
                            color: note.confidence === 'confirmed' ? 'var(--error)' : 'var(--text-muted)',
                          }}
                        >
                          {note.confidence}
                        </span>
                        {note.line && (
                          <span className="font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            Line {note.line}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 leading-[1.5]" style={{ color: 'var(--text-secondary)' }}>
                        {note.detail}
                      </p>
                      <p className="mt-1 leading-[1.5]" style={{ color: 'var(--accent)' }}>
                        Hint: {note.actionHint}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {evalOutput?.stdout && (
                <div>
                  <p className="mb-1 font-mono text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>
                    stdout {evalOutput.ok && evalOutput.stdoutTruncated ? '(truncated at 16 KB)' : ''}
                  </p>
                  <pre className="max-h-[160px] overflow-auto rounded-[5px] border p-2.5 font-mono text-[12px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                    {evalOutput.stdout}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <PythonQuestionDrawer
        open={drawerOpen}
        questions={PYTHON_QUESTIONS}
        activeQuestionId={question.id}
        solvedIds={solvedIds}
        bookmarkedIds={bookmarkedIds}
        onSelect={selectQuestion}
        onToggleBookmark={handleToggleBookmark}
        onClose={() => setDrawerOpen(false)}
        triggerRef={drawerBtnRef}
      />

      <PythonVisualizerModal
        open={vizOpen}
        clientRef={clientRef}
        userCode={code}
        userFunctionName={question.function}
        sampleArgsRepr={firstExampleArgsRepr}
        vfs={question.usesVirtualFs ? PYTHON_VFS : undefined}
        initialMode={vizMode}
        triggerRef={vizBtnRef}
        onClose={() => setVizOpen(false)}
      />

      <ReportProblemDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        tech="python"
        mode="practice"
        questionId={question.id}
        questionTitle={question.title}
        currentCode={code}
      />
    </div>
  );
}
