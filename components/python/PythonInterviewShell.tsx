'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import questionsRaw from '@/data/python/questions.json';
import hiddenRaw from '@/data/python/hidden-tests.json';
import virtualFsRaw from '@/data/python/virtual-fs.json';
import verifiedManifestRaw from '@/lib/validation/verifiedManifest.json';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
import { diagnosePythonAttempt } from '@/lib/python/coach';
import {
  loadPythonInterviews,
  savePythonInterviews,
  type PythonInterviewEvent,
  type PythonInterviewModeId,
  type PythonInterviewResultItem,
  type PythonInterviewSession,
} from '@/lib/python/learningStore';
import type { PythonQuestion, PythonTestCase } from '@/lib/python/types';
import PythonCodeEditor from './PythonCodeEditor';

const PYTHON_QUESTIONS = questionsRaw as PythonQuestion[];
const VERIFIED_ENTRIES = (verifiedManifestRaw as { entries?: Record<string, { interviewEligible?: boolean }> }).entries ?? {};
const PYTHON_HIDDEN = hiddenRaw as Record<string, PythonTestCase[]>;
const PYTHON_VFS = virtualFsRaw as Record<string, string>;

const PY_INTERVIEW_MODES: Array<{
  id: PythonInterviewModeId;
  name: string;
  count: number;
  minutes: number;
  desc: string;
}> = [
  { id: 'py-quick', name: 'Quick Python Assessment', count: 3, minutes: 15, desc: 'Mixed fundamentals check under light time pressure.' },
  { id: 'py-fundamentals', name: 'Python Fundamentals', count: 5, minutes: 30, desc: 'Variables, loops, strings, collections, and functions.' },
  { id: 'py-coding', name: 'Python Coding Interview', count: 5, minutes: 45, desc: 'Core interview patterns across Easy and Medium.' },
  { id: 'py-advanced', name: 'Advanced Algorithms', count: 4, minutes: 60, desc: 'Medium and Hard patterns: DP, trees, binary search, graphs.' },
];

function shufflePick(pool: PythonQuestion[], count: number): string[] {
  const arr = [...pool];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, Math.min(count, arr.length)).map((q) => q.id);
}

function fmtClock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface PythonInterviewShellProps {
  initialView?: 'setup' | 'history';
  fontSize: number;
  onActiveLockChange?: (locked: boolean) => void;
  onPracticeQuestion?: (qid: string) => void;
}

