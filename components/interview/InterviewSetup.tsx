'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Clock,
  History,
  ListChecks,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { PATTERN_QUESTIONS, SQL_PATTERNS, SQL_PRACTICE_QUESTIONS } from '@/data/sqlPracticeData';
import { selectInterviewQuestions } from '@/lib/interview/selection';
import verifiedManifestRaw from '@/lib/validation/verifiedManifest.json';
import {
  INTERVIEW_PRESETS,
  type CustomInterviewConfig,
  type InterviewModeId,
  type InterviewSession,
} from '@/lib/interview/types';

interface InterviewSetupProps {
  solvedIds: Set<string>;
  recentInterviewQuestionIds: Set<string>;
  weakQuestionIds: Set<string>;
  activeSession: InterviewSession | null;
  historyCount: number;
  engineReady: boolean;
  onStartInterview: (config: {
    modeId: InterviewModeId;
    modeName: string;
    durationMinutes: number;
    questionIds: string[];
    customConfig?: CustomInterviewConfig;
  }) => void;
  onResumeActive: () => void;
  onAbandonActive: () => void;
  onOpenHistory: () => void;
}

const DEFAULT_CUSTOM: CustomInterviewConfig = {
  questionCount: 5,
  durationMinutes: 30,
  difficulties: ['Easy', 'Medium', 'Hard'],
  patternIds: [],
  track: 'patterns',
  includeSolved: true,
  prioritizeWeak: false,
  randomizeOrder: true,
};

