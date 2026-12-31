'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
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
import questionsRaw from '@/data/pandas/questions.json';
import solutionsRaw from '@/data/pandas/solutions.json';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
import { diagnosePandasAttempt } from '@/lib/pandas/coach';
import {
  PD_BOOKMARKS_KEY,
  PD_SOLVED_KEY,
  loadPdActiveQId,
  loadPdDrafts,
  loadPdStringSet,
  recordPdCheckAttempt,
  savePdActiveQId,
  savePdDrafts,
  savePdStringSet,
} from '@/lib/pandas/storage';
import type {
  PandasDatasetSpec,
  PandasEvalError,
  PandasEvalResult,
  PandasPreview,
  PandasQuestion,
  PandasSolutionEntry,
} from '@/lib/pandas/types';
import type { LabModule } from '@/lib/python/storage';
import PythonCodeEditor from '@/components/python/PythonCodeEditor';
import DataFrameViewer from './DataFrameViewer';
import PandasQuestionDrawer from './PandasQuestionDrawer';
import PandasVisualizerModal from './PandasVisualizerModal';
import ReportProblemDialog from '@/components/feedback/ReportProblemDialog';

const PANDAS_QUESTIONS = questionsRaw as unknown as PandasQuestion[];
const PANDAS_SOLUTIONS = solutionsRaw as Record<string, PandasSolutionEntry>;

function specToStaticPreview(label: string, spec: PandasDatasetSpec): PandasPreview {
  const cols = spec.columns.map((name, ci) => {
    const vals = spec.rows.map((r) => r[ci]);
    const nullCount = vals.filter((v) => v === null || v === undefined).length;
    const uniq = new Set(vals.filter((v) => v !== null && v !== undefined).map((v) => JSON.stringify(v))).size;
    return {
      name,
      dtype: spec.dtypes?.[name] ?? (typeof vals.find((v) => v !== null) === 'number' ? 'numeric' : 'object'),
      nonNull: vals.length - nullCount,
      nullCount,
      unique: uniq,
    };
  });
  const rows = spec.rows.map((r) =>
    r.map((v) => {
      if (v === null || v === undefined) return { k: 'nan' as const, v: 'NaN' };
      if (typeof v === 'boolean') return { k: 'bool' as const, v: v ? 'True' : 'False' };
      if (typeof v === 'number') return { k: 'num' as const, v: String(v) };
      if (v === '') return { k: 'empty' as const, v: '""' };
      if (Array.isArray(v)) return { k: 'str' as const, v: JSON.stringify(v) };
      return { k: 'str' as const, v: String(v) };
    })
  );
  return {
    kind: 'dataframe',
    label,
    shape: [spec.rows.length, spec.columns.length],
    columns: cols,
    index: spec.rows.map((_, i) => String(i)),
    rows,
  };
}

interface BoundPandasOutcome {
  questionId: string;
  sourceSnapshot: string;
  outcome: PandasEvalResult | PandasEvalError;
}

interface PandasWorkspaceProps {
  fontSize: number;
  isFocusMode: boolean;
  onSolvedCountChange?: (solved: number, total: number) => void;
  onRuntimeStatusChange?: (st: { state: 'loading' | 'ready' | 'error'; label: string }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onOpenCrossLang?: (module: LabModule, id: string) => void;
}

export default function PandasWorkspace({
  fontSize,
  isFocusMode,
  onSolvedCountChange,
  onRuntimeStatusChange,
  onCursorChange,
  onOpenCrossLang,
}: PandasWorkspaceProps) {
  const [activeId, setActiveId] = useState(PANDAS_QUESTIONS[0].id);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [leftTab, setLeftTab] = useState<'problem' | 'hints' | 'solution'>('problem');
  const [dataTab, setDataTab] = useState<'input' | 'output' | 'expected' | 'compare'>('input');
  const [inputDsIdx, setInputDsIdx] = useState(0);
  const [mobileTab, setMobileTab] = useState<'problem' | 'editor' | 'data'>('problem');
  const [hintsShown, setHintsShown] = useState(1);
  const [solRevealed, setSolRevealed] = useState(false);
  const [solKind, setSolKind] = useState<'reference' | 'alternative'>('reference');
  const [copiedSol, setCopiedSol] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [vizOpen, setVizOpen] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);

