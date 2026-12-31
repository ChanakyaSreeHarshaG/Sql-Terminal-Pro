'use client';

import React, { useMemo } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import pyLessonsRaw from '@/data/learn/python/lessons.json';
import sqlLessonsRaw from '@/data/learn/sql/lessons.json';
import { loadLearnProgress } from '@/lib/learn/storage';
import type { LearnLessonSpec, LearnTech } from '@/lib/learn/types';

const PY_LESSONS = pyLessonsRaw as unknown as LearnLessonSpec[];
const SQL_LESSONS = sqlLessonsRaw as unknown as LearnLessonSpec[];

interface LearnProgressSectionProps {
  onOpenLearn: (tech: LearnTech) => void;
}

export default function LearnProgressSection({ onOpenLearn }: LearnProgressSectionProps) {
  const store = useMemo(() => loadLearnProgress(), []);
  const completed = useMemo(() => new Set(store.completedIds), [store.completedIds]);

  const pyTotal = 150;
  const sqlTotal = 100;
  const pyDone = PY_LESSONS.flatMap((l) => l.exerciseIds).filter((id) => completed.has(id)).length;
  const sqlDone = SQL_LESSONS.flatMap((l) => l.exerciseIds).filter((id) => completed.has(id)).length;

  return (
    <section
      className="rounded-[6px] border p-4 space-y-3"
      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            Beginner Learn Tracks
          </h2>
        </div>
        <span className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          {pyDone + sqlDone} / {pyTotal + sqlTotal} beginner exercises
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          { tech: 'python' as const, label: 'Learn Python', done: pyDone, total: pyTotal, lessons: PY_LESSONS.length },
          { tech: 'sql' as const, label: 'Learn SQL', done: sqlDone, total: sqlTotal, lessons: SQL_LESSONS.length },
        ].map((row) => (
          <div
            key={row.tech}
            className="flex flex-col justify-between gap-2 rounded-[5px] border p-3"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                {row.label}
              </span>
              <span className="font-mono text-[12px] tabular-nums" style={{ color: 'var(--accent)' }}>
                {row.done} / {row.total}
              </span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="h-full"
                style={{ width: `${Math.round((row.done / row.total) * 100)}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
            <div className="flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>{row.lessons} structured lessons</span>
              <button
                type="button"
                onClick={() => onOpenLearn(row.tech)}
                className="inline-flex items-center gap-1 font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <span>Open</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