export default function PythonInterviewShell({
  initialView,
  fontSize,
  onActiveLockChange,
}: PythonInterviewShellProps) {
  const router = useRouter();
  const [view, setView] = useState<'setup' | 'active' | 'history' | 'replay'>(initialView ?? 'setup');
  const [sessions, setSessions] = useState<PythonInterviewSession[]>([]);
  const [active, setActive] = useState<PythonInterviewSession | null>(null);
  const [replaySession, setReplaySession] = useState<PythonInterviewSession | null>(null);
  const [replayIdx, setReplayIdx] = useState(0);
  const [customCount, setCustomCount] = useState(4);
  const [customMinutes, setCustomMinutes] = useState(30);
  const [customTrack, setCustomTrack] = useState<'All' | 'Fundamentals' | 'Interview patterns' | 'Data engineering'>('All');
  const [customDiff, setCustomDiff] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');

  const [runtimeReady, setRuntimeReady] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [remainingSecs, setRemainingSecs] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const clientRef = useRef<PythonSandboxClient | null>(null);
  const qMap = useMemo(() => new Map(PYTHON_QUESTIONS.map((q) => [q.id, q])), []);

  const navigateInterview = useCallback(
    (target: 'setup' | 'history') => {
      setView(target);
      router.push(target === 'history' ? '/python/interview/history' : '/python/interview');
    },
    [router]
  );

  useEffect(() => {
    if (initialView) {
      queueMicrotask(() => setView(initialView));
    }
  }, [initialView]);

  useEffect(() => {
    queueMicrotask(() => {
      const loaded = loadPythonInterviews();
      setSessions(loaded);
      const running = loaded.find((s) => s.status === 'active') ?? null;
      if (running && initialView !== 'history') {
        setActive(running);
        setView('active');
      }
    });
  }, [initialView]);

  useEffect(() => {
    onActiveLockChange?.(view === 'active' && Boolean(active));
    return () => onActiveLockChange?.(false);
  }, [view, active, onActiveLockChange]);

  // Lazy mount Pyodide sandbox only when an interview becomes active
  useEffect(() => {
    if (view !== 'active') return undefined;
    const client = new PythonSandboxClient();
    clientRef.current = client;
    queueMicrotask(() => setRuntimeReady(false));
    void client.init().then((res) => setRuntimeReady(res.ok));
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [view]);

  const persistSessionList = useCallback((next: PythonInterviewSession[]) => {
    setSessions(next);
    savePythonInterviews(next);
  }, []);

  const finalizeSession = useCallback(
    (sess: PythonInterviewSession, status: 'completed' | 'abandoned' = 'completed') => {
      const results: PythonInterviewResultItem[] = sess.questionIds.map((qid) => {
        const q = qMap.get(qid);
        const existing = sess.results.find((r) => r.questionId === qid);
        const evs = sess.events.filter((e) => e.questionId === qid && e.type === 'check');
        return (
          existing ?? {
            questionId: qid,
            title: q?.title ?? qid,
            track: q?.track ?? 'Python',
            difficulty: q?.difficulty ?? 'Easy',
            finalCode: sess.drafts[qid] ?? q?.starter ?? '',
            passedAll: false,
            passedCount: 0,
            totalCount: (q?.examples.length ?? 0) + (PYTHON_HIDDEN[qid]?.length ?? 0),
            attempts: evs.length,
          }
        );
      });

      const scorePassed = results.filter((r) => r.passedAll).length;
      const done: PythonInterviewSession = {
        ...sess,
        status,
        completedAt: new Date().toISOString(),
        results,
        scorePassed,
        scoreTotal: results.length,
      };
      setActive(null);
      setReplaySession(done);
      setReplayIdx(0);
      persistSessionList([done, ...sessions.filter((s) => s.id !== done.id)]);
      setView('replay');
    },
    [qMap, persistSessionList, sessions]
  );

  // Countdown timer with auto-finalize
  useEffect(() => {
    if (view !== 'active' || !active) return undefined;
    const tick = () => {
      const left = Math.max(0, Math.round((active.deadlineAt - Date.now()) / 1000));
      setRemainingSecs(left);
      if (left <= 0) {
        finalizeSession(active, 'completed');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [view, active, finalizeSession]);

  const startInterview = useCallback(
    (modeId: PythonInterviewModeId, modeName: string, count: number, minutes: number) => {
      let pool = PYTHON_QUESTIONS.filter((q) => !q.usesVirtualFs && Boolean(VERIFIED_ENTRIES[q.id]?.interviewEligible));
      if (modeId === 'py-fundamentals') pool = pool.filter((q) => q.track === 'Fundamentals');
      else if (modeId === 'py-coding') pool = pool.filter((q) => q.track === 'Interview patterns' && q.difficulty !== 'Hard');
      else if (modeId === 'py-advanced') pool = pool.filter((q) => q.track === 'Interview patterns' && q.difficulty !== 'Easy');
      else if (modeId === 'py-custom') {
        if (customTrack !== 'All') pool = pool.filter((q) => q.track === customTrack);
        if (customDiff !== 'All') pool = pool.filter((q) => q.difficulty === customDiff);
      }
      if (pool.length === 0) pool = PYTHON_QUESTIONS;

      const qIds = shufflePick(pool, count);
      const now = Date.now();
      const drafts: Record<string, string> = {};
      for (const qid of qIds) {
        drafts[qid] = qMap.get(qid)?.starter ?? '';
      }
      const session: PythonInterviewSession = {
        id: `pyint-${now}-${Math.random().toString(36).slice(2, 6)}`,
        modeId,
        modeName,
        status: 'active',
        startedAt: new Date(now).toISOString(),
        deadlineAt: now + minutes * 60 * 1000,
        durationMinutes: minutes,
        questionIds: qIds,
        activeQuestionIndex: 0,
        drafts,
        results: [],
        scorePassed: 0,
        scoreTotal: qIds.length,
        events: [
          {
            id: `${now}-open`,
            type: 'question_opened',
            questionId: qIds[0],
            offsetSeconds: 0,
            timestamp: new Date(now).toISOString(),
            codeSnapshot: drafts[qIds[0]] ?? '',
          },
        ],
      };
      setActive(session);
      setFeedbackMsg(null);
      persistSessionList([session, ...sessions]);
      setView('active');
    },
    [customTrack, customDiff, qMap, persistSessionList, sessions]
  );

  const activeQuestion = active ? qMap.get(active.questionIds[active.activeQuestionIndex]) ?? null : null;
  const activeCode = active && activeQuestion ? active.drafts[activeQuestion.id] ?? activeQuestion.starter : '';

  const updateActiveDraft = useCallback(
    (nextCode: string) => {
      if (!active || !activeQuestion) return;
      const updated = { ...active, drafts: { ...active.drafts, [activeQuestion.id]: nextCode } };
      setActive(updated);
      persistSessionList([updated, ...sessions.filter((s) => s.id !== updated.id)]);
    },
    [active, activeQuestion, persistSessionList, sessions]
  );

  const handleSubmitCurrent = useCallback(async () => {
    if (!active || !activeQuestion || !clientRef.current || !runtimeReady) return;
    setIsRunning(true);
    setFeedbackMsg(null);
    const hidden = PYTHON_HIDDEN[activeQuestion.id] ?? [];
    const res = await clientRef.current.evaluate({
      code: activeCode,
      functionName: activeQuestion.function,
      examples: activeQuestion.examples,
      hidden,
      vfs: activeQuestion.usesVirtualFs ? PYTHON_VFS : undefined,
      comparePolicy: activeQuestion.comparePolicy,
      mode: 'check',
      timeoutMs: 5000,
    });
    setIsRunning(false);

    const passedAll = Boolean(res.ok && res.passedAll);
    const passedCount = res.ok ? res.examplesPassed + res.hiddenPassed : 0;
    const totalCount = res.ok ? res.examplesTotal + res.hiddenTotal : activeQuestion.examples.length + hidden.length;
    const notes = diagnosePythonAttempt(activeQuestion, activeCode, res);
    const offsetSeconds = Math.max(0, Math.round((Date.now() - Date.parse(active.startedAt)) / 1000));

    const ev: PythonInterviewEvent = {
      id: `${Date.now()}-chk`,
      type: 'check',
      questionId: activeQuestion.id,
      offsetSeconds,
      timestamp: new Date().toISOString(),
      codeSnapshot: activeCode,
      passedAll,
      passedCount,
      totalCount,
      error: res.ok ? undefined : res.error,
      coachNote: notes[0]?.title,
    };

    const existingRes = active.results.find((r) => r.questionId === activeQuestion.id);
    const newItem: PythonInterviewResultItem = {
      questionId: activeQuestion.id,
      title: activeQuestion.title,
      track: activeQuestion.track,
      difficulty: activeQuestion.difficulty,
      finalCode: activeCode,
      passedAll: passedAll || Boolean(existingRes?.passedAll),
      passedCount: Math.max(passedCount, existingRes?.passedCount ?? 0),
      totalCount,
      attempts: (existingRes?.attempts ?? 0) + 1,
      error: res.ok ? undefined : res.error,
    };

    const updated: PythonInterviewSession = {
      ...active,
      results: [...active.results.filter((r) => r.questionId !== activeQuestion.id), newItem],
      events: [...active.events, ev],
    };
    setActive(updated);
    persistSessionList([updated, ...sessions.filter((s) => s.id !== updated.id)]);
    setFeedbackMsg({
      ok: passedAll,
      text: passedAll
        ? `Accepted (${passedCount} / ${totalCount} tests passed)`
        : res.ok
          ? `${passedCount} / ${totalCount} tests passed${notes[0] ? ` · ${notes[0].title}` : ''}`
          : res.error,
    });
  }, [active, activeQuestion, activeCode, runtimeReady, persistSessionList, sessions]);

  if (view === 'setup') {
    const completed = sessions.filter((s) => s.status !== 'active');
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[920px] space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--text-primary)' }}>
                Python mock interviews.
              </h1>
              <p className="mt-1.5 text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
                Timed coding sessions with isolated evaluation, zero hints, and snapshot replay.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateInterview('history')}
              className="inline-flex h-[36px] items-center gap-1.5 rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-header)', color: 'var(--text-primary)' }}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History ({completed.length})</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {PY_INTERVIEW_MODES.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-[6px] border p-5"
                style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {m.name}
                    </h2>
                    <span className="font-mono text-[11.5px]" style={{ color: 'var(--accent)' }}>
                      {m.count} Qs · {m.minutes}m
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                    {m.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startInterview(m.id, m.name, m.count, m.minutes)}
                  className="mt-4 inline-flex h-[34px] w-fit items-center gap-1.5 rounded-[5px] px-3.5 text-[12.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>Start session</span>
                </button>
              </div>
            ))}
          </div>

          {/* Custom Python Interview */}
          <div
            className="rounded-[6px] border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Custom Python interview
            </h2>
            <div className="grid gap-3 sm:grid-cols-4 text-[12.5px]">
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Questions</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={customCount}
                  onChange={(e) => setCustomCount(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                  className="h-[34px] w-full rounded-[4px] border px-2 font-mono"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Minutes</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Math.min(120, Math.max(5, Number(e.target.value) || 15)))}
                  className="h-[34px] w-full rounded-[4px] border px-2 font-mono"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Track</span>
                <select
                  value={customTrack}
                  onChange={(e) => setCustomTrack(e.target.value as typeof customTrack)}
                  className="h-[34px] w-full rounded-[4px] border px-2"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="All">All tracks</option>
                  <option value="Fundamentals">Fundamentals</option>
                  <option value="Interview patterns">Interview patterns</option>
                  <option value="Data engineering">Data engineering</option>
                </select>
              </label>
              <label className="space-y-1">
                <span style={{ color: 'var(--text-secondary)' }}>Difficulty</span>
                <select
                  value={customDiff}
                  onChange={(e) => setCustomDiff(e.target.value as typeof customDiff)}
                  className="h-[34px] w-full rounded-[4px] border px-2"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  <option value="All">Mixed</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              onClick={() => startInterview('py-custom', 'Custom Python Interview', customCount, customMinutes)}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-[5px] border px-3.5 text-[12.5px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Start custom session
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'history') {
    const completed = sessions.filter((s) => s.status !== 'active');
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[820px] space-y-5">
          <button
            type="button"
            onClick={() => navigateInterview('setup')}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Python interviews</span>
          </button>

          <h1 className="text-[22px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Python interview history
          </h1>

          {completed.length === 0 ? (
            <p className="rounded-[6px] border p-6 text-[13.5px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
              No completed Python mock interviews yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {completed.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border p-4"
                  style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
                >
                  <div>
                    <p className="text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {s.modeName}
                    </p>
                    <p className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      {new Date(s.startedAt).toLocaleDateString()} · Score {s.scorePassed}/{s.scoreTotal} · {s.events.length} snapshots
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaySession(s);
                        setReplayIdx(0);
                        setView('replay');
                      }}
                      className="rounded-[4px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                      style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}
                    >
                      Open replay
                    </button>
                    <button
                      type="button"
                      aria-label="Delete interview record"
                      onClick={() => persistSessionList(sessions.filter((x) => x.id !== s.id))}
                      className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (view === 'replay' && replaySession) {
    const events = replaySession.events;
    const ev = events[Math.min(replayIdx, Math.max(0, events.length - 1))];
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
          style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateInterview('history')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
            </button>
            <h1 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {replaySession.modeName} · Replay ({replaySession.scorePassed}/{replaySession.scoreTotal})
            </h1>
          </div>
          <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Snapshot replay · read-only (never auto-executes code)
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
          <div className="w-full md:w-[32%] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r p-4 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
              Final results
            </h2>
            {replaySession.results.map((r) => (
              <div key={r.questionId} className="rounded-[5px] border p-2.5 text-[12.5px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{r.title}</span>
                  <span className="font-mono text-[11px]" style={{ color: r.passedAll ? 'var(--accent)' : 'var(--error)' }}>
                    {r.passedAll ? 'PASS' : `${r.passedCount}/${r.totalCount}`}
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {r.difficulty} · {r.attempts} check(s)
                </p>
              </div>
            ))}
          </div>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {ev && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 font-mono text-[11.5px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                <span>
                  Event {replayIdx + 1}/{events.length} · {ev.type} · +{ev.offsetSeconds}s
                  {ev.coachNote ? ` · ${ev.coachNote}` : ''}
                </span>
                {typeof ev.passedAll === 'boolean' && (
                  <span style={{ color: ev.passedAll ? 'var(--accent)' : 'var(--error)' }}>
                    {ev.passedAll ? 'Accepted' : `${ev.passedCount}/${ev.totalCount} passed`}
                  </span>
                )}
              </div>
            )}
            <PythonCodeEditor
              value={ev?.codeSnapshot ?? ''}
              fontSize={fontSize}
              wordWrap
              readOnly
              ariaLabel="Recorded Python code snapshot"
            />
            <div className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <button
                type="button"
                aria-label="Restart replay"
                onClick={() => setReplayIdx(0)}
                className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] border cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Previous snapshot"
                disabled={replayIdx === 0}
                onClick={() => setReplayIdx((i) => Math.max(0, i - 1))}
                className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] border disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="range"
                aria-label="Replay timeline"
                min={0}
                max={Math.max(0, events.length - 1)}
                value={replayIdx}
                onChange={(e) => setReplayIdx(Number(e.target.value))}
                className="flex-1 accent-[var(--accent)]"
              />
              <button
                type="button"
                aria-label="Next snapshot"
                disabled={replayIdx >= events.length - 1}
                onClick={() => setReplayIdx((i) => Math.min(events.length - 1, i + 1))}
                className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[4px] border disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Active Timed Interview Workspace (strictly NO Hints, NO Solutions, NO Visualize!)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {active?.modeName}
          </span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[12px] tabular-nums" style={{ borderColor: remainingSecs < 120 ? 'var(--error-border)' : 'var(--border)', color: remainingSecs < 120 ? 'var(--error)' : 'var(--accent)' }}>
            <Clock className="h-3 w-3" aria-hidden="true" />
            {fmtClock(remainingSecs)}
          </span>
          <div className="flex items-center gap-1">
            {active?.questionIds.map((qid, i) => {
              const res = active.results.find((r) => r.questionId === qid);
              const isCur = i === active.activeQuestionIndex;
              return (
                <button
                  key={qid}
                  type="button"
                  onClick={() => {
                    if (!active) return;
                    setActive({ ...active, activeQuestionIndex: i });
                    setFeedbackMsg(null);
                  }}
                  className="h-6 min-w-[24px] rounded-[3px] border px-1 font-mono text-[11px] cursor-pointer"
                  style={{
                    borderColor: isCur ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: res?.passedAll ? 'var(--accent-soft)' : 'var(--bg-app)',
                    color: res?.passedAll ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => active && finalizeSession(active, 'completed')}
            className="rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold cursor-pointer"
            style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            Finish &amp; grade
          </button>
        </div>
      </div>

      {activeQuestion && (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
          <aside className="w-full md:w-[34%] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r p-4 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Question {(active?.activeQuestionIndex ?? 0) + 1} of {active?.questionIds.length} · {activeQuestion.difficulty} · Hints disabled
            </p>
            <h1 className="text-[19px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {activeQuestion.title}
            </h1>
            <p className="text-[13.5px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
              {activeQuestion.task}
            </p>
            <div className="space-y-1.5 pt-2">
              {activeQuestion.examples.map((ex, idx) => (
                <div key={idx} className="rounded-[4px] border p-2.5 font-mono text-[11.5px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
                  <p style={{ color: 'var(--text-secondary)' }}>{activeQuestion.function}({ex.args.map((a) => JSON.stringify(a)).join(', ')})</p>
                  <p style={{ color: 'var(--accent)' }}>→ {JSON.stringify(ex.expected)}</p>
                </div>
              ))}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-[40px] shrink-0 items-center justify-between border-b px-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <span className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {runtimeReady ? 'main.py · Sandbox ready' : 'Initializing Pyodide…'}
              </span>
              <button
                type="button"
                disabled={!runtimeReady || isRunning}
                onClick={() => void handleSubmitCurrent()}
                className="inline-flex h-[28px] items-center gap-1 rounded-[4px] px-3 text-[12px] font-semibold disabled:opacity-45 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isRunning ? 'Grading…' : 'Submit answer'}</span>
              </button>
            </div>
            <PythonCodeEditor
              value={activeCode}
              fontSize={fontSize}
              wordWrap={false}
              onChange={updateActiveDraft}
              onCheck={() => {
                if (runtimeReady && !isRunning) void handleSubmitCurrent();
              }}
            />
            {feedbackMsg && (
              <div
                className="shrink-0 border-t px-4 py-2.5 font-mono text-[12px]"
                style={{
                  backgroundColor: feedbackMsg.ok ? 'var(--accent-soft)' : 'var(--error-soft)',
                  borderColor: feedbackMsg.ok ? 'var(--accent-border)' : 'var(--error-border)',
                  color: feedbackMsg.ok ? 'var(--accent)' : 'var(--error)',
                }}
              >
                {feedbackMsg.text}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
