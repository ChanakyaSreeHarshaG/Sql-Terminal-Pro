'use client';

import React, { useMemo } from 'react';
import questionsRaw from '@/data/pandas/questions.json';
import { PD_SOLVED_KEY, loadPdLearningStore, loadPdStringSet } from '@/lib/pandas/storage';
import type { PandasQuestion } from '@/lib/pandas/types';

const PANDAS_QUESTIONS = questionsRaw as unknown as PandasQuestion[];

export default function PandasProgressSection({ onOpenPandasLab }: { onOpenPandasLab?: () => void }) {
  const stats = useMemo(() => {
    const solved = loadPdStringSet(PD_SOLVED_KEY);
    const store = loadPdLearningStore();
    const topics = Array.from(new Set(PANDAS_QUESTIONS.map((q) => q.topic))).map((topic) => {
      const pool = PANDAS_QUESTIONS.filter((q) => q.topic === topic);
      return { topic, done: pool.filter((q) => solved.has(q.id)).length, total: pool.length };
    });
    const accuracy = store.totalAttempts > 0 ? Math.round((store.totalCorrect / store.totalAttempts) * 100) : null;
    return { solvedCount: solved.size, total: PANDAS_QUESTIONS.length, attempts: store.totalAttempts, accuracy, topics };
  }, []);

  return (
    <section aria-label="Pandas progress summary" className="rounded-[6px] border p-5 space-y-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">Pandas Lab progress</h2>
          <p className="mt-0.5 font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {stats.solvedCount} / {stats.total} solved · {stats.attempts} check attempts
            {stats.accuracy !== null ? ` · ${stats.accuracy}% accuracy` : ''}
          </p>
        </div>
        {onOpenPandasLab && (
          <button type="button" onClick={onOpenPandasLab} className="rounded-[5px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer" style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
            Open Pandas Lab
          </button>
        )}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {stats.topics.map((t) => (
          <div key={t.topic} className="rounded-[5px] border p-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="truncate font-medium">{t.topic}</span>
              <span className="shrink-0 font-mono" style={{ color: 'var(--accent)' }}>{t.done}/{t.total}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div className="h-full" style={{ width: `${Math.round((t.done / Math.max(1, t.total)) * 100)}%`, backgroundColor: 'var(--accent)' }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