export default function InterviewSetup({
  solvedIds,
  recentInterviewQuestionIds,
  weakQuestionIds,
  activeSession,
  historyCount,
  engineReady,
  onStartInterview,
  onResumeActive,
  onAbandonActive,
  onOpenHistory,
}: InterviewSetupProps) {
  const [selectedMode, setSelectedMode] = useState<InterviewModeId>('data_analyst');
  const [custom, setCustom] = useState<CustomInterviewConfig>(DEFAULT_CUSTOM);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    if (!activeSession) return undefined;
    queueMicrotask(() => setNowMs(Date.now()));
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  const allQuestions = useMemo(
    () => [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS],
    []
  );

  const eligibleIds = useMemo(() => {
    const entries = (verifiedManifestRaw as { entries?: Record<string, { interviewEligible?: boolean }> }).entries ?? {};
    const sqlIds = new Set(allQuestions.map((q) => q.id));
    return new Set(
      Object.entries(entries)
        .filter(([id, e]) => sqlIds.has(id) && Boolean(e.interviewEligible))
        .map(([id]) => id)
    );
  }, [allQuestions]);

  // Live eligibility preview so users see insufficient-pool warnings before clicking Start
  const preview = useMemo(() => {
    return selectInterviewQuestions({
      modeId: selectedMode,
      allQuestions,
      solvedIds,
      recentInterviewQuestionIds,
      weakQuestionIds,
      eligibleIds,
      custom: selectedMode === 'custom' ? custom : undefined,
      seed: 42,
    });
  }, [selectedMode, allQuestions, solvedIds, recentInterviewQuestionIds, weakQuestionIds, eligibleIds, custom]);

  const handleToggleDifficulty = (diff: 'Easy' | 'Medium' | 'Hard') => {
    setErrorMsg(null);
    setCustom((prev) => {
      const has = prev.difficulties.includes(diff);
      const next = has ? prev.difficulties.filter((d) => d !== diff) : [...prev.difficulties, diff];
      return { ...prev, difficulties: next.length > 0 ? next : prev.difficulties };
    });
  };

  const handleTogglePattern = (pid: string) => {
    setErrorMsg(null);
    setCustom((prev) => {
      const has = prev.patternIds.includes(pid);
      return {
        ...prev,
        patternIds: has ? prev.patternIds.filter((id) => id !== pid) : [...prev.patternIds, pid],
      };
    });
  };

  const handleStart = () => {
    setErrorMsg(null);
    if (!engineReady) {
      setErrorMsg('SQLite WebAssembly is still loading. Please wait a moment and try again.');
      return;
    }
    const sel = selectInterviewQuestions({
      modeId: selectedMode,
      allQuestions,
      solvedIds,
      recentInterviewQuestionIds,
      weakQuestionIds,
      eligibleIds,
      custom: selectedMode === 'custom' ? custom : undefined,
      seed: Date.now(),
    });
    if (!sel.ok) {
      setErrorMsg(sel.error);
      return;
    }
    onStartInterview({
      modeId: selectedMode,
      modeName: sel.modeName,
      durationMinutes: sel.durationMinutes,
      questionIds: sel.questions.map((q) => q.id),
      customConfig: selectedMode === 'custom' ? custom : undefined,
    });
  };

  const remainingLabel =
    activeSession && nowMs > 0
      ? (() => {
          const secs = Math.max(0, Math.floor((activeSession.deadlineAt - nowMs) / 1000));
          const m = Math.floor(secs / 60);
          const s = secs % 60;
          return `${m}:${String(s).padStart(2, '0')} remaining`;
        })()
      : 'in progress';

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-6 sm:py-8">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] sm:text-[30px]" style={{ color: 'var(--text-primary)' }}>
            Mock interviews.
          </h1>
          <p className="mt-1.5 max-w-[60ch] text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
            Practise under real interview conditions, review your approach and understand where you can improve.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          className="ide-icon-btn inline-flex h-[36px] items-center gap-2 rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-header)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          <History className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
          <span>Interview history</span>
          {historyCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              ({historyCount})
            </span>
          )}
        </button>
      </div>

      {/* Active session recovery banner */}
      {activeSession && (
        <div
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border p-4"
          style={{
            backgroundColor: 'var(--bg-header)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <div className="min-w-0">
            <p className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Active interview in progress · {activeSession.modeName}
            </p>
            <p className="mt-0.5 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {activeSession.totalQuestions} questions · {remainingLabel}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!confirmAbandon ? (
              <button
                type="button"
                onClick={() => setConfirmAbandon(true)}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[5px] border px-3 text-[12.5px] font-medium cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                Abandon
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmAbandon(false);
                  onAbandonActive();
                }}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[5px] border px-3 text-[12.5px] font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--error-border)',
                  backgroundColor: 'var(--error-soft)',
                  color: 'var(--error)',
                }}
              >
                Confirm abandon
              </button>
            )}
            <button
              type="button"
              onClick={onResumeActive}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-[5px] px-3.5 text-[13px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume session</span>
            </button>
          </div>
        </div>
      )}

      {/* 5 Mode cards */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {INTERVIEW_PRESETS.map((preset) => {
          const selected = selectedMode === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setSelectedMode(preset.id);
                setErrorMsg(null);
              }}
              className="flex flex-col rounded-[6px] border p-4 text-left transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: selected ? 'var(--bg-elevated)' : 'var(--bg-sidebar)',
                borderColor: selected ? 'var(--accent)' : 'var(--border)',
              }}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {preset.name}
                </span>
                {preset.id === 'custom' && (
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
                )}
              </div>

              <div className="mt-2 flex items-center gap-3 font-mono text-[12px]" style={{ color: selected ? 'var(--accent)' : 'var(--text-secondary)' }}>
                <span className="inline-flex items-center gap-1">
                  <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                  {preset.id === 'custom' ? `${custom.questionCount} Qs` : `${preset.questionCount} questions`}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {preset.id === 'custom' ? `${custom.durationMinutes} min` : `${preset.durationMinutes} min`}
                </span>
              </div>

              <p className="mt-2.5 text-[13px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                {preset.description}
              </p>

              <div className="mt-auto pt-3 flex flex-wrap gap-1.5">
                {preset.topics.slice(0, 4).map((t) => (
                  <span
                    key={t}
                    className="rounded-[4px] border px-1.5 py-0.5 text-[11px]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                      backgroundColor: 'var(--bg-app)',
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom configuration panel */}
      {selectedMode === 'custom' && (
        <section
          aria-label="Custom interview configuration"
          className="mt-5 rounded-[6px] border p-4 sm:p-5"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Configure custom session
          </h2>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className="block text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              <span>Question count (1–12)</span>
              <input
                type="number"
                min={1}
                max={12}
                value={custom.questionCount}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(12, Number(e.target.value) || 1));
                  setCustom((p) => ({ ...p, questionCount: v }));
                }}
                className="mt-1.5 h-[36px] w-full rounded-[5px] border px-2.5 font-mono text-[13px]"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>

            <label className="block text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              <span>Duration (minutes, 5–120)</span>
              <input
                type="number"
                min={5}
                max={120}
                value={custom.durationMinutes}
                onChange={(e) => {
                  const v = Math.max(5, Math.min(120, Number(e.target.value) || 5));
                  setCustom((p) => ({ ...p, durationMinutes: v }));
                }}
                className="mt-1.5 h-[36px] w-full rounded-[5px] border px-2.5 font-mono text-[13px]"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </label>

            <label className="block text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              <span>Practice track</span>
              <select
                value={custom.track}
                onChange={(e) =>
                  setCustom((p) => ({ ...p, track: e.target.value as CustomInterviewConfig['track'] }))
                }
                className="mt-1.5 h-[36px] w-full rounded-[5px] border px-2.5 text-[13px]"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="patterns">Interview patterns (200 Qs)</option>
                <option value="standard">Core SQL (72 Qs)</option>
                <option value="both">Both tracks (272 Qs)</option>
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div>
              <span className="block text-[12px] mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Difficulty
              </span>
              <div className="flex items-center gap-1.5">
                {(['Easy', 'Medium', 'Hard'] as const).map((d) => {
                  const on = custom.difficulties.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => handleToggleDifficulty(d)}
                      className="rounded-[4px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: on ? 'var(--accent-soft)' : 'var(--bg-app)',
                        borderColor: on ? 'var(--accent-border)' : 'var(--border)',
                        color: on ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-4 sm:pt-5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={custom.includeSolved}
                  onChange={(e) => setCustom((p) => ({ ...p, includeSolved: e.target.checked }))}
                />
                <span>Include solved</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={custom.prioritizeWeak}
                  onChange={(e) => setCustom((p) => ({ ...p, prioritizeWeak: e.target.checked }))}
                />
                <span>Prioritize weak topics</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={custom.randomizeOrder}
                  onChange={(e) => setCustom((p) => ({ ...p, randomizeOrder: e.target.checked }))}
                />
                <span>Randomize order</span>
              </label>
            </div>
          </div>

          {custom.track !== 'standard' && (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  Interview patterns ({custom.patternIds.length === 0 ? 'all 20 selected' : `${custom.patternIds.length} selected`})
                </span>
                {custom.patternIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCustom((p) => ({ ...p, patternIds: [] }))}
                    className="text-[11.5px] hover:underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Clear filter
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-[112px] overflow-y-auto pr-1">
                {SQL_PATTERNS.map((pat) => {
                  const on = custom.patternIds.includes(`pat-${pat.number}`);
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => handleTogglePattern(`pat-${pat.number}`)}
                      className="rounded-[4px] border px-2 py-1 text-[11.5px] cursor-pointer"
                      style={{
                        backgroundColor: on ? 'var(--accent-soft)' : 'var(--bg-app)',
                        borderColor: on ? 'var(--accent-border)' : 'var(--border)',
                        color: on ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {pat.number}. {pat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Rules, validation error & primary start CTA */}
      <div
        className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[6px] border p-4"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="max-w-[64ch] space-y-1 text-[12.5px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
          <p>
            <strong style={{ color: 'var(--text-primary)' }}>Session rules:</strong> Hints, solutions, SQL Coach, visualizer, and expected outputs stay hidden during the assessment. Drafts autosave locally inside IndexedDB and never overwrite practice queries.
          </p>
          <p>
            Each correct query earns 1 point (no partial credit). When time expires, all saved answers are frozen and evaluated once automatically. Local interview mode is designed for honest self-practice, not proctored testing.
          </p>
        </div>

        <button
          type="button"
          onClick={handleStart}
          disabled={!engineReady || !preview.ok}
          className="inline-flex h-[40px] shrink-0 items-center gap-2 rounded-[5px] px-4 text-[13.5px] font-semibold disabled:opacity-45 cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          <span>Start interview</span>
        </button>
      </div>

      {(!preview.ok || errorMsg) && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-[6px] border px-3.5 py-2.5 text-[13px]"
          style={{
            backgroundColor: 'var(--warn-soft)',
            borderColor: 'var(--warn-border)',
            color: 'var(--warn)',
          }}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg ?? (!preview.ok ? preview.error : '')}</span>
        </div>
      )}

      <p className="mt-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
        Scored interviews draw from {eligibleIds.size} verified-contract questions out of the 272-question SOZO Data Lab SQL library ({272 - eligibleIds.size} pending contract review remain excluded from all scored pools, including Custom).
      </p>
    </div>
  );
}
