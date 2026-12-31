'use client';

import React, { useMemo } from 'react';
import questionsRaw from '@/data/python/questions.json';
import { loadPythonLearningStore } from '@/lib/python/learningStore';
import { PY_SOLVED_KEY, loadPythonStringSet } from '@/lib/python/storage';
import type { PythonQuestion } from '@/lib/python/types';

const PYTHON_QUESTIONS = questionsRaw as PythonQuestion[];

interface PythonProgressSectionProps {
  onOpenPythonLab?: () => void;
}

export default function PythonProgressSection({ onOpenPythonLab }: PythonProgressSectionProps) {
  const stats = useMemo(() => {
    const solved = loadPythonStringSet(PY_SOLVED_KEY);
    const store = loadPythonLearningStore();
    const tracks = ['Fundamentals', 'Interview patterns', 'Data engineering'].map((t) => {
      const pool = PYTHON_QUESTIONS.filter((q) => q.track === t);
      const done = pool.filter((q) => solved.has(q.id)).length;
      return { track: t, done, total: pool.length };
    });

    const weakTopics = Object.values(store.questionMeta)
      .filter((m) => !m.mistakeResolved && m.lastMistakeTitle)
      .slice(0, 6)
      .map((m) => {
        const q = PYTHON_QUESTIONS.find((x) => x.id === m.questionId);
        return {
          id: m.questionId,
          title: q?.title ?? m.questionId,
          mistake: m.lastMistakeTitle ?? 'Needs review',
        };
      });

    const accuracy =
      store.totalAttempts > 0 ? Math.round((store.totalCorrect / store.totalAttempts) * 100) : null;

    return {
      solvedCount: solved.size,
      totalQuestions: PYTHON_QUESTIONS.length,
      tracks,
      attempts: store.totalAttempts,
      accuracy,
      weakTopics,
    };
  }, []);

  return (
    <section
      aria-label="Python progress summary"
      className="rounded-[6px] border p-5 space-y-4"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Python curriculum progress
          </h2>
          <p className="mt-0.5 font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {stats.solvedCount} / {stats.totalQuestions} solved · {stats.attempts} check attempts
            {stats.accuracy !== null ? ` · ${stats.accuracy}% accuracy` : ''}
          </p>
        </div>
        {onOpenPythonLab && (
          <button
            type="button"
            onClick={onOpenPythonLab}
            className="rounded-[5px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            Open Python Lab
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.tracks.map((t) => {
          const pct = t.total > 0 ? Math.round((t.done / t.total) * 100) : 0;
          return (
            <div
              key={t.track}
              className="rounded-[5px] border p-3.5"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {t.track}
                </span>
                <span className="font-mono text-[11.5px]" style={{ color: 'var(--accent)' }}>
                  {t.done} / {t.total}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }} />
              </div>
            </div>
          );
        })}
      </div>

      {stats.weakTopics.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.04em]" style={{ color: 'var(--text-muted)' }}>
            Recent unresolved Python mistakes
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {stats.weakTopics.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 rounded-[4px] border px-3 py-2 text-[12px]"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
              >
                <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>{w.title}</span>
                <span className="shrink-0 font-mono text-[10.5px]" style={{ color: 'var(--warn)' }}>{w.mistake}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