  const [runtimeState, setRuntimeState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [boundOutcome, setBoundOutcome] = useState<BoundPandasOutcome | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const clientRef = useRef<PythonSandboxClient | null>(null);
  const drawerBtnRef = useRef<HTMLButtonElement>(null);
  const execSeqRef = useRef(0);
  const activeIdRef = useRef(activeId);
  const runtimeCbRef = useRef(onRuntimeStatusChange);

  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => { runtimeCbRef.current = onRuntimeStatusChange; }, [onRuntimeStatusChange]);

  const setStatus = useCallback((state: 'loading' | 'ready' | 'error', label: string, err?: string) => {
    setRuntimeState(state);
    setRuntimeError(err ?? null);
    runtimeCbRef.current?.({ state, label });
  }, []);

  // Hydrate Pandas-ONLY storage keys
  useEffect(() => {
    queueMicrotask(() => {
      const savedQ = loadPdActiveQId();
      if (savedQ && PANDAS_QUESTIONS.some((q) => q.id === savedQ)) setActiveId(savedQ);
      setDrafts(loadPdDrafts());
      const s = loadPdStringSet(PD_SOLVED_KEY);
      setSolvedIds(s);
      setBookmarkedIds(loadPdStringSet(PD_BOOKMARKS_KEY));
      setWordWrap(window.innerWidth < 768);
      onSolvedCountChange?.(s.size, PANDAS_QUESTIONS.length);
    });
  }, [onSolvedCountChange]);

  // Lazy-initialize Pyodide + self-hosted Pandas 2.2.3 + NumPy 2.0.2 ONLY when Pandas mounts!
  const initPandasRuntime = useCallback(async () => {
    setStatus('loading', 'Preparing Python runtime…');
    if (!clientRef.current) clientRef.current = new PythonSandboxClient();
    const t0 = performance.now();
    const pyRes = await clientRef.current.init();
    if (!pyRes.ok) {
      setStatus('error', 'Runtime unavailable · Retry', pyRes.error ?? 'Failed to initialize Python runtime.');
      return;
    }
    setStatus('loading', 'Preparing Pandas 2.2 + NumPy 2.0…');
    const pdRes = await clientRef.current.loadPandas();
    if (!pdRes.ok) {
      setStatus('error', 'Pandas unavailable · Retry', pdRes.error ?? 'Failed to load Pandas wheels.');
      return;
    }
    const totalSec = ((performance.now() - t0) / 1000).toFixed(1);
    const v = pdRes.versions;
    setStatus(
      'ready',
      `Pandas ${v?.pandas ?? '2.2.3'} · NumPy ${v?.numpy ?? '2.0.2'} · Sandboxed (${totalSec}s)`
    );
  }, [setStatus]);

  useEffect(() => {
    const client = new PythonSandboxClient();
    clientRef.current = client;
    let disposed = false;
    queueMicrotask(() => { if (!disposed) void initPandasRuntime(); });
    return () => {
      disposed = true;
      client.dispose();
      clientRef.current = null;
    };
  }, [initPandasRuntime]);

  const qIndex = useMemo(() => Math.max(0, PANDAS_QUESTIONS.findIndex((q) => q.id === activeId)), [activeId]);
  const question = PANDAS_QUESTIONS[qIndex] ?? PANDAS_QUESTIONS[0];
  const solution = PANDAS_SOLUTIONS[question.id];
  const code = drafts[question.id] ?? question.starter;

  const isStale = Boolean(boundOutcome && boundOutcome.questionId === question.id && boundOutcome.sourceSnapshot !== code);
  const outcome = boundOutcome && boundOutcome.questionId === question.id ? boundOutcome.outcome : null;

