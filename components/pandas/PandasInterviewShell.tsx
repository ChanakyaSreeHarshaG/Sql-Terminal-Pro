'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Clock, History, Play, RotateCcw, Trash2 } from 'lucide-react';
import questionsRaw from '@/data/pandas/questions.json';
import solutionsRaw from '@/data/pandas/solutions.json';
import verifiedManifestRaw from '@/lib/validation/verifiedManifest.json';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
import { diagnosePandasAttempt } from '@/lib/pandas/coach';
import {
  loadPdInterviews,
  savePdInterviews,
  type PandasInterviewEvent,
  type PandasInterviewModeId,
  type PandasInterviewResultItem,
  type PandasInterviewSession,
} from '@/lib/pandas/storage';
import type { PandasEvalError, PandasEvalResult, PandasQuestion, PandasSolutionEntry } from '@/lib/pandas/types';
import PythonCodeEditor from '@/components/python/PythonCodeEditor';

const PANDAS_QUESTIONS = questionsRaw as unknown as PandasQuestion[];
const VERIFIED_ENTRIES = (verifiedManifestRaw as { entries?: Record<string, { interviewEligible?: boolean }> }).entries ?? {};
const PANDAS_SOLUTIONS = solutionsRaw as Record<string, PandasSolutionEntry>;

const MODES: Array<{ id: PandasInterviewModeId; name: string; count: number; minutes: number; desc: string }> = [
  { id: 'pd-quick', name: 'Quick Pandas Assessment', count: 3, minutes: 15, desc: 'Fast fundamentals and filtering assessment.' },
  { id: 'pd-analyst', name: 'Data Analyst Pandas', count: 5, minutes: 30, desc: 'Grouping, merges, ranking, and business metrics.' },
  { id: 'pd-cleaning', name: 'Data Cleaning Assessment', count: 4, minutes: 25, desc: 'Dirty strings, missing values, and deduplication.' },
  { id: 'pd-advanced', name: 'Advanced Pandas', count: 5, minutes: 45, desc: 'Medium & Hard reshaping, dates, and case studies.' },
];

function pick(pool: PandasQuestion[], count: number): string[] {
  const a = [...pool];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, Math.min(count, a.length)).map((q) => q.id);
}

function fmtClock(s: number): string {
  const c = Math.max(0, Math.floor(s));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
}

