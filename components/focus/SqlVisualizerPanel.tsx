'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { DEMO_FIXTURE_SQL, GUIDED_EXAMPLES } from '@/lib/sqlVisualizer/demoFixture';
import {
  buildVisualizationPlan,
  type RowTone,
  type SqliteLikeDb,
  type VisualRow,
  type VisualizePlanResult,
} from '@/lib/sqlVisualizer/planner';
import { HighlightedSqlTokens } from './SqlCodeView';

export type VisualizerMode = 'query' | 'examples';

interface SqlVisualizerPanelProps {
  /** Current SQL inside the learner's editor */
  userSql: string;
  /** Active practice SQLite database instance (used read-only for 'query' mode) */
  practiceDb: SqliteLikeDb | null;
  /** sql.js constructor module for spinning up an isolated demo DB for Guided Examples */
  sqlModule: { Database: new () => SqliteLikeDb & { run: (sql: string) => void; close?: () => void } } | null;
  /** Active question ID — changing question invalidates prior steps cleanly */
  questionId: string;
  /** Whether to show ordinary Results tab button */
  onBackToResults: () => void;
  /** Close visualizer and restore focus to invoking button */
  onClose: () => void;
  /** Optional mobile layout hint */
  isMobileView?: boolean;
  /** Optional initial mode (defaults to 'query' if editor has SQL, else 'examples') */
  initialMode?: VisualizerMode;
  /** Optional guided example ID to pre-select (e.g., from SQL Coach "Visualize example") */
  initialExampleId?: string;
}

const TONE_COLOR: Record<RowTone, string> = {
  mint: 'var(--accent)',
  blue: 'var(--sql-function)',
  amber: 'var(--warn)',
  neutral: 'var(--text-muted)',
  none: 'transparent',
};

const TONE_BG: Record<RowTone, string> = {
  mint: 'var(--accent-soft)',
  blue: 'rgba(126, 200, 227, 0.1)',
  amber: 'var(--warn-soft)',
  neutral: 'transparent',
  none: 'transparent',
};

function formatCellText(val: VisualRow['values'][number]): {
  text: string;
  isNull: boolean;
  isPending: boolean;
  isBadge: boolean;
  title?: string;
} {
  if (val === null) return { text: 'NULL', isNull: true, isPending: false, isBadge: false };
  if (typeof val === 'object') {
    if ('pending' in val) {
      return { text: '— pending', isNull: false, isPending: true, isBadge: false };
    }
    return { text: val.badge, isNull: false, isPending: false, isBadge: true };
  }
  if (typeof val === 'number') {
    const formatted = Number.isInteger(val)
      ? val.toLocaleString('en-US')
      : val.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return {
      text: formatted,
      isNull: false,
      isPending: false,
      isBadge: false,
      title: Number.isInteger(val) ? undefined : `Exact value: ${val}`,
    };
  }
  return { text: String(val), isNull: false, isPending: false, isBadge: false };
}

