'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Lightbulb,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import {
  DATABASES,
  PATTERN_QUESTIONS,
  SQL_PRACTICE_QUESTIONS,
  type DatabaseDefinition,
  type SqlQuestion,
} from '@/data/sqlPracticeData';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import { computeSqlDiff, summarizeSqlChanges } from '@/lib/interview/diff';
import { diagnoseSqlAttempt } from '@/lib/sqlCoach/diagnostics';
import { SqlCodeView } from '@/components/focus/SqlCodeView';
import InterviewSchemaPane from './InterviewSchemaPane';
import type { InterviewSession, OutputSnapshot, ReplayEvent } from '@/lib/interview/types';

interface InterviewReplayProps {
  session: InterviewSession;
  initialQuestionId?: string;
  sqlModule: {
    Database: new () => SqliteLikeDb & { run: (sql: string) => void; close?: () => void };
  } | null;
  onBackToReport: () => void;
  onOpenVisualize?: (sql: string, questionId: string) => void;
  onPracticeQuestion: (questionId: string) => void;
}

const SPEEDS = [0.5, 1, 1.5, 2] as const;

function fmtOffset(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function eventLabel(ev: ReplayEvent): string {
  switch (ev.type) {
    case 'question_opened':
      return 'Opened question';
    case 'question_revisited':
      return 'Revisited question';
    case 'query_executed':
      return 'Ran SQL query';
    case 'query_error':
      return 'SQL execution error';
    case 'answer_submitted':
      return 'Saved answer';
    case 'question_flagged':
      return ev.flagged ? 'Flagged for review' : 'Removed flag';
    case 'interview_completed':
      return 'Session finished';
    default:
      return 'Event';
  }
}

function SnapshotTable({ snapshot, label }: { snapshot: OutputSnapshot; label: string }) {
  if (snapshot.error) {
    return (
      <div className="rounded-[5px] border p-3 font-mono text-[12px]" style={{ backgroundColor: 'var(--error-soft)', borderColor: 'var(--error-border)', color: 'var(--error)' }}>
        {snapshot.error}
      </div>
    );
  }
  if (!snapshot.columns.length) {
    return (
      <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
        No columns recorded for {label.toLowerCase()}.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-[5px] border" style={{ borderColor: 'var(--border)' }} role="region" tabIndex={0} aria-label={label}>
      <table className="w-full border-collapse text-left font-mono text-[12px]">
        <thead style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
          <tr>
            <th className="w-8 border-b border-r px-2 py-1 text-center font-normal" style={{ borderColor: 'var(--border)' }}>#</th>
            {snapshot.columns.map((c, i) => (
              <th key={`${c}-${i}`} className="whitespace-nowrap border-b border-r px-2.5 py-1.5 font-medium last:border-r-0" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {snapshot.rows.length === 0 ? (
            <tr>
              <td colSpan={snapshot.columns.length + 1} className="px-3 py-3 text-center font-sans text-[12px]" style={{ color: 'var(--text-muted)' }}>
                0 rows returned
              </td>
            </tr>
          ) : (
            snapshot.rows.map((r, ri) => (
              <tr key={ri} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td className="border-r px-2 py-1 text-center tabular-nums" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>{ri + 1}</td>
                {r.map((val, ci) => (
                  <td key={ci} className="max-w-[240px] truncate border-r px-2.5 py-1 last:border-r-0" style={{ borderColor: 'var(--border-subtle)', color: val === null ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                    {val === null ? 'NULL' : String(val)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {snapshot.truncated && (
        <p className="border-t px-2.5 py-1 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
          Showing first {snapshot.rows.length} of {snapshot.totalRows} recorded rows.
        </p>
      )}
    </div>
  );
}

export default function InterviewReplay({
  session,
  initialQuestionId,
  sqlModule,
  onBackToReport,
  onOpenVisualize,
  onPracticeQuestion,
}: InterviewReplayProps) {
  const allQuestionsMap = useMemo(() => {
    const m = new Map<string, SqlQuestion>();
    for (const q of [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS]) m.set(q.id, q);
    return m;
  }, []);

  // Safely validate stored events (guards against corrupt/partial replay payloads)
  const safeEvents = useMemo<ReplayEvent[]>(() => {
    if (!Array.isArray(session.events)) return [];
    return session.events.filter(
      (ev) => ev && typeof ev.id === 'string' && typeof ev.type === 'string'
    );
  }, [session.events]);

  const initialIdx = useMemo(() => {
    if (!initialQuestionId || safeEvents.length === 0) return 0;
    const found = safeEvents.findIndex(
      (e) => e.questionId === initialQuestionId && (e.type === 'query_executed' || e.type === 'query_error' || e.type === 'answer_submitted')
    );
    if (found >= 0) return found;
    const anyFound = safeEvents.findIndex((e) => e.questionId === initialQuestionId);
    return anyFound >= 0 ? anyFound : 0;
  }, [initialQuestionId, safeEvents]);

  // Playback ALWAYS starts PAUSED!
  const [eventIdx, setEventIdx] = useState(initialIdx);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [skipIdle, setSkipIdle] = useState(true);
  const [mobileTab, setMobileTab] = useState<'question' | 'attempt' | 'feedback'>('attempt');
  const [rerunResult, setRerunResult] = useState<{ eventId: string; snapshot: OutputSnapshot } | null>(null);
  const [rerunError, setRerunError] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(true);

  const timerRef = useRef<number | null>(null);
  const currentEvent = safeEvents[eventIdx] ?? null;

  const activeQuestionId =
    currentEvent?.questionId ?? initialQuestionId ?? session.questionIds[0];
  const currentQuestion = activeQuestionId ? allQuestionsMap.get(activeQuestionId) : undefined;
  const activeDb: DatabaseDefinition | undefined = useMemo(() => {
    if (!currentQuestion) return undefined;
    return DATABASES.find((d) => d.id === currentQuestion.database) ?? DATABASES[0];
  }, [currentQuestion]);

  const qResult = useMemo(
    () => session.results?.find((r) => r.questionId === activeQuestionId),
    [session.results, activeQuestionId]
  );

  // Stop playback safely on unmount or reaching end
  const stopPlayback = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    if (!isPlaying || safeEvents.length <= 1) return undefined;
    if (eventIdx >= safeEvents.length - 1) {
      queueMicrotask(() => stopPlayback());
      return undefined;
    }

    const nextEv = safeEvents[eventIdx + 1];
    const gap = Math.max(0, (nextEv?.offsetSeconds ?? 0) - (currentEvent?.offsetSeconds ?? 0));
    const baseDelay = skipIdle ? Math.min(2200, Math.max(850, gap * 120)) : Math.min(5000, Math.max(1000, gap * 300));
    const delay = Math.round(baseDelay / speed);

    timerRef.current = window.setTimeout(() => {
      setEventIdx((prev) => Math.min(safeEvents.length - 1, prev + 1));
    }, delay);

    const onVis = () => {
      if (document.hidden) stopPlayback();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isPlaying, eventIdx, safeEvents, currentEvent?.offsetSeconds, skipIdle, speed, stopPlayback]);

  // Previous SQL attempt for this SAME question to show line-level LCS diff
  const attemptEventsForQ = useMemo(() => {
    if (!activeQuestionId) return [];
    return safeEvents.filter(
      (e) =>
        e.questionId === activeQuestionId &&
        typeof e.sqlSnapshot === 'string' &&
        e.sqlSnapshot.trim().length > 0
    );
  }, [safeEvents, activeQuestionId]);

  const activeSql = currentEvent?.sqlSnapshot ?? qResult?.submittedSql ?? '';
  const prevSql = useMemo(() => {
    if (!currentEvent?.sqlSnapshot) return null;
    const pos = attemptEventsForQ.findIndex((e) => e.id === currentEvent.id);
    if (pos <= 0) return null;
    return attemptEventsForQ[pos - 1]?.sqlSnapshot ?? null;
  }, [attemptEventsForQ, currentEvent]);

  const diffLines = useMemo(() => {
    if (prevSql === null || !activeSql) return null;
    return computeSqlDiff(prevSql, activeSql);
  }, [prevSql, activeSql]);

  const changeSummary = useMemo(() => {
    if (prevSql === null || !activeSql) return [];
    return summarizeSqlChanges(prevSql, activeSql);
  }, [prevSql, activeSql]);

  // Phase 3 SQL Coach mistake explanation for the displayed snapshot
  const coachDiagnoses = useMemo(() => {
    if (!currentQuestion || !activeDb || !activeSql.trim()) return [];
    if (qResult?.status === 'correct' && !currentEvent?.outputSnapshot?.error) return [];
    return diagnoseSqlAttempt({
      userSql: activeSql,
      question: currentQuestion,
      activeDb,
      sqliteError: currentEvent?.outputSnapshot?.error ?? (qResult?.status === 'execution_error' ? qResult.mismatchMessage : undefined),
    });
  }, [currentQuestion, activeDb, activeSql, currentEvent, qResult]);

  // Explicit isolated "Run again" — NEVER auto-executes stored SQL on load!
  const handleRunAgain = useCallback(() => {
    setRerunError(null);
    if (!sqlModule || !activeDb || !activeSql.trim() || !currentEvent) {
      setRerunError('SQLite engine or SQL snapshot is unavailable.');
      return;
    }
    let db: (SqliteLikeDb & { run: (sql: string) => void; close?: () => void }) | null = null;
    try {
      db = new sqlModule.Database();
      db.run(activeDb.initSql);
      const t0 = performance.now();
      const res = db.exec(activeSql);
      const ms = Math.round(performance.now() - t0);
      setRerunResult({
        eventId: currentEvent.id,
        snapshot: {
          columns: res?.[0]?.columns ?? [],
          rows: (res?.[0]?.values ?? []).slice(0, 40),
          totalRows: (res?.[0]?.values ?? []).length,
          truncated: (res?.[0]?.values ?? []).length > 40,
          executionMs: ms,
        },
      });
    } catch (err) {
      setRerunResult({
        eventId: currentEvent.id,
        snapshot: {
          columns: [],
          rows: [],
          totalRows: 0,
          truncated: false,
          error: err instanceof Error ? err.message : 'Execution failed.',
        },
      });
    } finally {
      try {
        db?.close?.();
      } catch {
        // noop
      }
    }
  }, [sqlModule, activeDb, activeSql, currentEvent]);

  const jumpNextAttempt = () => {
    stopPlayback();
    const next = safeEvents.findIndex(
      (e, i) =>
        i > eventIdx &&
        (e.type === 'query_executed' || e.type === 'query_error' || e.type === 'answer_submitted')
    );
    if (next >= 0) setEventIdx(next);
  };

  if (safeEvents.length === 0) {
    return (
      <div className="mx-auto flex max-w-[640px] flex-1 flex-col items-center justify-center p-8 text-center">
        <AlertCircle className="h-6 w-6 opacity-60" style={{ color: 'var(--warn)' }} aria-hidden="true" />
        <h2 className="mt-3 text-[18px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          No replay timeline available
        </h2>
        <p className="mt-1.5 text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
          This session has no recorded replay events (it may have been empty or partially corrupted).
        </p>
        <button
          type="button"
          onClick={onBackToReport}
          className="mt-5 inline-flex h-[36px] items-center gap-1.5 rounded-[5px] border px-3.5 text-[13px] font-medium cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to report</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Bar */}
      <div
        className="flex min-h-[46px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 sm:px-4"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToReport}
            className="ide-icon-btn inline-flex h-[30px] items-center gap-1 rounded-[4px] px-2 text-[12.5px] font-medium cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to report</span>
          </button>
          <span className="hidden h-4 w-px sm:inline-block" style={{ backgroundColor: 'var(--border)' }} />
          <span className="truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
            Replay · {session.modeName}
          </span>
        </div>

        <span className="font-mono text-[11.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
          Event {eventIdx + 1} / {safeEvents.length} · {fmtOffset(currentEvent?.offsetSeconds ?? 0)}
        </span>
      </div>

      {/* Mobile Single Clean Tab Row (Question | Attempt | Feedback) */}
      <nav
        aria-label="Replay tabs"
        className="grid h-[40px] shrink-0 grid-cols-3 border-b md:hidden"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        {(['question', 'attempt', 'feedback'] as const).map((t) => {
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

      {/* Main Split Content (Desktop 30% Left / 70% Right) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT 30%: Question + Timeline + Schema */}
        <aside
          className={`${mobileTab === 'question' ? 'flex' : 'hidden'} md:flex h-full min-h-0 w-full md:w-[30%] shrink-0 flex-col overflow-y-auto px-4 py-4 md:border-r`}
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          {currentQuestion && (
            <>
              <p className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                {currentQuestion.difficulty} · {qResult ? qResult.status.replace('_', ' ') : 'Recorded'}
              </p>
              <h2 className="mt-1 text-[18px] font-semibold leading-[1.3]" style={{ color: 'var(--text-primary)' }}>
                {currentQuestion.title}
              </h2>
              <p className="mt-1.5 text-[13px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                {currentQuestion.description}
              </p>
            </>
          )}

          {/* Event Timeline */}
          <div className="mt-5">
            <h3 className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Attempt timeline
            </h3>
            <div className="mt-2 space-y-1 max-h-[220px] overflow-y-auto pr-1">
              {safeEvents.map((ev, idx) => {
                const active = idx === eventIdx;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      stopPlayback();
                      setEventIdx(idx);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-[4px] border px-2.5 py-1.5 text-left text-[12px] cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="truncate">{eventLabel(ev)}</span>
                    <span
                      className="shrink-0 font-mono text-[11px] tabular-nums"
                      style={{ color: active ? 'var(--text-secondary)' : 'var(--text-muted)' }}
                    >
                      {fmtOffset(ev.offsetSeconds)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {currentQuestion && activeDb && (
            <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
              <InterviewSchemaPane question={currentQuestion} activeDb={activeDb} />
            </div>
          )}
        </aside>

        {/* RIGHT 70%: SQL Snapshot, Diff, Recorded Output, Expected Output, Coach Explanation */}
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-5" style={{ backgroundColor: 'var(--bg-app)' }}>
          {/* ATTEMPT SECTION */}
          <section className={`${mobileTab === 'feedback' || mobileTab === 'question' ? 'hidden md:block' : 'block'} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {currentEvent ? eventLabel(currentEvent) : 'SQL Snapshot'}
                </h3>
                {currentEvent?.note && (
                  <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {currentEvent.note}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeSql.trim() && (
                  <button
                    type="button"
                    onClick={handleRunAgain}
                    disabled={!sqlModule}
                    className="ide-icon-btn inline-flex h-[30px] items-center gap-1 rounded-[4px] border px-2.5 text-[12px] font-medium disabled:opacity-45 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>Run again</span>
                  </button>
                )}
                {activeSql.trim() && onOpenVisualize && currentQuestion && (
                  <button
                    type="button"
                    onClick={() => onOpenVisualize(activeSql, currentQuestion.id)}
                    className="ide-icon-btn inline-flex h-[30px] items-center gap-1 rounded-[4px] border px-2.5 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Visualize</span>
                  </button>
                )}
                {currentQuestion && (
                  <button
                    type="button"
                    onClick={() => onPracticeQuestion(currentQuestion.id)}
                    className="ide-icon-btn inline-flex h-[30px] items-center rounded-[4px] border px-2.5 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                  >
                    Open in practice
                  </button>
                )}
              </div>
            </div>

            {activeSql.trim() ? (
              <SqlCodeView code={activeSql} />
            ) : (
              <div className="rounded-[6px] border p-4 text-[13px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                No SQL recorded at this event.
              </div>
            )}

            {/* SQL Diff against previous attempt */}
            {diffLines && (
              <div className="rounded-[6px] border p-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Changes from previous attempt
                    </span>
                    {changeSummary.map((tag) => (
                      <span key={tag} className="rounded-[4px] border px-1.5 py-0.5 text-[11px]" style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDiff((d) => !d)}
                    className="text-[11.5px] hover:underline cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {showDiff ? 'Hide diff' : 'Show diff'}
                  </button>
                </div>

                {showDiff && (
                  <pre className="mt-2.5 overflow-x-auto rounded-[5px] border p-2.5 font-mono text-[12px] leading-[1.55]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border-subtle)' }}>
                    {diffLines.map((ln, idx) => (
                      <div
                        key={idx}
                        style={{
                          backgroundColor:
                            ln.type === 'added'
                              ? 'var(--accent-soft)'
                              : ln.type === 'removed'
                                ? 'var(--error-soft)'
                                : 'transparent',
                          color:
                            ln.type === 'added'
                              ? 'var(--accent)'
                              : ln.type === 'removed'
                                ? 'var(--error)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        <span className="mr-2 inline-block w-3 select-none" aria-label={ln.type === 'added' ? 'Added' : ln.type === 'removed' ? 'Removed' : 'Unchanged'}>
                          {ln.type === 'added' ? '+' : ln.type === 'removed' ? '−' : ' '}
                        </span>
                        {ln.text}
                      </div>
                    ))}
                  </pre>
                )}
              </div>
            )}

            {/* Recorded output snapshot (or isolated re-run output) */}
            {rerunError && (
              <p className="text-[12.5px]" style={{ color: 'var(--error)' }}>{rerunError}</p>
            )}
            {rerunResult && rerunResult.eventId === currentEvent?.id ? (
              <div>
                <p className="mb-1.5 text-[12px] font-medium" style={{ color: 'var(--accent)' }}>
                  Fresh isolated re-run output ({rerunResult.snapshot.executionMs ?? 0} ms)
                </p>
                <SnapshotTable snapshot={rerunResult.snapshot} label="Fresh re-run output" />
              </div>
            ) : currentEvent?.outputSnapshot ? (
              <div>
                <p className="mb-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Recorded output snapshot
                </p>
                <SnapshotTable snapshot={currentEvent.outputSnapshot} label="Recorded output snapshot" />
              </div>
            ) : qResult?.outputSnapshot ? (
              <div>
                <p className="mb-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Final submitted output
                </p>
                <SnapshotTable snapshot={qResult.outputSnapshot} label="Final submitted output" />
              </div>
            ) : null}
          </section>

          {/* FEEDBACK SECTION */}
          <section className={`${mobileTab === 'attempt' || mobileTab === 'question' ? 'hidden md:block' : 'block'} space-y-4 border-t pt-4 md:border-t`} style={{ borderColor: 'var(--border)' }}>
            {qResult?.expectedSnapshot && (
              <div>
                <h3 className="mb-1.5 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Expected output
                </h3>
                <SnapshotTable snapshot={qResult.expectedSnapshot} label="Expected output" />
              </div>
            )}

            {coachDiagnoses.length > 0 && (
              <div className="rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--warn-border)' }}>
                <div className="flex items-center gap-2 text-[13px] font-semibold" style={{ color: 'var(--warn)' }}>
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  <span>Deterministic SQL Coach notes</span>
                </div>
                <div className="mt-2.5 space-y-2.5 text-[13px]">
                  {coachDiagnoses.slice(0, 2).map((d) => (
                    <div key={d.id}>
                      <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {d.title}
                        <span className="ml-2 font-mono text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>
                          {d.confidence}
                        </span>
                      </p>
                      <p className="mt-0.5 leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                        {d.explanation}
                      </p>
                      <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--accent)' }}>
                        Try next: {d.tryThis}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {qResult?.status === 'correct' && (
              <div className="rounded-[6px] border p-3.5 text-[13px]" style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }}>
                This question passed all output checks during grading.
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Playback Scrubber Bar */}
      <div
        className="flex min-h-[54px] shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-2 sm:px-4"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Restart replay"
            onClick={() => {
              stopPlayback();
              setEventIdx(0);
            }}
            className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[4px] border cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Previous event"
            disabled={eventIdx === 0}
            onClick={() => {
              stopPlayback();
              setEventIdx((i) => Math.max(0, i - 1));
            }}
            className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[4px] border disabled:opacity-35 cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
            onClick={() => {
              if (isPlaying) stopPlayback();
              else {
                if (eventIdx >= safeEvents.length - 1) setEventIdx(0);
                setIsPlaying(true);
              }
            }}
            className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] px-3 text-[12.5px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            aria-label="Next event"
            disabled={eventIdx >= safeEvents.length - 1}
            onClick={() => {
              stopPlayback();
              setEventIdx((i) => Math.min(safeEvents.length - 1, i + 1));
            }}
            className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[4px] border disabled:opacity-35 cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Jump to next SQL attempt"
            title="Jump to next attempt"
            onClick={jumpNextAttempt}
            className="ide-icon-btn hidden sm:grid h-[32px] w-[32px] place-items-center rounded-[4px] border cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrubber */}
        <input
          type="range"
          min={0}
          max={Math.max(0, safeEvents.length - 1)}
          value={eventIdx}
          aria-label="Replay timeline scrubber"
          onChange={(e) => {
            stopPlayback();
            setEventIdx(Number(e.target.value));
          }}
          className="h-1.5 min-w-[100px] flex-1 max-w-[360px] accent-[var(--accent)] cursor-pointer"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={skipIdle}
            onClick={() => setSkipIdle((s) => !s)}
            className="inline-flex h-[30px] items-center gap-1 rounded-[4px] border px-2 text-[11.5px] cursor-pointer"
            style={{
              borderColor: skipIdle ? 'var(--accent-border)' : 'var(--border)',
              backgroundColor: skipIdle ? 'var(--accent-soft)' : 'transparent',
              color: skipIdle ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <FastForward className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Skip idle</span>
          </button>

          <div className="flex items-center rounded-[4px] border p-0.5" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={speed === sp}
                onClick={() => setSpeed(sp)}
                className="rounded-[3px] px-1.5 py-0.5 font-mono text-[11px] cursor-pointer"
                style={{
                  backgroundColor: speed === sp ? 'var(--bg-elevated)' : 'transparent',
                  color: speed === sp ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
