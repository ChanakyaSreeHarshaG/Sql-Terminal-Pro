'use client';

import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  PlayCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { summarizeInterviewResults } from '@/lib/interview/scoring';
import type { InterviewQuestionResult, InterviewSession } from '@/lib/interview/types';

interface InterviewReportProps {
  session: InterviewSession;
  onReplay: (questionId?: string) => void;
  onPracticeWeak: (questionId: string) => void;
  onRetake: () => void;
  onStartAnother: () => void;
  onBackToHistory: () => void;
}

function fmtDur(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function StatusBadge({ status }: { status: InterviewQuestionResult['status'] }) {
  if (status === 'correct') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-mono text-[11px]" style={{ color: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}>
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Correct
      </span>
    );
  }
  if (status === 'incorrect') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-mono text-[11px]" style={{ color: 'var(--error)', backgroundColor: 'var(--error-soft)' }}>
        <XCircle className="h-3 w-3" aria-hidden="true" />
        Incorrect
      </span>
    );
  }
  if (status === 'execution_error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-mono text-[11px]" style={{ color: 'var(--warn)', backgroundColor: 'var(--warn-soft)' }}>
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        SQL error
      </span>
    );
  }
  if (status === 'evaluation_unavailable') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px]" style={{ color: 'var(--text-secondary)', borderColor: 'var(--border)' }}>
        Unavailable
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)', borderColor: 'var(--border-subtle)' }}>
      Unanswered
    </span>
  );
}

export default function InterviewReport({
  session,
  onReplay,
  onPracticeWeak,
  onRetake,
  onStartAnother,
  onBackToHistory,
}: InterviewReportProps) {
  const results = useMemo(() => session.results ?? [], [session.results]);
  const summary = useMemo(
    () => summarizeInterviewResults(results, session.elapsedSeconds),
    [results, session.elapsedSeconds]
  );

  const mistakeItems = results.filter((r) => r.status !== 'correct');

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToHistory}
          className="ide-icon-btn inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[13px] cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Interview history</span>
        </button>

        <span className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {session.status === 'expired' ? 'Auto-submitted on timeout' : session.status === 'abandoned' ? 'Abandoned session' : 'Completed'}
        </span>
      </div>

      {/* Hero Summary */}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-5 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
        <div>
          <p className="font-mono text-[12px] uppercase tracking-[0.06em]" style={{ color: 'var(--accent)' }}>
            {session.modeName}
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.025em] sm:text-[32px]" style={{ color: 'var(--text-primary)' }}>
            {summary.score} / {summary.totalQuestions} correct ({summary.percentage}%)
          </h1>
          <p className="mt-1 font-mono text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            Total time {fmtDur(session.elapsedSeconds)} · Avg {fmtDur(summary.avgTimeSeconds)} / question
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onReplay()}
            className="inline-flex h-[36px] items-center gap-1.5 rounded-[5px] px-3.5 text-[13px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            <span>Replay interview</span>
          </button>
          <button
            type="button"
            onClick={onRetake}
            className="ide-icon-btn inline-flex h-[36px] items-center gap-1.5 rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retake</span>
          </button>
          <button
            type="button"
            onClick={onStartAnother}
            className="ide-icon-btn inline-flex h-[36px] items-center rounded-[5px] border px-3 text-[13px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            New interview
          </button>
        </div>
      </div>

      {/* Outcome Counters */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Correct', value: summary.correctCount, color: 'var(--accent)' },
          { label: 'Incorrect', value: summary.incorrectCount, color: 'var(--error)' },
          { label: 'Unanswered', value: summary.unansweredCount, color: 'var(--text-muted)' },
          { label: 'SQL errors', value: summary.errorCount, color: 'var(--warn)' },
          { label: 'Unavailable', value: summary.unavailableCount, color: 'var(--text-secondary)' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-[6px] border p-3"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {item.label}
            </p>
            <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums" style={{ color: item.color }}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Evidence-only insights */}
      {summary.insights.length > 0 && (
        <section className="mt-5 rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
          <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Session observations
          </h2>
          <ul className="mt-2 space-y-1 text-[13px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
            {summary.insights.map((line, i) => (
              <li key={i}>• {line}</li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            Scoring: 1 point per exact output match, 0 points otherwise. No partial credit or hidden weights.
          </p>
        </section>
      )}

      {/* Difficulty & Concept Breakdown */}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <section className="rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
          <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            By difficulty
          </h2>
          <div className="mt-3 space-y-2.5">
            {summary.byDifficulty.map((d) => (
              <div key={d.difficulty} className="space-y-1">
                <div className="flex justify-between font-mono text-[12px]">
                  <span style={{ color: 'var(--text-primary)' }}>{d.difficulty}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>{d.correct} / {d.total}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="h-full" style={{ width: `${(d.correct / d.total) * 100}%`, backgroundColor: 'var(--accent)' }} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
          <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            By concept
          </h2>
          <div className="mt-3 space-y-2">
            {summary.byConcept.map((c) => (
              <div key={c.concept} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="truncate" style={{ color: 'var(--text-primary)' }}>{c.concept}</span>
                <span className="shrink-0 font-mono text-[12px] tabular-nums" style={{ color: c.correct === c.total ? 'var(--accent)' : 'var(--warn)' }}>
                  {c.correct} / {c.total}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Question-by-Question Review Table */}
      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Question results
          </h2>
          {mistakeItems.length > 0 && (
            <button
              type="button"
              onClick={() => onReplay(mistakeItems[0].questionId)}
              className="text-[12.5px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Review mistakes ({mistakeItems.length}) →
            </button>
          )}
        </div>

        <div className="space-y-2">
          {results.map((r, i) => (
            <div
              key={r.questionId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border p-3.5"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    {String(i + 1).padStart(2, '0')} · {r.difficulty}
                  </span>
                  <StatusBadge status={r.status} />
                  {r.flagged && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px]" style={{ color: 'var(--warn)' }}>
                      <Flag className="h-3 w-3" aria-hidden="true" />
                      Flagged
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  {r.title}
                </p>
                <p className="mt-0.5 flex items-center gap-2 font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>{fmtDur(r.timeSpentSeconds)}</span>
                  <span>·</span>
                  <span>{r.attemptCount} run{r.attemptCount === 1 ? '' : 's'}</span>
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onReplay(r.questionId)}
                  className="ide-icon-btn rounded-[4px] border px-2.5 py-1.5 text-[12px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  Replay
                </button>
                {r.status !== 'correct' && (
                  <button
                    type="button"
                    onClick={() => onPracticeWeak(r.questionId)}
                    className="ide-icon-btn rounded-[4px] border px-2.5 py-1.5 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                  >
                    Practise
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
