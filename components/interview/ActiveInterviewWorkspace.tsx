'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  Play,
  Send,
  X,
} from 'lucide-react';
import {
  DATABASES,
  PATTERN_QUESTIONS,
  SQL_PRACTICE_QUESTIONS,
  type DatabaseDefinition,
  type SqlQuestion,
} from '@/data/sqlPracticeData';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import { evaluateInterviewQuestion, makeOutputSnapshot, summarizeInterviewResults } from '@/lib/interview/scoring';
import type {
  InterviewQuestionResult,
  InterviewSession,
  ReplayEvent,
} from '@/lib/interview/types';
import InterviewSchemaPane from './InterviewSchemaPane';
import FocusSqlEditor from '@/components/focus/FocusSqlEditor';
import type { QueryResult } from '@/components/focus/FocusResultsPanel';

interface ActiveInterviewWorkspaceProps {
  session: InterviewSession;
  sqlModule: {
    Database: new () => SqliteLikeDb & { run: (sql: string) => void; close?: () => void };
  } | null;
  fontSize: number;
  wordWrap: boolean;
  onToggleWordWrap: () => void;
  onSessionUpdate: (next: InterviewSession) => void;
  onFinalize: (completed: InterviewSession) => void;
  onAbandon: (abandoned: InterviewSession) => void;
  onExitToSetup: () => void;
}