  const coachNotes = useMemo(() => {
    if (!outcome || isStale) return [];
    return diagnosePandasAttempt(code, outcome);
  }, [code, outcome, isStale]);

  const inputPreviews = useMemo(
    () => question.datasets.map((k) => specToStaticPreview(k, question.primaryInputs[k])),
    [question]
  );

  const selectQuestion = useCallback((id: string) => {
    setActiveId(id);
    savePdActiveQId(id);
    setLeftTab('problem');
    setDataTab('input');
    setInputDsIdx(0);
    setHintsShown(1);
    setSolRevealed(false);
    setSolKind('reference');
    setBoundOutcome(null);
    if (window.innerWidth < 768) setMobileTab('problem');
  }, []);

  const updateCode = useCallback(
    (next: string) => {
      setDrafts((prev) => {
        const up = { ...prev, [question.id]: next };
        savePdDrafts(up);
        return up;
      });
    },
    [question.id]
  );

  const handleToggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      savePdStringSet(PD_BOOKMARKS_KEY, next);
      return next;
    });
  }, []);

  const runEval = useCallback(
    async (mode: 'run' | 'check') => {
      const client = clientRef.current;
      if (!client || runtimeState !== 'ready') return;
      const myExec = ++execSeqRef.current;
      const snapQId = question.id;
      const snapCode = code;

      setIsRunning(true);
      setDataTab('output');
      if (window.innerWidth < 768) setMobileTab('data');

      const raw = await client.evaluatePandas({
        code: snapCode,
        refCode: solution?.reference ?? '',
        functionName: question.function,
        inputs: question.primaryInputs,
        altInputs: mode === 'check' ? [question.altDatasets] : [],
        compareOptions: question.compareOptions as Record<string, unknown>,
        mode,
        timeoutMs: 10000,
      });

      if (myExec !== execSeqRef.current) return;
      setIsRunning(false);
      const parsed = raw as unknown as PandasEvalResult | PandasEvalError;

      if (activeIdRef.current === snapQId) {
        setBoundOutcome({ questionId: snapQId, sourceSnapshot: snapCode, outcome: parsed });
        if (parsed.ok && !parsed.passedAll) setDataTab('compare');
      }

      if (mode === 'check' && !(parsed.ok === false && parsed.cancelled)) {
        const notes = diagnosePandasAttempt(snapCode, parsed);
        recordPdCheckAttempt({
          questionId: snapQId,
          passed: Boolean(parsed.ok && parsed.passedAll),
          mistakeTitle: notes[0]?.title,
        });
        if (parsed.ok && parsed.passedAll) {
          setSolvedIds((prev) => {
            const next = new Set(prev);
            next.add(snapQId);
            savePdStringSet(PD_SOLVED_KEY, next);
            onSolvedCountChange?.(next.size, PANDAS_QUESTIONS.length);
            return next;
          });
        }
      }
    },
    [code, question, solution, runtimeState, onSolvedCountChange]
  );

  const handleCancel = () => {
    execSeqRef.current += 1;
    clientRef.current?.cancel();
    setIsRunning(false);
    setBoundOutcome({ questionId: question.id, sourceSnapshot: code, outcome: { ok: false, cancelled: true, error: 'Execution cancelled.' } });
  };

  const diffColor =
    question.difficulty === 'Easy' ? 'var(--diff-easy)' : question.difficulty === 'Medium' ? 'var(--diff-medium)' : 'var(--diff-hard)';
  const hasNext = qIndex < PANDAS_QUESTIONS.length - 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Mobile Primary Tabs: Problem | Editor | Data */}
      <nav aria-label="Pandas workspace tabs" className="grid h-[42px] shrink-0 grid-cols-3 border-b md:hidden" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
        {(['problem', 'editor', 'data'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-current={mobileTab === t ? 'page' : undefined}
            onClick={() => setMobileTab(t)}
            className="relative flex items-center justify-center text-[13px] font-medium capitalize cursor-pointer"
            style={{ color: mobileTab === t ? 'var(--text-primary)' : 'var(--text-secondary)' }}
          >
            {t}
            {mobileTab === t && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
          </button>
        ))}
      </nav>

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT 32%: Problem | Hints | Solution */}
        {!isFocusMode && (
          <aside
            className={`${mobileTab === 'problem' ? 'flex' : 'hidden'} md:flex h-full min-h-0 w-full md:w-[32%] shrink-0 flex-col md:border-r`}
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b px-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <div className="flex h-full items-center gap-3 min-w-0">
                <button
                  ref={drawerBtnRef}
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Quick switch Pandas exercises"
                  title={`Browse all ${PANDAS_QUESTIONS.length} Pandas exercises`}
                  className="ide-icon-btn inline-flex h-[28px] shrink-0 items-center gap-1 rounded-[4px] border px-2 text-[12px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-app)' }}
                >
                  <Menu className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick switch</span>
                </button>
                <div role="tablist" aria-label="Pandas problem tabs" className="flex h-full items-center gap-3">
                  {(['problem', 'hints', 'solution'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={leftTab === t}
                      onClick={() => setLeftTab(t)}
                      className="relative flex h-full items-center text-[12.5px] font-medium capitalize cursor-pointer"
                      style={{ color: leftTab === t ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                    >
                      {t === 'problem' ? (<><span className="md:hidden">Task</span><span className="hidden md:inline">Problem</span></>) : t}
                      {leftTab === t && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-0.5">
                <button type="button" aria-label="Previous Pandas exercise" disabled={qIndex === 0} onClick={() => selectQuestion(PANDAS_QUESTIONS[qIndex - 1].id)} className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] disabled:opacity-30 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label="Next Pandas exercise" disabled={!hasNext} onClick={() => selectQuestion(PANDAS_QUESTIONS[qIndex + 1].id)} className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] disabled:opacity-30 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {leftTab === 'problem' && (
                <>
                  <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>{question.topic}</span>
                    <span>·</span>
                    <span style={{ color: diffColor, fontWeight: 500 }}>{question.difficulty}</span>
                    {solvedIds.has(question.id) && (
                      <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
                        <Check className="h-3 w-3" />Solved
                      </span>
                    )}
                  </p>
                  <h1 className="text-[21px] font-semibold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>
                    {question.title}
                  </h1>
                  <p className="text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                    {question.task}
                  </p>
                  <div className="rounded-[5px] border p-3 font-mono text-[11.5px] space-y-1" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                    <p>Signature: <span style={{ color: 'var(--accent)' }}>{question.function}({question.params.join(', ')})</span></p>
                    <p>Returns: <span style={{ color: 'var(--text-primary)' }}>{question.returnContract}</span></p>
                    <p>Datasets: <span style={{ color: 'var(--text-primary)' }}>{question.datasets.join(', ')}</span></p>
                  </div>

                  {question.crossLang && question.crossLang.length > 0 && onOpenCrossLang && (
                    <div className="rounded-[5px] border p-3 space-y-1.5" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}>
                      <p className="font-mono text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>
                        Try this problem in another language
                      </p>
                      {question.crossLang.map((ref) => (
                        <button
                          key={`${ref.module}-${ref.id}`}
                          type="button"
                          onClick={() => onOpenCrossLang(ref.module, ref.id)}
                          className="flex w-full items-center justify-between gap-2 text-left text-[12.5px] cursor-pointer hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          <span>{ref.label}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </button>
                      ))}
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{question.crossLang[0].note}</p>
                    </div>
                  )}
                </>
              )}

              {leftTab === 'hints' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[13px] font-semibold">
                    <Lightbulb className="h-4 w-4" style={{ color: 'var(--warn)' }} />
                    <span>Progressive hints</span>
                  </div>
                  {question.hints.slice(0, hintsShown).map((h, i) => (
                    <div key={i} className="rounded-[5px] border p-3 text-[13px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                      <p className="mb-1 font-mono text-[10.5px] uppercase" style={{ color: 'var(--accent)' }}>Hint {i + 1} / 3</p>
                      <p>{h}</p>
                    </div>
                  ))}
                  {hintsShown < question.hints.length && (
                    <button type="button" onClick={() => setHintsShown((n) => n + 1)} className="rounded-[5px] border px-3 py-1.5 text-[12.5px] cursor-pointer" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>
                      Show hint {hintsShown + 1}
                    </button>
                  )}
                </div>
              )}

              {leftTab === 'solution' && (
                <div className="space-y-3">
                  {!solRevealed ? (
                    <div className="rounded-[6px] border p-4 text-center" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
                      <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>Try solving with hints first. Reference and alternative solutions stay hidden until requested.</p>
                      <button type="button" onClick={() => setSolRevealed(true)} className="mt-3 rounded-[5px] border px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer" style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
                        Reveal solutions
                      </button>
                    </div>
                  ) : solution && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          {(['reference', 'alternative'] as const).map((k) => (
                            <button key={k} type="button" aria-pressed={solKind === k} onClick={() => setSolKind(k)} className="rounded-[4px] border px-2.5 py-1 text-[12px] capitalize cursor-pointer" style={{ borderColor: solKind === k ? 'var(--accent-border)' : 'var(--border)', backgroundColor: solKind === k ? 'var(--accent-soft)' : 'var(--bg-header)', color: solKind === k ? 'var(--accent)' : 'var(--text-secondary)' }}>
                              {k}
                            </button>
                          ))}
                        </div>
                        <button type="button" onClick={() => { void navigator.clipboard.writeText(solution[solKind]); setCopiedSol(true); setTimeout(() => setCopiedSol(false), 1400); }} className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11.5px] cursor-pointer" style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                          <Copy className="h-3 w-3" />
                          <span>{copiedSol ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-[6px] border p-3 font-mono text-[12px] leading-[1.55]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}>
                        {solution[solKind]}
                      </pre>
                      <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}><strong style={{ color: 'var(--text-primary)' }}>Approach:</strong> {solution.explanation}</p>
                      <p className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{solution.complexity}</p>
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT 68%: Editor + Input/Output/Expected/Compare */}
        <div className={`${mobileTab === 'problem' ? 'hidden' : 'flex'} md:flex min-w-0 flex-1 flex-col min-h-0`}>
          {/* Editor */}
          <div className={`${mobileTab === 'data' ? 'hidden' : 'flex'} md:flex min-h-[180px] flex-1 flex-col overflow-hidden md:h-[48%] md:flex-none`}>
            <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <span className="truncate font-mono text-[13px] font-medium">main.py</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button type="button" aria-label="Toggle word wrap" onClick={() => setWordWrap((w) => !w)} className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer" style={{ color: wordWrap ? 'var(--accent)' : 'var(--text-secondary)' }}>
                  <WrapText className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label="Reset starter code" onClick={() => updateCode(question.starter)} className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label="Report a problem" title="Report a problem (local JSON only)" onClick={() => setReportOpen(true)} className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                  <Flag className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={runtimeState !== 'ready'}
                  onClick={() => setVizOpen(true)}
                  aria-label="Visualize DataFrame transformation"
                  className="inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2 text-[12px] font-medium disabled:opacity-45 cursor-pointer"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Visualize</span>
                </button>
                {isRunning && (
                  <button type="button" onClick={handleCancel} className="inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2 text-[12px] font-medium cursor-pointer" style={{ borderColor: 'var(--error-border)', backgroundColor: 'var(--error-soft)', color: 'var(--error)' }}>
                    <Square className="h-3 w-3 fill-current" />
                    <span>Cancel</span>
                  </button>
                )}
                <button type="button" disabled={isRunning || runtimeState !== 'ready'} onClick={() => void runEval('check')} aria-label="Check Pandas" className="inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2.5 text-[12.5px] font-medium disabled:opacity-45 cursor-pointer" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>
                  <Check className="h-3.5 w-3.5" />
                  <span>Check</span>
                </button>
                <button type="button" disabled={isRunning || runtimeState !== 'ready'} onClick={() => void runEval('run')} aria-label={isRunning ? 'Running Pandas' : runtimeState === 'loading' ? 'Loading Pandas…' : 'Run Pandas'} className="inline-flex h-[30px] items-center gap-1 rounded-[5px] px-3 text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer" style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}>
                  <Play className="h-3 w-3 fill-current" />
                  <span>{isRunning ? 'Running' : runtimeState === 'loading' ? 'Loading…' : 'Run'}</span>
                </button>
              </div>
            </div>
            <PythonCodeEditor
              value={code}
              fontSize={fontSize}
              wordWrap={wordWrap}
              onChange={updateCode}
              onRun={() => { if (!isRunning && runtimeState === 'ready') void runEval('run'); }}
              onCheck={() => { if (!isRunning && runtimeState === 'ready') void runEval('check'); }}
              onCursorChange={(pos) => { setCursorPos(pos); onCursorChange?.(pos); }}
            />
          </div>

          {/* Data Panel: Input | Output | Expected | Compare */}
          <div className={`${mobileTab === 'editor' ? 'hidden' : 'flex'} md:flex min-h-[200px] flex-1 flex-col overflow-hidden border-t`} style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}>
            <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b px-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <div role="tablist" aria-label="Pandas data views" className="flex h-full items-center gap-4">
                {(['input', 'output', 'expected', 'compare'] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={dataTab === t} onClick={() => setDataTab(t)} className="relative flex h-full items-center text-[12px] font-medium capitalize cursor-pointer" style={{ color: dataTab === t ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                    {t}
                    {dataTab === t && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {outcome && outcome.ok ? `${outcome.executionMs} ms` : `Ln ${cursorPos.line}, Col ${cursorPos.col}`}
              </span>
            </div>

            {runtimeState === 'error' && runtimeError && (
              <div className="m-3 flex items-center justify-between gap-3 rounded-[5px] border p-3 text-[12.5px]" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{runtimeError}</span>
                <button type="button" onClick={() => void initPandasRuntime()} className="rounded-[4px] border px-2 py-1 text-[11.5px] cursor-pointer" style={{ borderColor: 'var(--error-border)' }}>Retry</button>
              </div>
            )}

            {dataTab === 'input' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {inputPreviews.length > 1 && (
                  <div className="flex shrink-0 gap-1.5 border-b px-3 py-1.5" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                    {inputPreviews.map((p, i) => (
                      <button key={p.label} type="button" onClick={() => setInputDsIdx(i)} className="rounded-[4px] border px-2 py-0.5 font-mono text-[11px] cursor-pointer" style={{ borderColor: i === inputDsIdx ? 'var(--accent-border)' : 'var(--border)', backgroundColor: i === inputDsIdx ? 'var(--accent-soft)' : 'var(--bg-app)', color: i === inputDsIdx ? 'var(--accent)' : 'var(--text-secondary)' }}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
                <DataFrameViewer preview={inputPreviews[inputDsIdx] ?? inputPreviews[0]} />
              </div>
            )}

            {dataTab === 'output' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {isStale && (
                  <div className="shrink-0 border-b px-3 py-1.5 text-[12px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                    Code modified — showing previous results{solvedIds.has(question.id) ? ' · Previously solved' : ''}.
                  </div>
                )}
                {outcome && outcome.ok && !isStale && (
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-[12.5px]" style={{ backgroundColor: outcome.passedAll ? 'var(--accent-soft)' : 'var(--error-soft)', borderColor: outcome.passedAll ? 'var(--accent-border)' : 'var(--error-border)', color: outcome.passedAll ? 'var(--accent)' : 'var(--error)' }}>
                    <span className="font-semibold">
                      {outcome.passedAll
                        ? outcome.mode === 'check' ? 'Accepted — primary & alternate datasets passed' : 'Primary dataset matched'
                        : outcome.primaryMatched ? 'Failed alternate dataset check' : 'Output does not match expected'}
                    </span>
                    {outcome.passedAll && outcome.mode === 'check' && hasNext && (
                      <button type="button" onClick={() => selectQuestion(PANDAS_QUESTIONS[qIndex + 1].id)} className="inline-flex items-center gap-1 rounded-[4px] px-2.5 py-1 text-[12px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}>
                        <span>Next exercise</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
                {outcome && !outcome.ok && !isStale ? (
                  <div className="overflow-y-auto p-3 space-y-2">
                    <pre className="rounded-[5px] border p-3 font-mono text-[12px] whitespace-pre-wrap" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
                      {outcome.error}
                    </pre>
                    {coachNotes.map((n) => (
                      <div key={n.id} className="rounded-[5px] border p-3 text-[12.5px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                        <p className="font-semibold">{n.title} <span className="ml-1 font-mono text-[10px] uppercase" style={{ color: 'var(--warn)' }}>{n.confidence}</span></p>
                        <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>{n.detail}</p>
                        <p className="mt-1" style={{ color: 'var(--accent)' }}>Hint: {n.actionHint}</p>
                      </div>
                    ))}
                  </div>
                ) : outcome && outcome.ok ? (
                  <DataFrameViewer preview={outcome.actualPreview} />
                ) : (
                  <p className="p-4 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                    {runtimeState === 'loading' ? 'Preparing Pandas 2.2 + NumPy 2.0 in isolated browser sandbox… You can inspect datasets and write code while it loads.' : 'Click Run or Check to evaluate your function inside real Pandas 2.2.'}
                  </p>
                )}
              </div>
            )}

            {dataTab === 'expected' && (
              <DataFrameViewer
                preview={outcome && outcome.ok ? outcome.expectedPreview : null}
                emptyText="Run or Check your code to compute and view the expected DataFrame output."
              />
            )}

            {dataTab === 'compare' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {outcome && outcome.ok ? (
                  <>
                    {outcome.diff && (
                      <div className="shrink-0 border-b px-3 py-2 text-[12px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--error)' }}>{outcome.diff.compatible ? 'Values/rows differ: ' : 'Schema incompatible: '}</strong>
                        {outcome.diff.summary}
                        {outcome.diff.missingCols.length > 0 && ` Missing columns: ${outcome.diff.missingCols.join(', ')}.`}
                        {outcome.diff.extraCols.length > 0 && ` Extra columns: ${outcome.diff.extraCols.join(', ')}.`}
                      </div>
                    )}
                    {coachNotes.length > 0 && (
                      <div className="shrink-0 border-b px-3 py-2 text-[12px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--accent)' }}>
                        <strong>Pandas Coach:</strong> {coachNotes[0].title} — {coachNotes[0].actionHint}
                      </div>
                    )}
                    <div className="grid min-h-0 flex-1 grid-rows-2 md:grid-rows-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex min-h-0 flex-col overflow-hidden">
                        <DataFrameViewer preview={{ ...outcome.actualPreview, label: 'Your output' }} compact />
                      </div>
                      <div className="flex min-h-0 flex-col overflow-hidden">
                        <DataFrameViewer preview={outcome.expectedPreview ? { ...outcome.expectedPreview, label: 'Expected output' } : null} compact />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="p-4 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Run or Check your code to compare actual vs expected DataFrames side-by-side.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <PandasQuestionDrawer
        open={drawerOpen}
        questions={PANDAS_QUESTIONS}
        activeQuestionId={question.id}
        solvedIds={solvedIds}
        bookmarkedIds={bookmarkedIds}
        onSelect={selectQuestion}
        onToggleBookmark={handleToggleBookmark}
        onClose={() => setDrawerOpen(false)}
        triggerRef={drawerBtnRef}
      />

      <PandasVisualizerModal
        open={vizOpen}
        clientRef={clientRef}
        initialPresetId={question.vizPresetId}
        userCode={code}
        userFunctionName={question.function}
        userInputs={question.primaryInputs}
        onClose={() => setVizOpen(false)}
      />

      <ReportProblemDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        tech="pandas"
        mode="practice"
        questionId={question.id}
        questionTitle={question.title}
        currentCode={code}
      />
    </div>
  );
}
