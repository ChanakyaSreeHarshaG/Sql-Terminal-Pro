'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  PlayCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { INTERVIEW_PRESETS, type InterviewModeId, type InterviewSession } from '@/lib/interview/types';

interface InterviewHistoryProps {
  sessions: InterviewSession[];
  onBackToSetup: () => void;
  onViewReport: (session: InterviewSession) => void;
  onReplay: (session: InterviewSession, questionId?: string) => void;
  onRetake: (session: InterviewSession) => void;
  onDelete: (id: string) => void;
}

export default function InterviewHistory({
  sessions,
  onBackToSetup,
  onViewReport,
  onReplay,
  onRetake,
  onDelete,
}: InterviewHistoryProps) {
  const [modeFilter, setModeFilter] = useState<'all' | InterviewModeId>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = sessions.filter((s) => modeFilter === 'all' || s.modeId === modeFilter);
    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? b.startedAt.localeCompare(a.startedAt)
        : a.startedAt.localeCompare(b.startedAt)
    );
  }, [sessions, modeFilter, sortOrder]);

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div>
          <button
            type="button"
            onClick={onBackToSetup}
            className="ide-icon-btn -ml-1.5 mb-2 inline-flex items-center gap-1.5 rounded-[4px] px-1.5 py-1 text-[12.5px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mock interviews</span>
          </button>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] sm:text-[26px]" style={{ color: 'var(--text-primary)' }}>
            Interview history
          </h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Sessions are stored strictly on this device inside IndexedDB. Compare scores only across equivalent interview modes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter history by interview mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | InterviewModeId)}
            className="h-[34px] rounded-[5px] border px-2.5 text-[12.5px]"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <option value="all">All modes</option>
            {INTERVIEW_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>

          <select
            aria-label="Sort interview history"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="h-[34px] rounded-[5px] border px-2.5 text-[12.5px]"
            style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          className="mt-6 rounded-[6px] border p-10 text-center"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <Clock className="mx-auto h-6 w-6 opacity-50" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <h2 className="mt-3 text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            No interview sessions yet
          </h2>
          <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Complete a timed mock interview to review your score, attempt diffs, and replay timeline here.
          </p>
          <button
            type="button"
            onClick={onBackToSetup}
            className="mt-5 inline-flex h-[36px] items-center rounded-[5px] px-4 text-[13px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            Start an interview
          </button>
        </div>
      ) : (
        <div className="mt-5 space-y-2.5">
          {filtered.map((s) => {
            const firstMistake = s.results?.find((r) => r.status !== 'correct');
            const dateStr = new Date(s.startedAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            const isCompleted = s.status === 'completed' || s.status === 'expired';
            return (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[6px] border p-4"
                style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {s.modeName}
                    </span>
                    <span
                      className="rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] uppercase"
                      style={{
                        backgroundColor: isCompleted ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        color: isCompleted ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      {s.status}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {dateStr} · {s.totalQuestions} Qs · {s.durationMinutes} min
                    {isCompleted && typeof s.score === 'number'
                      ? ` · Score ${s.score}/${s.totalQuestions} (${s.percentage ?? 0}%)`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isCompleted && (
                    <>
                      <button
                        type="button"
                        onClick={() => onViewReport(s)}
                        className="ide-icon-btn h-[32px] rounded-[4px] border px-2.5 text-[12px] font-medium cursor-pointer"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        onClick={() => onReplay(s)}
                        className="ide-icon-btn inline-flex h-[32px] items-center gap-1 rounded-[4px] border px-2.5 text-[12px] font-medium cursor-pointer"
                        style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                      >
                        <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Replay</span>
                      </button>
                      {firstMistake && (
                        <button
                          type="button"
                          onClick={() => onReplay(s, firstMistake.questionId)}
                          className="ide-icon-btn hidden sm:inline-flex h-[32px] items-center rounded-[4px] border px-2.5 text-[12px] cursor-pointer"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                        >
                          Review mistakes
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onRetake(s)}
                    className="ide-icon-btn inline-flex h-[32px] items-center gap-1 rounded-[4px] border px-2.5 text-[12px] cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                    title="Start a new retake keeping this session unchanged"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Retake</span>
                  </button>

                  {confirmDeleteId === s.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(s.id);
                        setConfirmDeleteId(null);
                      }}
                      className="h-[32px] rounded-[4px] border px-2.5 text-[12px] font-medium cursor-pointer"
                      style={{ borderColor: 'var(--error-border)', backgroundColor: 'var(--error-soft)', color: 'var(--error)' }}
                    >
                      Confirm delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete ${s.modeName} session`}
                      onClick={() => setConfirmDeleteId(s.id)}
                      className="ide-icon-btn grid h-[32px] w-[32px] place-items-center rounded-[4px] border cursor-pointer"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