function formatTimer(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function ActiveInterviewWorkspace({
  session,
  sqlModule,
  fontSize,
  wordWrap,
  onToggleWordWrap,
  onSessionUpdate,
  onFinalize,
  onAbandon,
}: ActiveInterviewWorkspaceProps) {
  const allQuestionsMap = useMemo(() => {
    const m = new Map<string, SqlQuestion>();
    for (const q of [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS]) m.set(q.id, q);
    return m;
  }, []);

  const sessionQuestions = useMemo(
    () =>
      session.questionIds
        .map((id) => allQuestionsMap.get(id))
        .filter((q): q is SqlQuestion => Boolean(q)),
    [session.questionIds, allQuestionsMap]
  );

  const [qIdx, setQIdx] = useState(
    Math.min(Math.max(0, session.activeQuestionIndex), Math.max(0, sessionQuestions.length - 1))
  );
  const [drafts, setDrafts] = useState<Record<string, string>>(session.drafts);
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set(session.flaggedIds));
  const [events, setEvents] = useState<ReplayEvent[]>(session.events);
  const [timePerQ, setTimePerQ] = useState<Record<string, number>>(session.timePerQuestion);
  const [mobileTab, setMobileTab] = useState<'problem' | 'editor' | 'output'>('problem');
  const [navOpen, setNavOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [multiTabNotice, setMultiTabNotice] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [remainingSecs, setRemainingSecs] = useState(() =>
    Math.max(0, Math.floor((session.deadlineAt - Date.now()) / 1000))
  );
  const [announcement, setAnnouncement] = useState('');
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  const finalizedRef = useRef(false);
  const announcedRef = useRef<Set<number>>(new Set());
  const draftsRef = useRef(drafts);
  const flaggedRef = useRef(flagged);
  const eventsRef = useRef(events);
  const timePerQRef = useRef(timePerQ);
  const qIdxRef = useRef(qIdx);
  const lastTickRef = useRef<number>(0);
  const dbCacheRef = useRef<Record<string, SqliteLikeDb & { run: (sql: string) => void; close?: () => void }>>({});

  useEffect(() => {
    draftsRef.current = drafts;
    flaggedRef.current = flagged;
    eventsRef.current = events;
    timePerQRef.current = timePerQ;
    qIdxRef.current = qIdx;
  }, [drafts, flagged, events, timePerQ, qIdx]);

  const currentQuestion = sessionQuestions[qIdx];
  const activeDb: DatabaseDefinition = useMemo(() => {
    const dbId = currentQuestion?.database ?? 'enterprise';
    return DATABASES.find((d) => d.id === dbId) ?? DATABASES[0];
  }, [currentQuestion?.database]);

  // Isolated read-only SQLite instances per database (never touches practice DB!)
  const getDb = useCallback(
    (dbId: 'hospital' | 'enterprise') => {
      if (!sqlModule) return null;
      if (dbCacheRef.current[dbId]) return dbCacheRef.current[dbId];
      const def = DATABASES.find((d) => d.id === dbId);
      if (!def) return null;
      try {
        const db = new sqlModule.Database();
        db.run(def.initSql);
        dbCacheRef.current[dbId] = db;
        return db;
      } catch {
        return null;
      }
    },
    [sqlModule]
  );

  useEffect(() => {
    return () => {
      for (const db of Object.values(dbCacheRef.current)) {
        try {
          db.close?.();
        } catch {
          // noop
        }
      }
      dbCacheRef.current = {};
    };
  }, []);

  const makeEvent = useCallback(
    (type: ReplayEvent['type'], partial: Omit<ReplayEvent, 'id' | 'type' | 'offsetSeconds' | 'timestamp'>): ReplayEvent => {
      const startMs = Date.parse(session.startedAt) || Date.now();
      const offsetSeconds = Math.max(0, Math.round((Date.now() - startMs) / 1000));
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        offsetSeconds,
        timestamp: new Date().toISOString(),
        ...partial,
      };
    },
    [session.startedAt]
  );

  const persistSnapshot = useCallback(
    (overrides?: Partial<InterviewSession>) => {
      if (finalizedRef.current) return;
      const startMs = Date.parse(session.startedAt) || Date.now();
      onSessionUpdate({
        ...session,
        activeQuestionIndex: qIdxRef.current,
        drafts: draftsRef.current,
        flaggedIds: Array.from(flaggedRef.current),
        events: eventsRef.current,
        timePerQuestion: timePerQRef.current,
        elapsedSeconds: Math.max(0, Math.round((Date.now() - startMs) / 1000)),
        ...overrides,
      });
    },
    [session, onSessionUpdate]
  );

  // Finalize session EXACTLY ONCE (safe against timer races + double clicks)
  const finalizeOnce = useCallback(
    (reason: 'completed' | 'expired') => {
      if (finalizedRef.current) return;
      finalizedRef.current = true;
      setConfirmFinish(false);

      const startMs = Date.parse(session.startedAt) || Date.now();
      const elapsedSeconds = Math.max(
        1,
        Math.min(
          session.durationMinutes * 60 + 5,
          Math.round((Date.now() - startMs) / 1000)
        )
      );

      const results: InterviewQuestionResult[] = sessionQuestions.map((q) => {
        const submittedSql = draftsRef.current[q.id] ?? '';
        const attemptCount = eventsRef.current.filter(
          (e) =>
            e.questionId === q.id &&
            (e.type === 'query_executed' || e.type === 'query_error' || e.type === 'answer_submitted')
        ).length;
        const db = getDb(q.database);
        const dbDef = DATABASES.find((d) => d.id === q.database);
        return evaluateInterviewQuestion(q, db, submittedSql, {
          timeSpentSeconds: timePerQRef.current[q.id] ?? 0,
          flagged: flaggedRef.current.has(q.id),
          attemptCount,
          sqlModule,
          baseInitSql: dbDef?.initSql,
        });
      });

      const summary = summarizeInterviewResults(results, elapsedSeconds);
      const finalEvent = makeEvent('interview_completed', {
        note: reason === 'expired' ? 'Timer expired — session finalized automatically.' : 'Submitted manually by candidate.',
      });

      onFinalize({
        ...session,
        status: reason,
        completedAt: new Date().toISOString(),
        elapsedSeconds,
        activeQuestionIndex: qIdxRef.current,
        drafts: draftsRef.current,
        flaggedIds: Array.from(flaggedRef.current),
        timePerQuestion: timePerQRef.current,
        results,
        score: summary.score,
        percentage: summary.percentage,
        events: [...eventsRef.current, finalEvent],
      });
    },
    [session, sessionQuestions, getDb, makeEvent, onFinalize, sqlModule]
  );

  // Countdown driven by absolute UTC deadlineAt so background tabs & refreshes never drift!
  useEffect(() => {
    lastTickRef.current = Date.now();
    const tick = () => {
      if (finalizedRef.current) return;
      const now = Date.now();
      const dt = Math.min(5, Math.max(0, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      const curQ = sessionQuestions[qIdxRef.current];
      if (curQ && dt > 0 && !document.hidden) {
        setTimePerQ((prev) => ({
          ...prev,
          [curQ.id]: (prev[curQ.id] ?? 0) + dt,
        }));
      }

      const rem = Math.max(0, Math.floor((session.deadlineAt - now) / 1000));
      setRemainingSecs(rem);

      // Polite accessible announcements at meaningful thresholds (never spamming every second!)
      for (const threshold of [300, 60, 0]) {
        if (rem <= threshold && !announcedRef.current.has(threshold)) {
          announcedRef.current.add(threshold);
          if (threshold === 300) setAnnouncement('Five minutes remaining in this interview.');
          if (threshold === 60) setAnnouncement('One minute remaining in this interview.');
          if (threshold === 0) setAnnouncement('Time expired. Finalizing your interview now.');
        }
      }

      if (rem <= 0) {
        finalizeOnce('expired');
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session.deadlineAt, sessionQuestions, finalizeOnce]);

  // Multi-tab awareness (honest notice if same session is active in another tab)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel('sql-terminal-interview-sync');
    ch.postMessage({ type: 'ping', sessionId: session.id });
    ch.onmessage = (ev) => {
      if (ev.data?.sessionId === session.id && ev.data?.type === 'ping') {
        setMultiTabNotice(true);
        ch.postMessage({ type: 'pong', sessionId: session.id });
      } else if (ev.data?.sessionId === session.id && ev.data?.type === 'pong') {
        setMultiTabNotice(true);
      } else if (ev.data?.sessionId === session.id && ev.data?.type === 'finalized') {
        setMultiTabNotice(true);
      }
    };
    return () => ch.close();
  }, [session.id]);

  // Record opening question on switch
  const switchQuestion = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(sessionQuestions.length - 1, nextIdx));
      const target = sessionQuestions[clamped];
      if (!target) return;
      const alreadyVisited = eventsRef.current.some((e) => e.questionId === target.id);
      const ev = makeEvent(alreadyVisited ? 'question_revisited' : 'question_opened', {
        questionId: target.id,
      });
      setEvents((prev) => {
        const next = [...prev, ev];
        eventsRef.current = next;
        return next;
      });
      setQIdx(clamped);
      qIdxRef.current = clamped;
      setQueryResult(null);
      setSubmitNotice(null);
      persistSnapshot({ activeQuestionIndex: clamped });
    },
    [sessionQuestions, makeEvent, persistSnapshot]
  );

  // Autosave drafts cleanly on edit
  const handleSqlChange = useCallback(
    (code: string) => {
      if (!currentQuestion || finalizedRef.current) return;
      setDrafts((prev) => {
        const next = { ...prev, [currentQuestion.id]: code };
        draftsRef.current = next;
        return next;
      });
      setSubmitNotice(null);
      persistSnapshot();
    },
    [currentQuestion, persistSnapshot]
  );

  // Run SQL WITHOUT revealing expected output, coach feedback, or correctness!
  const handleRun = useCallback(() => {
    if (!currentQuestion || finalizedRef.current) return;
    const db = getDb(currentQuestion.database);
    if (!db) return;
    const sql = draftsRef.current[currentQuestion.id] ?? '';
    if (!sql.trim()) {
      setQueryResult({ columns: [], values: [], error: 'Write an SQL query before running.' });
      if (window.innerWidth < 768) setMobileTab('output');
      return;
    }

    setIsRunning(true);
    requestAnimationFrame(() => {
      const t0 = performance.now();
      try {
        const res = db.exec(sql);
        const ms = Math.round(performance.now() - t0);
        const cols = res?.[0]?.columns ?? [];
        const vals = res?.[0]?.values ?? [];
        setQueryResult({ columns: cols, values: vals, executionTimeMs: ms });
        const ev = makeEvent('query_executed', {
          questionId: currentQuestion.id,
          sqlSnapshot: sql,
          outputSnapshot: makeOutputSnapshot(cols, vals, ms),
        });
        setEvents((prev) => {
          const next = [...prev, ev];
          eventsRef.current = next;
          return next;
        });
        persistSnapshot();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'SQL execution failed.';
        setQueryResult({ columns: [], values: [], error: msg });
        const ev = makeEvent('query_error', {
          questionId: currentQuestion.id,
          sqlSnapshot: sql,
          outputSnapshot: makeOutputSnapshot([], [], undefined, msg),
        });
        setEvents((prev) => {
          const next = [...prev, ev];
          eventsRef.current = next;
          return next;
        });
        persistSnapshot();
      } finally {
        setIsRunning(false);
        if (window.innerWidth < 768) setMobileTab('output');
      }
    });
  }, [currentQuestion, getDb, makeEvent, persistSnapshot]);

  // Save/submit current question snapshot without disclosing correctness
  const handleSubmitAnswer = useCallback(() => {
    if (!currentQuestion || finalizedRef.current) return;
    const sql = draftsRef.current[currentQuestion.id] ?? '';
    const ev = makeEvent('answer_submitted', {
      questionId: currentQuestion.id,
      sqlSnapshot: sql,
      note: sql.trim() ? 'Answer saved for final grading.' : 'Submitted blank answer.',
    });
    setEvents((prev) => {
      const next = [...prev, ev];
      eventsRef.current = next;
      return next;
    });
    setSubmitNotice(
      sql.trim()
        ? 'Answer saved. You can still update it before finishing.'
        : 'Blank answer recorded.'
    );
    persistSnapshot();
  }, [currentQuestion, makeEvent, persistSnapshot]);

  const handleToggleFlag = useCallback(() => {
    if (!currentQuestion) return;
    setFlagged((prev) => {
      const next = new Set(prev);
      const willFlag = !next.has(currentQuestion.id);
      if (willFlag) next.add(currentQuestion.id);
      else next.delete(currentQuestion.id);
      flaggedRef.current = next;
      const ev = makeEvent('question_flagged', {
        questionId: currentQuestion.id,
        flagged: willFlag,
      });
      setEvents((ePrev) => {
        const eNext = [...ePrev, ev];
        eventsRef.current = eNext;
        return eNext;
      });
      persistSnapshot();
      return next;
    });
  }, [currentQuestion, makeEvent, persistSnapshot]);

  const handlePreviewTable = useCallback(
    (tableName: string) => {
      if (!currentQuestion) return;
      const db = getDb(currentQuestion.database);
      if (!db) return;
      try {
        const res = db.exec(`SELECT * FROM ${tableName} LIMIT 8;`);
        setQueryResult({
          columns: res?.[0]?.columns ?? [],
          values: res?.[0]?.values ?? [],
          executionTimeMs: 0,
        });
        if (window.innerWidth < 768) setMobileTab('output');
      } catch (err) {
        setQueryResult({
          columns: [],
          values: [],
          error: err instanceof Error ? err.message : 'Preview unavailable.',
        });
      }
    },
    [currentQuestion, getDb]
  );

  // Neutral / <5m amber / <1m restrained red timer color
  const timerColor =
    remainingSecs < 60
      ? 'var(--error)'
      : remainingSecs < 300
        ? 'var(--warn)'
        : 'var(--text-primary)';

  const answeredCount = sessionQuestions.filter((q) => (drafts[q.id] ?? '').trim().length > 0).length;
  const submittedIds = useMemo(() => {
    const s = new Set<string>();
    for (const ev of events) {
      if (ev.type === 'answer_submitted' && ev.questionId) s.add(ev.questionId);
    }
    return s;
  }, [events]);

  if (!currentQuestion) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-[14px]" style={{ color: 'var(--text-secondary)' }}>
        Interview questions could not be loaded.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Screen-reader polite timer announcements */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Assessment Top Bar */}
      <div
        className="flex min-h-[48px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 sm:px-4"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {session.modeName}
          </span>
          <span className="hidden h-4 w-px sm:inline-block" style={{ backgroundColor: 'var(--border)' }} />
          <span className="font-mono text-[12px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            Q {qIdx + 1} / {sessionQuestions.length}
          </span>
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className="ide-icon-btn inline-flex h-[30px] items-center gap-1 rounded-[4px] border px-2 text-[12px] cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Overview</span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 font-mono text-[13px] font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: remainingSecs < 60 ? 'var(--error-border)' : remainingSecs < 300 ? 'var(--warn-border)' : 'var(--border)',
              color: timerColor,
            }}
            aria-label={`Time remaining ${formatTimer(remainingSecs)}`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{formatTimer(remainingSecs)}</span>
          </div>

          <button
            type="button"
            onClick={() => setConfirmFinish(true)}
            className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] px-3 text-[12.5px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            <Send className="h-3 w-3" aria-hidden="true" />
            <span>Finish</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmAbandon(true)}
            className="ide-icon-btn hidden sm:inline-flex h-[30px] items-center rounded-[4px] px-2 text-[12px] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            Abandon
          </button>
        </div>
      </div>

      {multiTabNotice && (
        <div
          className="flex shrink-0 items-center gap-2 border-b px-4 py-1.5 text-[12px]"
          style={{ backgroundColor: 'var(--warn-soft)', borderColor: 'var(--warn-border)', color: 'var(--warn)' }}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>This interview is open in another tab. Keep only one tab active to avoid conflicting drafts.</span>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <nav
        aria-label="Interview workspace tabs"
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
              {active && (
                <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />
              )}
            </button>
          );
        })}
      </nav>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: Question + Schema (NO hints, NO solutions, NO coach!) */}
        <aside
          className={`${mobileTab === 'problem' ? 'flex' : 'hidden'} md:flex h-full min-h-0 w-full md:w-[33%] shrink-0 flex-col md:border-r`}
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {String(qIdx + 1).padStart(2, '0')} / {currentQuestion.difficulty}
              </p>
              <button
                type="button"
                aria-pressed={flagged.has(currentQuestion.id)}
                onClick={handleToggleFlag}
                className="inline-flex h-[28px] items-center gap-1 rounded-[4px] border px-2 text-[11.5px] cursor-pointer"
                style={{
                  borderColor: flagged.has(currentQuestion.id) ? 'var(--warn-border)' : 'var(--border)',
                  backgroundColor: flagged.has(currentQuestion.id) ? 'var(--warn-soft)' : 'transparent',
                  color: flagged.has(currentQuestion.id) ? 'var(--warn)' : 'var(--text-secondary)',
                }}
              >
                <Flag className="h-3 w-3" aria-hidden="true" />
                <span>{flagged.has(currentQuestion.id) ? 'Flagged' : 'Flag'}</span>
              </button>
            </div>

            <h2 className="mt-2 text-[20px] font-semibold leading-[1.28] tracking-[-0.02em] sm:text-[22px]" style={{ color: 'var(--text-primary)' }}>
              {currentQuestion.title}
            </h2>

            <p className="mt-2.5 text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
              {currentQuestion.description}
            </p>

            {currentQuestion.expectedColumns && currentQuestion.expectedColumns.length > 0 && (
              <div className="mt-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <span className="mr-1.5">Required columns:</span>
                <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                  {currentQuestion.expectedColumns.join(', ')}
                </span>
              </div>
            )}

            <hr className="my-4 border-0 border-t" style={{ borderColor: 'var(--border)' }} />

            <InterviewSchemaPane
              question={currentQuestion}
              activeDb={activeDb}
              onPreviewTable={handlePreviewTable}
            />
          </div>

          {/* Left Footer: Prev / Next + Submit Answer */}
          <div
            className="flex h-[48px] shrink-0 items-center justify-between gap-2 border-t px-3 sm:px-4"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={qIdx === 0}
                onClick={() => switchQuestion(qIdx - 1)}
                aria-label="Previous question"
                className="ide-icon-btn inline-flex h-[32px] items-center gap-1 rounded-[4px] border px-2 text-[12px] disabled:opacity-35 cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={qIdx >= sessionQuestions.length - 1}
                onClick={() => switchQuestion(qIdx + 1)}
                aria-label="Next question"
                className="ide-icon-btn inline-flex h-[32px] items-center gap-1 rounded-[4px] border px-2 text-[12px] disabled:opacity-35 cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSubmitAnswer}
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[12px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>Save answer</span>
            </button>
          </div>
        </aside>

        {/* RIGHT: Editor (top) + Raw Query Output ONLY (NO expected output / coach / check!) */}
        <div className={`${mobileTab === 'problem' ? 'hidden' : 'flex'} md:flex min-w-0 flex-1 flex-col min-h-0`}>
          {/* Editor pane */}
          <div className={`${mobileTab === 'output' ? 'hidden' : 'flex'} md:flex min-h-[180px] flex-1 flex-col overflow-hidden md:h-[58%] md:flex-none`}>
            <FocusSqlEditor
              sql={drafts[currentQuestion.id] ?? ''}
              activeDb={activeDb}
              fontSize={fontSize}
              wordWrap={wordWrap}
              isRunning={isRunning}
              isFocusMode={false}
              assessmentMode
              engineReady={Boolean(sqlModule)}
              onChange={handleSqlChange}
              onToggleWordWrap={onToggleWordWrap}
              onRun={handleRun}
              onCheck={handleSubmitAnswer}
              onReset={() => handleSqlChange('')}
              onToggleFocus={() => {}}
              onCursorChange={setCursorPos}
            />
          </div>

          {/* Output pane */}
          <div
            className={`${mobileTab === 'editor' ? 'hidden' : 'flex'} md:flex min-h-[140px] flex-1 flex-col overflow-hidden border-t`}
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
          >
            <div
              className="flex h-[38px] shrink-0 items-center justify-between border-b px-3 sm:px-4"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                Query output
              </span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {queryResult?.error
                  ? 'Execution error'
                  : queryResult
                    ? `${queryResult.values.length} row${queryResult.values.length === 1 ? '' : 's'} · ${queryResult.executionTimeMs ?? 0} ms`
                    : `Assessment mode · Ln ${cursorPos.line}, Col ${cursorPos.col}`}
              </span>
            </div>

            {submitNotice && (
              <div
                role="status"
                className="flex shrink-0 items-center gap-2 border-b px-4 py-2 text-[12px]"
                style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
              >
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{submitNotice}</span>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto" role="region" tabIndex={0} aria-label="Interview query output">
              {queryResult?.error ? (
                <div className="p-4 font-mono text-[12.5px]" style={{ color: 'var(--error)' }}>
                  {queryResult.error}
                </div>
              ) : queryResult && queryResult.columns.length > 0 ? (
                <table className="w-full border-collapse text-left font-mono text-[12.5px]">
                  <thead className="sticky top-0" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                    <tr>
                      <th className="w-10 border-b border-r px-2 py-1.5 text-center text-[11px] font-normal" style={{ borderColor: 'var(--border)' }}>#</th>
                      {queryResult.columns.map((c, i) => (
                        <th key={`${c}-${i}`} className="whitespace-nowrap border-b border-r px-3 py-1.5 font-medium last:border-r-0" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {queryResult.values.length === 0 ? (
                      <tr>
                        <td colSpan={queryResult.columns.length + 1} className="px-4 py-6 text-center font-sans text-[13px]" style={{ color: 'var(--text-muted)' }}>
                          Query executed with 0 rows returned.
                        </td>
                      </tr>
                    ) : (
                      queryResult.values.map((row, ri) => (
                        <tr key={ri} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td className="border-r px-2 py-1.5 text-center text-[11px] tabular-nums" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                            {ri + 1}
                          </td>
                          {row.map((val, ci) => (
                            <td key={ci} className="max-w-[260px] truncate border-r px-3 py-1.5 last:border-r-0" style={{ borderColor: 'var(--border-subtle)', color: val === null ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                              {val === null ? 'NULL' : String(val)}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  <Play className="h-4 w-4 opacity-50" aria-hidden="true" />
                  <p>Run your SQL to inspect live output. Expected results and feedback stay hidden until you finish.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Question Navigator Modal */}
      {navOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
          onClick={(e) => e.target === e.currentTarget && setNavOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Interview question navigator"
            className="w-full max-w-[520px] rounded-[6px] border p-5"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Question navigator ({answeredCount} / {sessionQuestions.length} drafted)
              </h3>
              <button type="button" aria-label="Close navigator" onClick={() => setNavOpen(false)} className="grid h-7 w-7 place-items-center rounded-[4px] cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2 max-h-[60vh] overflow-y-auto">
              {sessionQuestions.map((q, idx) => {
                const hasDraft = (drafts[q.id] ?? '').trim().length > 0;
                const isFlag = flagged.has(q.id);
                const isSub = submittedIds.has(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      switchQuestion(idx);
                      setNavOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-[5px] border px-3 py-2.5 text-left cursor-pointer"
                    style={{
                      backgroundColor: idx === qIdx ? 'var(--bg-elevated)' : 'var(--bg-app)',
                      borderColor: idx === qIdx ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {String(idx + 1).padStart(2, '0')} · {q.difficulty}
                      </span>
                      <p className="truncate text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                        {q.title}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                      {isFlag && <span style={{ color: 'var(--warn)' }}>Flagged</span>}
                      {isSub ? (
                        <span style={{ color: 'var(--accent)' }}>Saved</span>
                      ) : hasDraft ? (
                        <span style={{ color: 'var(--text-secondary)' }}>Draft</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Empty</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Finish Confirmation Modal */}
      {confirmFinish && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
          onClick={(e) => e.target === e.currentTarget && setConfirmFinish(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Finish interview"
            className="w-full max-w-[420px] rounded-[6px] border p-5"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
          >
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Finish and grade interview?
            </h3>
            <p className="mt-2 text-[13px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
              You have drafted answers for {answeredCount} of {sessionQuestions.length} questions.
              {flagged.size > 0 ? ` ${flagged.size} question${flagged.size === 1 ? ' is' : 's are'} flagged for review.` : ''}
              {' '}Finishing will lock this session and evaluate all saved queries once.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="h-[34px] rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                Continue interview
              </button>
              <button
                type="button"
                onClick={() => finalizeOnce('completed')}
                className="h-[34px] rounded-[5px] px-3.5 text-[13px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                Submit &amp; grade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Abandon Confirmation Modal */}
      {confirmAbandon && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
          onClick={(e) => e.target === e.currentTarget && setConfirmAbandon(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Abandon interview"
            className="w-full max-w-[400px] rounded-[6px] border p-5"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
          >
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Abandon this session?
            </h3>
            <p className="mt-2 text-[13px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
              This session will be recorded separately as abandoned in your history and will not count toward completed scores.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAbandon(false)}
                className="h-[34px] rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                Keep going
              </button>
              <button
                type="button"
                onClick={() => {
                  finalizedRef.current = true;
                  onAbandon({
                    ...session,
                    status: 'abandoned',
                    completedAt: new Date().toISOString(),
                    drafts: draftsRef.current,
                    flaggedIds: Array.from(flaggedRef.current),
                    events: eventsRef.current,
                    timePerQuestion: timePerQRef.current,
                  });
                }}
                className="h-[34px] rounded-[5px] border px-3.5 text-[13px] font-semibold cursor-pointer"
                style={{ borderColor: 'var(--error-border)', backgroundColor: 'var(--error-soft)', color: 'var(--error)' }}
              >
                Abandon session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