export default function PandasInterviewShell({
  initialView,
  fontSize,
  onActiveLockChange,
}: {
  initialView?: 'setup' | 'history';
  fontSize: number;
  onActiveLockChange?: (locked: boolean) => void;
}) {
  const router = useRouter();
  const [view, setView] = useState<'setup' | 'active' | 'history' | 'replay'>(initialView ?? 'setup');
  const [sessions, setSessions] = useState<PandasInterviewSession[]>([]);
  const [active, setActive] = useState<PandasInterviewSession | null>(null);
  const [replay, setReplay] = useState<PandasInterviewSession | null>(null);
  const [replayIdx, setReplayIdx] = useState(0);
  const [customCount, setCustomCount] = useState(4);
  const [customMinutes, setCustomMinutes] = useState(30);
  const [runtimeReady, setRuntimeReady] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [remainingSecs, setRemainingSecs] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const clientRef = useRef<PythonSandboxClient | null>(null);
  const qMap = useMemo(() => new Map(PANDAS_QUESTIONS.map((q) => [q.id, q])), []);

  const navigateInterview = useCallback(
    (target: 'setup' | 'history') => {
      setView(target);
      router.push(target === 'history' ? '/pandas/interview/history' : '/pandas/interview');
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
      const loaded = loadPdInterviews();
      setSessions(loaded);
      const running = loaded.find((s) => s.status === 'active') ?? null;
      if (running && initialView !== 'history') { setActive(running); setView('active'); }
    });
  }, [initialView]);

  useEffect(() => {
    onActiveLockChange?.(view === 'active' && Boolean(active));
    return () => onActiveLockChange?.(false);
  }, [view, active, onActiveLockChange]);

  // Timer does NOT count runtime init time — only ticks once runtimeReady === true!
  useEffect(() => {
    if (view !== 'active') return undefined;
    const client = new PythonSandboxClient();
    clientRef.current = client;
    queueMicrotask(() => setRuntimeReady(false));
    void client.init().then(async (r) => {
      if (!r.ok) return;
      const p = await client.loadPandas();
      if (p.ok) setRuntimeReady(true);
    });
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [view]);

  const persist = useCallback((next: PandasInterviewSession[]) => {
    setSessions(next);
    savePdInterviews(next);
  }, []);

  const finalize = useCallback((sess: PandasInterviewSession) => {
    const results: PandasInterviewResultItem[] = sess.questionIds.map((qid) => {
      const q = qMap.get(qid);
      const prev = sess.results.find((r) => r.questionId === qid);
      return prev ?? {
        questionId: qid,
        title: q?.title ?? qid,
        topic: q?.topic ?? 'Pandas',
        difficulty: q?.difficulty ?? 'Easy',
        finalCode: sess.drafts[qid] ?? q?.starter ?? '',
        passedAll: false,
        attempts: 0,
      };
    });
    const done: PandasInterviewSession = {
      ...sess,
      status: 'completed',
      completedAt: new Date().toISOString(),
      results,
      scorePassed: results.filter((r) => r.passedAll).length,
      scoreTotal: results.length,
    };
    setActive(null);
    setReplay(done);
    setReplayIdx(0);
    persist([done, ...sessions.filter((s) => s.id !== done.id)]);
    setView('replay');
  }, [qMap, persist, sessions]);

  useEffect(() => {
    if (view !== 'active' || !active || !runtimeReady) return undefined;
    const tick = () => {
      const left = Math.max(0, Math.round((active.deadlineAt - Date.now()) / 1000));
      setRemainingSecs(left);
      if (left <= 0) finalize(active);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [view, active, runtimeReady, finalize]);

  const start = useCallback((modeId: PandasInterviewModeId, modeName: string, count: number, minutes: number) => {
    let pool = PANDAS_QUESTIONS.filter((q) => Boolean(VERIFIED_ENTRIES[q.id]?.interviewEligible));
    if (modeId === 'pd-cleaning') pool = pool.filter((q) => ['Data cleaning', 'Missing value handling'].includes(q.topic));
    else if (modeId === 'pd-analyst') pool = pool.filter((q) => ['Grouping and aggregation', 'Merge and joins', 'Business case studies'].includes(q.topic));
    else if (modeId === 'pd-advanced') pool = pool.filter((q) => q.difficulty !== 'Easy');
    const qIds = pick(pool, count);
    const now = Date.now();
    const drafts: Record<string, string> = {};
    for (const id of qIds) drafts[id] = qMap.get(id)?.starter ?? '';
    const s: PandasInterviewSession = {
      id: `pdint-${now}-${Math.random().toString(36).slice(2, 6)}`,
      modeId, modeName, status: 'active',
      startedAt: new Date(now).toISOString(),
      deadlineAt: now + minutes * 60 * 1000,
      durationMinutes: minutes,
      questionIds: qIds, activeQuestionIndex: 0, drafts, results: [],
      scorePassed: 0, scoreTotal: qIds.length,
      events: [{ id: `${now}-o`, type: 'question_opened', questionId: qIds[0], offsetSeconds: 0, timestamp: new Date(now).toISOString(), codeSnapshot: drafts[qIds[0]] ?? '' }],
    };
    setActive(s);
    setFeedback(null);
    setRemainingSecs(minutes * 60);
    persist([s, ...sessions]);
    setView('active');
  }, [qMap, persist, sessions]);

  const curQ = active ? qMap.get(active.questionIds[active.activeQuestionIndex]) ?? null : null;
  const curCode = active && curQ ? active.drafts[curQ.id] ?? curQ.starter : '';

  const submitCurrent = useCallback(async () => {
    if (!active || !curQ || !clientRef.current || !runtimeReady) return;
    setIsRunning(true);
    setFeedback(null);
    const raw = await clientRef.current.evaluatePandas({
      code: curCode,
      refCode: PANDAS_SOLUTIONS[curQ.id]?.reference ?? '',
      functionName: curQ.function,
      inputs: curQ.primaryInputs,
      altInputs: [curQ.altDatasets],
      compareOptions: curQ.compareOptions as Record<string, unknown>,
      mode: 'check',
      timeoutMs: 10000,
    });
    setIsRunning(false);
    const parsed = raw as unknown as PandasEvalResult | PandasEvalError;
    const ok = Boolean(parsed.ok && parsed.passedAll);
    const notes = diagnosePandasAttempt(curCode, parsed);
    const ev: PandasInterviewEvent = {
      id: `${Date.now()}-c`, type: 'check', questionId: curQ.id,
      offsetSeconds: Math.max(0, Math.round((Date.now() - Date.parse(active.startedAt)) / 1000)),
      timestamp: new Date().toISOString(), codeSnapshot: curCode, passedAll: ok,
      error: parsed.ok ? undefined : parsed.error, coachNote: notes[0]?.title,
    };
    const prev = active.results.find((r) => r.questionId === curQ.id);
    const item: PandasInterviewResultItem = {
      questionId: curQ.id, title: curQ.title, topic: curQ.topic, difficulty: curQ.difficulty,
      finalCode: curCode, passedAll: ok || Boolean(prev?.passedAll), attempts: (prev?.attempts ?? 0) + 1,
      error: parsed.ok ? undefined : parsed.error,
    };
    const next: PandasInterviewSession = {
      ...active,
      results: [...active.results.filter((r) => r.questionId !== curQ.id), item],
      events: [...active.events, ev],
    };
    setActive(next);
    persist([next, ...sessions.filter((s) => s.id !== next.id)]);
    setFeedback({ ok, text: ok ? 'Accepted — primary & alternate datasets passed' : parsed.ok ? `Not accepted${notes[0] ? ` · ${notes[0].title}` : ''}` : parsed.error });
  }, [active, curQ, curCode, runtimeReady, persist, sessions]);

  if (view === 'setup') {
    const completed = sessions.filter((s) => s.status !== 'active');
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[920px] space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Pandas mock interviews.</h1>
              <p className="mt-1.5 text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
                Timed DataFrame assessments with hidden alternate datasets and read-only snapshot replay. Timer starts after Pandas loads.
              </p>
            </div>
            <button type="button" onClick={() => navigateInterview('history')} className="inline-flex h-[36px] items-center gap-1.5 rounded-[5px] border px-3 text-[13px] cursor-pointer" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-header)' }}>
              <History className="h-3.5 w-3.5" />
              <span>History ({completed.length})</span>
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODES.map((m) => (
              <div key={m.id} className="flex flex-col justify-between rounded-[6px] border p-5" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold">{m.name}</h2>
                    <span className="font-mono text-[11.5px]" style={{ color: 'var(--accent)' }}>{m.count} Qs · {m.minutes}m</span>
                  </div>
                  <p className="mt-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>{m.desc}</p>
                </div>
                <button type="button" onClick={() => start(m.id, m.name, m.count, m.minutes)} className="mt-4 inline-flex h-[34px] w-fit items-center gap-1.5 rounded-[5px] px-3.5 text-[12.5px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}>
                  <Play className="h-3 w-3 fill-current" />
                  <span>Start session</span>
                </button>
              </div>
            ))}
          </div>
          <div className="rounded-[6px] border p-5 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <h2 className="text-[15px] font-semibold">Custom Pandas interview</h2>
            <div className="flex flex-wrap gap-3 text-[12.5px]">
              <label className="space-y-1"><span style={{ color: 'var(--text-secondary)' }}>Questions</span><input type="number" min={1} max={10} value={customCount} onChange={(e) => setCustomCount(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} className="block h-[34px] w-[100px] rounded-[4px] border px-2 font-mono" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }} /></label>
              <label className="space-y-1"><span style={{ color: 'var(--text-secondary)' }}>Minutes</span><input type="number" min={5} max={90} value={customMinutes} onChange={(e) => setCustomMinutes(Math.min(90, Math.max(5, Number(e.target.value) || 15)))} className="block h-[34px] w-[100px] rounded-[4px] border px-2 font-mono" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }} /></label>
            </div>
            <button type="button" onClick={() => start('pd-custom', 'Custom Pandas Interview', customCount, customMinutes)} className="inline-flex h-[34px] items-center rounded-[5px] border px-3.5 text-[12.5px] font-medium cursor-pointer" style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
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
          <button type="button" onClick={() => navigateInterview('setup')} className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer" style={{ color: 'var(--accent)' }}><ArrowLeft className="h-3.5 w-3.5" />Back to Pandas interviews</button>
          <h1 className="text-[22px] font-semibold">Pandas interview history</h1>
          {completed.length === 0 ? (
            <p className="rounded-[6px] border p-6 text-[13px]" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}>No completed Pandas interviews yet.</p>
          ) : completed.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
              <div>
                <p className="font-semibold">{s.modeName}</p>
                <p className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>Score {s.scorePassed}/{s.scoreTotal} · {s.events.length} snapshots</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setReplay(s); setReplayIdx(0); setView('replay'); }} className="rounded-[4px] border px-2.5 py-1 text-[12px] cursor-pointer" style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}>Replay</button>
                <button type="button" aria-label="Delete record" onClick={() => persist(sessions.filter((x) => x.id !== s.id))} className="grid h-7 w-7 place-items-center cursor-pointer" style={{ color: 'var(--text-muted)' }}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'replay' && replay) {
    const ev = replay.events[Math.min(replayIdx, Math.max(0, replay.events.length - 1))];
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigateInterview('history')} className="inline-flex items-center gap-1 text-[12.5px] cursor-pointer" style={{ color: 'var(--accent)' }}><ArrowLeft className="h-3.5 w-3.5" />History</button>
            <h1 className="text-[14px] font-semibold">{replay.modeName} · Replay ({replay.scorePassed}/{replay.scoreTotal})</h1>
          </div>
          <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>Read-only snapshot replay (never auto-executes code)</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
          <div className="w-full md:w-[32%] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            {replay.results.map((r) => (
              <div key={r.questionId} className="rounded-[5px] border p-2.5 text-[12.5px]" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
                <div className="flex justify-between gap-2">
                  <span className="truncate font-medium">{r.title}</span>
                  <span className="font-mono text-[11px]" style={{ color: r.passedAll ? 'var(--accent)' : 'var(--error)' }}>{r.passedAll ? 'PASS' : 'MISS'}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <PythonCodeEditor value={ev?.codeSnapshot ?? ''} fontSize={fontSize} wordWrap readOnly ariaLabel="Recorded Pandas code snapshot" />
            <div className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <button type="button" onClick={() => setReplayIdx(0)} className="grid h-7 w-7 place-items-center rounded-[4px] border cursor-pointer" style={{ borderColor: 'var(--border)' }}><RotateCcw className="h-3.5 w-3.5" /></button>
              <button type="button" disabled={replayIdx === 0} onClick={() => setReplayIdx((i) => Math.max(0, i - 1))} className="grid h-7 w-7 place-items-center rounded-[4px] border disabled:opacity-40 cursor-pointer" style={{ borderColor: 'var(--border)' }}><ChevronLeft className="h-4 w-4" /></button>
              <input type="range" min={0} max={Math.max(0, replay.events.length - 1)} value={replayIdx} onChange={(e) => setReplayIdx(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" />
              <button type="button" disabled={replayIdx >= replay.events.length - 1} onClick={() => setReplayIdx((i) => Math.min(replay.events.length - 1, i + 1))} className="grid h-7 w-7 place-items-center rounded-[4px] border disabled:opacity-40 cursor-pointer" style={{ borderColor: 'var(--border)' }}><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold">{active?.modeName}</span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[12px]" style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}>
            <Clock className="h-3 w-3" />{runtimeReady ? fmtClock(remainingSecs) : 'Paused (loading Pandas)'}
          </span>
        </div>
        <button type="button" onClick={() => active && finalize(active)} className="rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold cursor-pointer" style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
          Finish &amp; grade
        </button>
      </div>
      {curQ && (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
          <aside className="w-full md:w-[34%] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>Question {(active?.activeQuestionIndex ?? 0) + 1} / {active?.questionIds.length} · Hints &amp; expected outputs hidden</p>
            <h1 className="text-[19px] font-semibold">{curQ.title}</h1>
            <p className="text-[13.5px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>{curQ.task}</p>
            <p className="font-mono text-[11.5px]" style={{ color: 'var(--accent)' }}>{curQ.function}({curQ.params.join(', ')})</p>
          </aside>
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-[40px] shrink-0 items-center justify-between border-b px-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <span className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>{runtimeReady ? 'main.py · Pandas ready' : 'Loading Pandas 2.2…'}</span>
              <button type="button" disabled={!runtimeReady || isRunning} onClick={() => void submitCurrent()} className="inline-flex h-[28px] items-center gap-1 rounded-[4px] px-3 text-[12px] font-semibold disabled:opacity-45 cursor-pointer" style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}>
                <Check className="h-3.5 w-3.5" /><span>{isRunning ? 'Grading…' : 'Submit answer'}</span>
              </button>
            </div>
            <PythonCodeEditor value={curCode} fontSize={fontSize} wordWrap={false} onChange={(next) => { if (!active) return; const up = { ...active, drafts: { ...active.drafts, [curQ.id]: next } }; setActive(up); persist([up, ...sessions.filter((s) => s.id !== up.id)]); }} />
            {feedback && (
              <div className="shrink-0 border-t px-4 py-2 font-mono text-[12px]" style={{ backgroundColor: feedback.ok ? 'var(--accent-soft)' : 'var(--error-soft)', borderColor: feedback.ok ? 'var(--accent-border)' : 'var(--error-border)', color: feedback.ok ? 'var(--accent)' : 'var(--error)' }}>
                {feedback.text}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