export default function SqlVisualizerPanel({
  userSql,
  practiceDb,
  sqlModule,
  questionId,
  onBackToResults,
  onClose,
  isMobileView = false,
  initialMode,
  initialExampleId,
}: SqlVisualizerPanelProps) {
  const [mode, setMode] = useState<VisualizerMode>(
    initialMode ?? (userSql.trim() ? 'query' : 'examples')
  );
  const [exampleIdx, setExampleIdx] = useState(() => {
    if (!initialExampleId) return 0;
    const found = GUIDED_EXAMPLES.findIndex((ex) => ex.id === initialExampleId);
    return found >= 0 ? found : 0;
  });
  const [expanded, setExpanded] = useState(false);
  const [showMobileSql, setShowMobileSql] = useState(false);

  // Playback state — ALWAYS starts paused per spec
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const timerRef = useRef<number | null>(null);
  const reqSeqRef = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const prevPositionsRef = useRef<Map<string, number>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);

  // Lazily build isolated ephemeral demo fixture DB (NEVER touches practice databases!)
  const demoDb = useMemo(() => {
    if (!sqlModule) return null;
    try {
      const db = new sqlModule.Database();
      db.run(DEMO_FIXTURE_SQL);
      return db;
    } catch {
      return null;
    }
  }, [sqlModule]);

  useEffect(() => {
    return () => {
      try {
        demoDb?.close?.();
      } catch {
        // noop
      }
    };
  }, [demoDb]);

  // Compute plan synchronously from the isolated or read-only active SQLite DB
  const planState = useMemo<{ key: string; plan: VisualizePlanResult }>(() => {
    const activeExample = GUIDED_EXAMPLES[exampleIdx];
    const cacheKey = `${mode}|${questionId}|${mode === 'examples' ? activeExample.id : userSql}`;
    if (mode === 'examples') {
      if (!demoDb) {
        return {
          key: cacheKey,
          plan: {
            supported: false,
            reason: 'Visualization unavailable for this query',
            detail: 'SQLite engine is still initializing.',
          },
        };
      }
      return { key: cacheKey, plan: buildVisualizationPlan(demoDb, activeExample.sql) };
    }

    if (!practiceDb) {
      return {
        key: cacheKey,
        plan: {
          supported: false,
          reason: 'Visualization unavailable for this query',
          detail: 'SQLite engine is still initializing.',
        },
      };
    }

    return {
      key: cacheKey,
      plan: buildVisualizationPlan(practiceDb, userSql),
    };
  }, [mode, exampleIdx, questionId, userSql, practiceDb, demoDb]);

  const plan = planState.plan;
  const totalSteps = plan.supported ? plan.steps.length : 0;
  const safeStepIdx = totalSteps > 0 ? Math.min(stepIdx, totalSteps - 1) : 0;
  const currentStep = plan.supported ? plan.steps[safeStepIdx] : null;

  // Reset playback cleanly whenever query/mode/example/question changes (via derived guard + timer stop)
  const lastPlanKeyRef = useRef<string>(planState.key);
  useEffect(() => {
    reqSeqRef.current += 1;
    if (lastPlanKeyRef.current !== planState.key) {
      lastPlanKeyRef.current = planState.key;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      queueMicrotask(() => {
        setIsPlaying(false);
        setStepIdx(0);
      });
    }
  }, [planState.key]);

  const stopPlayback = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Playback timer lifecycle + auto-stop on final step + visibility pause
  useEffect(() => {
    if (!isPlaying || !plan.supported || totalSteps <= 1) return undefined;
    const seq = reqSeqRef.current;
    const intervalMs = Math.max(400, Math.round(2800 / speed));
    timerRef.current = window.setInterval(() => {
      if (reqSeqRef.current !== seq) return;
      setStepIdx((prev) => {
        if (prev + 1 >= totalSteps - 1) {
          stopPlayback();
          return totalSteps - 1;
        }
        return prev + 1;
      });
    }, intervalMs);

    const onVis = () => {
      if (document.hidden) stopPlayback();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isPlaying, plan.supported, totalSteps, speed, stopPlayback]);

  // Smooth FLIP row animations over 350–470ms (respecting prefers-reduced-motion)
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board || !currentStep) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rowEls = Array.from(board.querySelectorAll<HTMLElement>('[data-vis-row-key]'));
    const nextPositions = new Map<string, number>();

    rowEls.forEach((el) => {
      const k = el.dataset.visRowKey;
      if (k) nextPositions.set(k, el.getBoundingClientRect().top);
    });

    if (!prefersReduced && prevPositionsRef.current.size > 0) {
      rowEls.forEach((el, idx) => {
        const k = el.dataset.visRowKey ?? '';
        const prevY = prevPositionsRef.current.get(k);
        const curY = nextPositions.get(k) ?? 0;
        const dy = prevY === undefined ? 8 : prevY - curY;
        if (typeof el.animate === 'function' && (Math.abs(dy) > 0.5 || prevY === undefined)) {
          el.animate(
            [
              {
                transform: `translateY(${dy}px)`,
                opacity: prevY === undefined ? 0.25 : 0.78,
              },
              { transform: 'translateY(0px)', opacity: 1 },
            ],
            {
              duration: 440,
              delay: Math.min(idx * 22, 160),
              easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)',
              fill: 'backwards',
            }
          );
        }
      });
    }

    prevPositionsRef.current = nextPositions;
  }, [currentStep]);

  const handleTogglePlay = useCallback(() => {
    if (!plan.supported || totalSteps <= 1) return;
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (safeStepIdx >= totalSteps - 1) setStepIdx(0);
    setIsPlaying(true);
  }, [plan.supported, totalSteps, isPlaying, safeStepIdx, stopPlayback]);

  const handleStep = useCallback(
    (next: number) => {
      stopPlayback();
      setStepIdx(Math.max(0, Math.min(next, Math.max(0, totalSteps - 1))));
    },
    [stopPlayback, totalSteps]
  );

  // Scoped keyboard shortcuts — NEVER intercept typing inside the SQL editor, inputs, or selects!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (expanded) {
          e.preventDefault();
          e.stopPropagation();
          setExpanded(false);
          return;
        }
        if (!inEditable) {
          e.preventDefault();
          e.stopPropagation();
          stopPlayback();
          onClose();
        }
        return;
      }

      if (inEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!containerRef.current?.contains(target)) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStep(safeStepIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStep(safeStepIdx - 1);
      } else if (e.key === ' ') {
        if (target?.tagName !== 'BUTTON') {
          e.preventDefault();
          handleTogglePlay();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, safeStepIdx, handleStep, handleTogglePlay, stopPlayback, onClose]);

  const activeSql = mode === 'examples' ? GUIDED_EXAMPLES[exampleIdx].sql : userSql;
  const activeSqlLines = useMemo(() => activeSql.replace(/\r\n/g, '\n').split('\n'), [activeSql]);
  const activeClauseText = currentStep
    ? (activeSqlLines[currentStep.activeLine - 1] ?? '').trim()
    : '';
  const activeExample = GUIDED_EXAMPLES[exampleIdx];

  const shellClass = expanded
    ? 'fixed inset-0 z-[55] flex flex-col'
    : 'flex h-full min-h-0 flex-col';

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      role={expanded ? 'dialog' : 'region'}
      aria-modal={expanded ? 'true' : undefined}
      aria-label="Visual SQL execution"
      className={shellClass}
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        borderTop: expanded ? undefined : '1px solid var(--border)',
      }}
    >
      {/* Top Bar */}
      <div
        className="flex min-h-[44px] shrink-0 flex-col gap-1.5 border-b px-3 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:py-1 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start sm:gap-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {/* Return one click to Results (desktop only — mobile already has primary Results tab!) */}
            {!isMobileView && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    onBackToResults();
                  }}
                  className="ide-icon-btn shrink-0 rounded-[4px] px-2 py-1 text-[12px] font-medium cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Results
                </button>

                <span
                  aria-hidden="true"
                  className="h-4 w-px shrink-0"
                  style={{ backgroundColor: 'var(--border)' }}
                />
              </>
            )}

            {/* Mode Toggle: Your query | Guided examples */}
            <div
              className="inline-flex shrink-0 rounded-[5px] border p-0.5 text-[11px] sm:text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
              }}
            >
              <button
                type="button"
                aria-pressed={mode === 'query'}
                onClick={() => setMode('query')}
                className="rounded-[4px] px-2 py-0.5 cursor-pointer"
                style={{
                  backgroundColor: mode === 'query' ? 'var(--bg-elevated)' : 'transparent',
                  color: mode === 'query' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                Your query
              </button>
              <button
                type="button"
                aria-pressed={mode === 'examples'}
                onClick={() => setMode('examples')}
                className="rounded-[4px] px-2 py-0.5 cursor-pointer"
                style={{
                  backgroundColor: mode === 'examples' ? 'var(--bg-elevated)' : 'transparent',
                  color: mode === 'examples' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                Guided examples
              </button>
            </div>
          </div>

          {/* Mobile close button stays anchored on row 1 */}
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onClose();
            }}
            aria-label="Close visualizer"
            title="Close visualizer"
            className="ide-icon-btn grid h-[28px] w-[28px] shrink-0 place-items-center rounded-[5px] cursor-pointer sm:hidden"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end">
          {mode === 'examples' && (
            <select
              aria-label="Choose guided SQL example"
              value={exampleIdx}
              onChange={(e) => setExampleIdx(Number(e.target.value))}
              className="h-[28px] w-full sm:w-auto sm:max-w-[190px] rounded-[5px] border px-2 font-mono text-[11px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {GUIDED_EXAMPLES.map((ex, idx) => (
                <option key={ex.id} value={idx}>
                  {String(idx + 1).padStart(2, '0')} / {ex.shortLabel}
                </option>
              ))}
            </select>
          )}

          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <span
              className="hidden font-mono text-[11px] lg:inline mr-1"
              style={{ color: 'var(--text-muted)' }}
            >
              {mode === 'examples' ? 'Sample data · Isolated' : 'Logical walkthrough'}
            </span>

            {!isMobileView && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Collapse visualizer' : 'Expand visualizer'}
                title={expanded ? 'Collapse (Esc)' : 'Expand side-by-side view'}
                className="ide-icon-btn grid h-[28px] w-[28px] place-items-center rounded-[5px] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                stopPlayback();
                onClose();
              }}
              aria-label="Close visualizer"
              title="Close visualizer"
              className="ide-icon-btn grid h-[28px] w-[28px] place-items-center rounded-[5px] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div
        className={`flex min-h-0 flex-1 overflow-hidden ${
          expanded ? 'flex-col md:grid md:grid-cols-[36%_1fr]' : 'flex-col'
        }`}
      >
        {/* Left SQL Pane when Expanded on Desktop */}
        {expanded && !isMobileView && (
          <aside
            aria-label="Visualized SQL query"
            className="flex min-h-0 flex-col border-r overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="border-b px-5 py-4" style={{ borderColor: 'var(--border)' }}>
              <p className="font-mono text-[11px] tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>
                {mode === 'examples' ? 'GUIDED EXAMPLE · SAMPLE DATA' : 'YOUR QUERY · LOGICAL WALKTHROUGH'}
              </p>
              <h2 className="mt-1.5 text-[20px] font-semibold tracking-[-0.02em]">
                {mode === 'examples'
                  ? activeExample.title
                  : plan.supported
                    ? plan.templateLabel
                    : 'Unsupported query'}
              </h2>
              {mode === 'examples' && (
                <p className="mt-1 text-[13px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                  {activeExample.task}
                </p>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-auto py-3 font-mono text-[13px] leading-[1.8]">
              {activeSqlLines.map((ln, idx) => {
                const isActive = currentStep?.activeLine === idx + 1;
                return (
                  <div
                    key={idx}
                    className="flex px-2 whitespace-pre-wrap break-words"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                      borderLeft: `3px solid ${isActive ? 'var(--accent)' : 'transparent'}`,
                    }}
                  >
                    <span
                      className="w-8 shrink-0 select-none pr-3 text-right text-[11px]"
                      style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      {idx + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <HighlightedSqlTokens code={ln || ' '} />
                    </span>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Right / Main Visual Stage */}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!plan.supported ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
              <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {plan.reason}
              </p>
              {plan.detail && (
                <p className="max-w-[52ch] text-[13px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                  {plan.detail}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {mode === 'query' && (
                  <button
                    type="button"
                    onClick={() => setMode('examples')}
                    className="rounded-[5px] border px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }}
                  >
                    Try 6 guided examples
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    onBackToResults();
                  }}
                  className="rounded-[5px] border px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Back to Results
                </button>
              </div>
            </div>
          ) : currentStep ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3 pb-5 sm:px-5 sm:py-4">
                {/* Labeled Step Timeline */}
                <div role="tablist" aria-label="Execution steps" className="mb-3.5 flex gap-1 overflow-x-auto pb-1">
                  {plan.steps.map((s, idx) => {
                    const isCurrent = idx === safeStepIdx;
                    const isPast = idx < safeStepIdx;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={isCurrent}
                        aria-current={isCurrent ? 'step' : undefined}
                        onClick={() => handleStep(idx)}
                        className="min-w-[60px] flex-1 border-t-[3px] px-1.5 py-2 text-center font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          borderColor: isCurrent
                            ? 'var(--accent)'
                            : isPast
                              ? 'var(--text-secondary)'
                              : 'var(--border)',
                          backgroundColor: isCurrent ? 'var(--accent-soft)' : 'transparent',
                          color: isCurrent ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>

                {/* Live Region Step Heading & Explanation */}
                <div aria-live="polite" className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
                    <span>
                      STEP {safeStepIdx + 1} / {plan.steps.length}
                    </span>
                    <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {currentStep.isWindowSortNote
                        ? 'Window sort (not final ORDER BY)'
                        : 'Logical step'}
                    </span>
                  </div>
                  <h3 className="text-[19px] font-semibold tracking-[-0.02em] sm:text-[22px]">
                    {currentStep.heading}
                  </h3>
                  <p className="max-w-[68ch] text-[13px] leading-[1.55] sm:text-[14px]" style={{ color: 'var(--text-secondary)' }}>
                    {currentStep.why}
                  </p>
                </div>

                {/* Active Clause Snippet (always visible in compact & mobile; toggleable full SQL on mobile) */}
                {(!expanded || isMobileView) && (
                  <div className="mt-2.5 space-y-1.5">
                    <div
                      className="flex items-center justify-between gap-2 rounded-[5px] border px-2.5 py-1.5 font-mono text-[12px]"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent)',
                      }}
                    >
                      <span className="truncate">
                        L{currentStep.activeLine}: {activeClauseText || '—'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowMobileSql((v) => !v)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-sans text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-header)',
                          borderColor: 'var(--border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Code2 className="h-3 w-3" aria-hidden="true" />
                        <span>{showMobileSql ? 'Hide SQL' : 'SQL'}</span>
                      </button>
                    </div>
                    {showMobileSql && (
                      <div
                        tabIndex={0}
                        aria-label="Expanded SQL query"
                        className="max-h-[160px] overflow-auto rounded-[5px] border py-2 font-mono text-[11px] leading-[1.6] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-sidebar)',
                          borderColor: 'var(--border)',
                        }}
                      >
                        {activeSqlLines.map((ln, idx) => {
                          const isActive = currentStep.activeLine === idx + 1;
                          return (
                            <div
                              key={idx}
                              className="flex px-2 whitespace-pre-wrap break-words"
                              style={{
                                backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                                borderLeft: `2px solid ${isActive ? 'var(--accent)' : 'transparent'}`,
                              }}
                            >
                              <span className="w-6 shrink-0 select-none pr-2 text-right" style={{ color: 'var(--text-muted)' }}>
                                {idx + 1}
                              </span>
                              <span>
                                <HighlightedSqlTokens code={ln || ' '} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Animated Logical Table Board (100% pure React text — zero innerHTML!) */}
                <div
                  ref={boardRef}
                  tabIndex={0}
                  role="table"
                  aria-label={`Step ${safeStepIdx + 1}: ${currentStep.heading}`}
                  className="mt-3.5 overflow-x-auto rounded-[6px] border focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div
                    role="row"
                    className="grid font-mono text-[11px] font-medium"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(1, currentStep.columns.length)}, minmax(76px, 1fr))`,
                      backgroundColor: 'var(--bg-header)',
                      borderBottom: '1px solid var(--border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {currentStep.columns.map((col, ci) => (
                      <span
                        key={`${col}-${ci}`}
                        role="columnheader"
                        className="px-3 py-2 truncate"
                      >
                        {col}
                      </span>
                    ))}
                  </div>

                  {currentStep.rows.length === 0 ? (
                    <div className="px-4 py-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                      0 rows at this step.
                    </div>
                  ) : (
                    currentStep.rows.map((row) => (
                      <div
                        key={row.key}
                        data-vis-row-key={row.key}
                        role="row"
                        className="grid font-mono text-[12px] sm:text-[13px]"
                        style={{
                          gridTemplateColumns: `repeat(${Math.max(1, currentStep.columns.length)}, minmax(76px, 1fr))`,
                          backgroundColor: 'var(--bg-app)',
                          borderBottom: '1px solid var(--border-subtle)',
                          borderLeft: `3px solid ${TONE_COLOR[row.tone]}`,
                        }}
                      >
                        {row.values.map((cell, ci) => {
                          const fmt = formatCellText(cell);
                          const isHot = ci === currentStep.hotCol;
                          return (
                            <span
                              key={ci}
                              role="cell"
                              title={fmt.title}
                              className={`px-3 py-2 truncate ${fmt.isNull || fmt.isPending ? 'italic' : ''}`}
                              style={{
                                backgroundColor: isHot ? TONE_BG[row.tone] : 'transparent',
                                color: fmt.isNull || fmt.isPending
                                  ? 'var(--text-muted)'
                                  : isHot && row.tone !== 'none'
                                    ? TONE_COLOR[row.tone]
                                    : 'var(--text-primary)',
                                fontWeight: isHot && !fmt.isNull && !fmt.isPending ? 600 : 400,
                              }}
                            >
                              {fmt.text}
                            </span>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                {/* Step Summary Note + Display Bound Disclosure */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[12px]">
                  <span style={{ color: 'var(--accent)' }}>{currentStep.note}</span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {currentStep.truncated
                      ? `Showing first ${currentStep.rows.length} of ${currentStep.totalRowCount} rows`
                      : `${currentStep.totalRowCount} row${currentStep.totalRowCount === 1 ? '' : 's'} · ${plan.computeMs} ms`}
                  </span>
                </div>
              </div>

              {/* Sticky Playback Transport Controls */}
              <div
                className="flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4"
                style={{
                  backgroundColor: 'var(--bg-header)',
                  borderColor: 'var(--border)',
                }}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStep(0)}
                    disabled={safeStepIdx === 0}
                    aria-label="Restart walkthrough"
                    className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStep(safeStepIdx - 1)}
                    disabled={safeStepIdx === 0}
                    aria-label="Previous step"
                    className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="inline-flex h-[32px] min-w-[82px] items-center justify-center gap-1.5 rounded-[5px] px-3 text-[12px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--on-accent)',
                    }}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span>{safeStepIdx >= totalSteps - 1 ? 'Replay' : 'Play'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStep(safeStepIdx + 1)}
                    disabled={safeStepIdx >= totalSteps - 1}
                    aria-label="Next step"
                    className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, totalSteps - 1)}
                  value={safeStepIdx}
                  onChange={(e) => handleStep(Number(e.target.value))}
                  aria-label="Seek execution step"
                  className="min-w-[80px] flex-1 cursor-pointer accent-[var(--accent)]"
                />

                <select
                  aria-label="Playback speed"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="h-[32px] rounded-[5px] border px-2 font-mono text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1×</option>
                  <option value={1.5}>1.5×</option>
                  <option value={2}>2×</option>
                </select>
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
