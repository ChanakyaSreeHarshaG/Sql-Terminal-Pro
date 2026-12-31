'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lightbulb,
  Menu,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  WrapText,
} from 'lucide-react';
import questionsRaw from '@/data/python/questions.json';
import solutionsRaw from '@/data/python/solutions.json';
import hiddenRaw from '@/data/python/hidden-tests.json';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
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

const PYTHON_QUESTIONS = questionsRaw as PythonQuestion[];
const PYTHON_SOLUTIONS = solutionsRaw as Record<string, PythonSolutionEntry>;
const PYTHON_HIDDEN = hiddenRaw as Record<string, PythonTestCase[]>;

interface PythonWorkspaceProps {
  fontSize: number;
  isFocusMode: boolean;
  onExitFocus?: () => void;
  onSolvedCountChange?: (solved: number, total: number) => void;
}

function fmtPyValue(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (val === null) return 'None';
  if (typeof val === 'string') return JSON.stringify(val);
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
  const [wordWrap, setWordWrap] = useState(false);
  const [copiedSol, setCopiedSol] = useState(false);

  // Runtime lifecycle states
  const [runtimeState, setRuntimeState] = useState<'idle' | 'loading' | 'ready' | 'error'>('loading');
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [evalOutput, setEvalOutput] = useState<PythonEvalResult | PythonEvalError | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const clientRef = useRef<PythonSandboxClient | null>(null);
  const drawerBtnRef = useRef<HTMLButtonElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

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
    setRuntimeState('loading');
    setRuntimeError(null);
    if (!clientRef.current) {
      clientRef.current = new PythonSandboxClient();
    }
    const res = await clientRef.current.init();
    if (res.ok) {
      setRuntimeState('ready');
    } else {
      setRuntimeState('error');
      setRuntimeError(res.error ?? 'Failed to start Python runtime.');
    }
  }, []);

  useEffect(() => {
    const client = new PythonSandboxClient();
    clientRef.current = client;
    void client.init().then((res) => {
      if (res.ok) setRuntimeState('ready');
      else {
        setRuntimeState('error');
        setRuntimeError(res.error ?? 'Offline or blocked: could not initialize Pyodide.');
      }
    });
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, []);

  const qIndex = useMemo(
    () => Math.max(0, PYTHON_QUESTIONS.findIndex((q) => q.id === activeId)),
    [activeId]
  );
  const question = PYTHON_QUESTIONS[qIndex] ?? PYTHON_QUESTIONS[0];
  const solution = PYTHON_SOLUTIONS[question.id];
  const code = drafts[question.id] ?? question.starter;

  const selectQuestion = useCallback((id: string) => {
    setActiveId(id);
    savePythonActiveQId(id);
    setLeftTab('problem');
    setHintsShown(1);
    setSolutionRevealed(false);
    setSolutionKind('reference');
    setEvalOutput(null);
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
      if (!client) return;
      setIsRunning(true);
      setEvalOutput(null);
      if (window.innerWidth < 768) setMobileTab('output');

      const res = await client.evaluate({
        code,
        functionName: question.function,
        examples: question.examples,
        hidden: PYTHON_HIDDEN[question.id] ?? [],
        mode,
        timeoutMs: 5000,
      });

      setIsRunning(false);
      setEvalOutput(res);

      // Runtime recovered cleanly if ready
      if (res.ok) {
        setRuntimeState('ready');
      } else if (res.timedOut || res.cancelled) {
        setRuntimeState('ready'); // Next Run auto-respawns worker cleanly!
      }

      // ONLY successful `Check` (examples + hidden) marks solved!
      if (mode === 'check' && res.ok && res.passedAll) {
        setSolvedIds((prev) => {
          const next = new Set(prev);
          next.add(question.id);
          savePythonStringSet(PY_SOLVED_KEY, next);
          onSolvedCountChange?.(next.size, PYTHON_QUESTIONS.length);
          return next;
        });
      }
    },
    [code, question, onSolvedCountChange]
  );

  const handleCancel = useCallback(() => {
    clientRef.current?.cancel();
    setIsRunning(false);
    setEvalOutput({ ok: false, cancelled: true, error: 'Execution cancelled.' });
  }, []);

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      if (!isRunning) void runEval('check');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!isRunning) void runEval('run');
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      const next = code.slice(0, s) + '    ' + code.slice(en);
      updateCode(next);
      requestAnimationFrame(() => ta.setSelectionRange(s + 4, s + 4));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const s = ta.selectionStart;
      const lineStart = code.lastIndexOf('\n', s - 1) + 1;
      const curLine = code.slice(lineStart, s);
      const base = curLine.match(/^\s*/)?.[0] ?? '';
      const extra = curLine.trimEnd().endsWith(':') ? '    ' : '';
      const ins = '\n' + base + extra;
      updateCode(code.slice(0, s) + ins + code.slice(ta.selectionEnd));
      requestAnimationFrame(() => ta.setSelectionRange(s + ins.length, s + ins.length));
    }
  };

  const syncCursor = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart ?? 0).split('\n');
    setCursorPos({ line: before.length, col: (before[before.length - 1]?.length ?? 0) + 1 });
  };

  const lineCount = code.split('\n').length;
  const lineHeightPx = Math.round(fontSize * 1.62);
  const diffColor =
    question.difficulty === 'Easy'
      ? 'var(--diff-easy)'
      : question.difficulty === 'Medium'
        ? 'var(--diff-medium)'
        : 'var(--diff-hard)';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Compact Python sub-bar (exercises drawer + sandbox runtime state) */}
      <div
        className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4 text-[12px]"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            ref={drawerBtnRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open Python exercises"
            className="ide-icon-btn inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border px-2 font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Menu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exercises</span>
          </button>
          <span className="truncate font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {question.track} · {solvedIds.size}/{PYTHON_QUESTIONS.length} solved
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
          {runtimeState === 'loading' && (
            <span style={{ color: 'var(--warn)' }}>Loading Pyodide…</span>
          )}
          {runtimeState === 'ready' && (
            <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sandboxed Python 3.12</span>
            </span>
          )}
          {runtimeState === 'error' && (
            <button
              type="button"
              onClick={() => void initSandbox()}
              className="rounded-[4px] border px-2 py-0.5 cursor-pointer"
              style={{ borderColor: 'var(--error-border)', color: 'var(--error)' }}
            >
              Retry runtime
            </button>
          )}
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <nav
        aria-label="Python workspace tabs"
        className="grid h-[40px] shrink-0 grid-cols-3 border-b md:hidden"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        {(['problem', 'editor', 'output'] as const).map((t) => {
          const active = mobileTab === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setMobileTab(t)}
              className="relative flex items-center justify-center text-[12.5px] font-medium capitalize cursor-pointer"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
            >
              {t}
              {active && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
            </button>
          );
        })}
      </nav>

      {/* Main Split Workspace */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANEL: Problem | Hints | Solution */}
        {!isFocusMode && (
          <aside
            className={`${mobileTab === 'problem' ? 'flex' : 'hidden'} md:flex h-full min-h-0 w-full md:w-[34%] shrink-0 flex-col md:border-r`}
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <div
              className="flex h-[40px] shrink-0 items-center justify-between border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <div role="tablist" aria-label="Python problem tabs" className="flex h-full items-center gap-4">
                {(['problem', 'hints', 'solution'] as const).map((t) => {
                  const active = leftTab === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLeftTab(t)}
                      className="relative flex h-full items-center text-[13px] font-medium capitalize cursor-pointer"
                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                    >
                      {t}
                      {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-0.5">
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
                  disabled={qIndex >= PYTHON_QUESTIONS.length - 1}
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
                  <p className="flex flex-wrap items-center gap-1.5 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>{question.id}</span>
                    <span>/</span>
                    <span>{question.topic}</span>
                    <span>·</span>
                    <span style={{ color: diffColor, fontWeight: 500 }}>{question.difficulty}</span>
                    {solvedIds.has(question.id) && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Solved
                        </span>
                      </>
                    )}
                  </p>
                  <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
                    {question.title}
                  </h1>
                  <p className="mt-2.5 text-[14.5px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                    {question.task}
                  </p>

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
                        <div style={{ color: 'var(--text-secondary)' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Call: </span>
                          {question.function}({ex.args.map(fmtPyValue).join(', ')})
                        </div>
                        <div className="mt-0.5" style={{ color: 'var(--accent)' }}>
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
              className="flex h-[42px] shrink-0 items-center justify-between border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <span className="font-mono text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                main.py
              </span>

              <div className="flex items-center gap-1.5 sm:gap-2">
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
                  disabled={isRunning || runtimeState === 'error'}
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
                  disabled={isRunning || runtimeState === 'error'}
                  onClick={() => void runEval('run')}
                  aria-label="Run Python"
                  title="Run visible examples only (Ctrl+Enter)"
                  className="inline-flex h-[32px] md:h-[30px] items-center gap-1.5 rounded-[5px] px-3 text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>{isRunning ? 'Running' : 'Run'}</span>
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 overflow-hidden font-mono" style={{ backgroundColor: 'var(--bg-editor)' }}>
              <div
                aria-hidden="true"
                className="w-[42px] shrink-0 select-none overflow-hidden border-r py-4 pr-2 text-right"
                style={{
                  backgroundColor: 'var(--bg-gutter)',
                  borderColor: 'var(--border-subtle)',
                  fontSize: `${Math.max(12, fontSize - 2)}px`,
                  lineHeight: `${lineHeightPx}px`,
                  color: 'var(--text-muted)',
                }}
              >
                {Array.from({ length: Math.max(1, lineCount) }, (_, i) => (
                  <div key={i} style={{ height: `${lineHeightPx}px` }}>
                    {i + 1}
                  </div>
                ))}
              </div>
              <textarea
                ref={taRef}
                aria-label="Python code editor"
                value={code}
                onChange={(e) => {
                  updateCode(e.target.value);
                  syncCursor(e.currentTarget);
                }}
                onKeyDown={handleEditorKeyDown}
                onClick={(e) => syncCursor(e.currentTarget)}
                onKeyUp={(e) => syncCursor(e.currentTarget)}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                style={{
                  fontSize: `${fontSize}px`,
                  lineHeight: `${lineHeightPx}px`,
                  color: 'var(--text-primary)',
                  caretColor: 'var(--text-primary)',
                }}
                className={`h-full w-full resize-none bg-transparent py-4 px-3 font-mono focus:outline-none ${wordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'}`}
              />
            </div>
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
              <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                Test output
              </span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {evalOutput && evalOutput.ok
                  ? `${evalOutput.mode === 'check' ? 'Check' : 'Examples'} · ${evalOutput.executionMs} ms`
                  : `Ln ${cursorPos.line}, Col ${cursorPos.col}`}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3 text-[13px]">
              {runtimeState === 'error' && runtimeError && (
                <div className="flex items-start gap-2 rounded-[5px] border p-3" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-medium">Python runtime unavailable</p>
                    <p className="mt-0.5 text-[12px]">{runtimeError}</p>
                  </div>
                </div>
              )}

              {!evalOutput && runtimeState !== 'error' && (
                <p style={{ color: 'var(--text-muted)' }}>
                  Click <strong>Run</strong> to test visible examples, or <strong>Check</strong> to evaluate examples plus hidden tests inside an isolated Python 3.12 sandbox.
                </p>
              )}

              {evalOutput && !evalOutput.ok && (
                <div className="rounded-[5px] border p-3 font-mono text-[12.5px]" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                  {evalOutput.error}
                </div>
              )}

              {evalOutput && evalOutput.ok && (
                <>
                  <div
                    className="rounded-[5px] border p-3"
                    style={{
                      backgroundColor: evalOutput.passedAll ? 'var(--accent-soft)' : 'var(--error-soft)',
                      borderColor: evalOutput.passedAll ? 'var(--accent-border)' : 'var(--error-border)',
                      color: evalOutput.passedAll ? 'var(--accent)' : 'var(--error)',
                    }}
                  >
                    <p className="font-semibold">
                      {evalOutput.passedAll
                        ? evalOutput.mode === 'check'
                          ? `Accepted — all ${evalOutput.examplesTotal + evalOutput.hiddenTotal} tests passed!`
                          : `All ${evalOutput.examplesTotal} visible examples passed.`
                        : 'Some tests failed.'}
                    </p>
                    <p className="mt-1 font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>
                      Examples: {evalOutput.examplesPassed} / {evalOutput.examplesTotal}
                      {evalOutput.mode === 'check' ? ` · Hidden: ${evalOutput.hiddenPassed} / ${evalOutput.hiddenTotal}` : ''}
                    </p>
                  </div>

                  {evalOutput.firstExampleFailure && (
                    <div className="rounded-[5px] border p-3 font-mono text-[12px] space-y-1" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                      <p className="font-sans text-[12.5px] font-semibold" style={{ color: 'var(--error)' }}>
                        First failing example (#{evalOutput.firstExampleFailure.index})
                      </p>
                      <p style={{ color: 'var(--text-secondary)' }}>
                        Input: {question.function}({evalOutput.firstExampleFailure.args.map(fmtPyValue).join(', ')})
                      </p>
                      <p style={{ color: 'var(--accent)' }}>
                        Expected: {fmtPyValue(evalOutput.firstExampleFailure.expected)}
                      </p>
                      {evalOutput.firstExampleFailure.error ? (
                        <p style={{ color: 'var(--error)' }}>Error: {evalOutput.firstExampleFailure.error}</p>
                      ) : (
                        <p style={{ color: 'var(--error)' }}>Actual: {fmtPyValue(evalOutput.firstExampleFailure.actual)}</p>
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
    </div>
  );
}
