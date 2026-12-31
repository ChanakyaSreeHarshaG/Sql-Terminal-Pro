'use client';

import React from 'react';
import { ArrowRight, Check, Circle } from 'lucide-react';
import type { LearnLessonSpec, LearnProgressV1, LearnTech } from '@/lib/learn/types';

interface LearnRoadmapProps {
  tech: LearnTech;
  lessons: LearnLessonSpec[];
  progress: LearnProgressV1;
  onSelectLesson: (lessonId: string) => void;
  onSwitchTech: (tech: LearnTech) => void;
  onOpenPractice: () => void;
}

export default function LearnRoadmap({
  tech,
  lessons,
  progress,
  onSelectLesson,
  onSwitchTech,
  onOpenPractice,
}: LearnRoadmapProps) {
  const completedSet = new Set(progress.completedIds);
  const allExerciseIds = lessons.flatMap((l) => l.exerciseIds);
  const totalDone = allExerciseIds.filter((id) => completedSet.has(id)).length;

  // Group sequentially while preserving exact order
  const groups: Array<{ name: string; items: LearnLessonSpec[] }> = [];
  for (const les of lessons) {
    const last = groups[groups.length - 1];
    if (last && last.name === les.moduleGroup) last.items.push(les);
    else groups.push({ name: les.moduleGroup, items: [les] });
  }

  const recommended =
    lessons.find((l) => l.exerciseIds.some((id) => !completedSet.has(id))) ?? lessons[0];

  return (
    <div
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-6"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-[820px] space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight">
              Learn {tech === 'python' ? 'Python' : 'SQL'} from zero
            </h1>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {tech === 'python'
                ? '22 structured lessons · 150 beginner exercises · Real stdin/stdout Program Mode'
                : '20 structured lessons · 100 beginner SQL queries · Small readable HR & orders tables'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Choose beginner track"
              className="flex rounded-[5px] border p-0.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
            >
              {(['python', 'sql'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tech === t}
                  onClick={() => onSwitchTech(t)}
                  className="rounded-[3px] px-3 py-1 text-[12px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: tech === t ? 'var(--bg-elevated)' : 'transparent',
                    color: tech === t ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t === 'python' ? 'Python' : 'SQL'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Summary Row (no XP, coins, confetti, or fake streaks) */}
        <div
          className="flex flex-wrap items-center justify-between gap-4 rounded-[6px] border p-4"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Overall progress
            </div>
            <div className="font-mono text-[15px] font-semibold tabular-nums">
              {totalDone} / {allExerciseIds.length} exercises completed
            </div>
            <div className="h-[4px] w-48 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="h-full"
                style={{
                  width: `${Math.round((totalDone / Math.max(1, allExerciseIds.length)) * 100)}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          </div>

          {recommended && (
            <button
              type="button"
              onClick={() => onSelectLesson(recommended.id)}
              className="inline-flex h-9 items-center gap-2 rounded-[5px] px-4 text-[13px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              <span>{totalDone === 0 ? 'Start Lesson 1' : `Continue: ${recommended.title}`}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Compact Vertical Learning Path */}
        <div className="space-y-5">
          {groups.map((grp) => (
            <section key={grp.name} className="space-y-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                {grp.name}
              </h2>
              <div className="relative space-y-2 pl-5">
                <div
                  aria-hidden="true"
                  className="absolute bottom-3 left-[7px] top-3 w-px"
                  style={{ backgroundColor: 'var(--border)' }}
                />
                {grp.items.map((les) => {
                  const done = les.exerciseIds.filter((id) => completedSet.has(id)).length;
                  const allDone = done === les.exerciseIds.length && les.exerciseIds.length > 0;
                  const isCurrent = recommended?.id === les.id;
                  return (
                    <button
                      key={les.id}
                      type="button"
                      onClick={() => onSelectLesson(les.id)}
                      className="group relative flex w-full items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                      style={{
                        borderColor: isCurrent ? 'var(--accent)' : 'var(--border)',
                        backgroundColor: 'var(--bg-panel)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -left-5 flex h-4 w-4 items-center justify-center rounded-full border"
                        style={{
                          borderColor: allDone || isCurrent ? 'var(--accent)' : 'var(--border)',
                          backgroundColor: allDone ? 'var(--accent)' : 'var(--bg-app)',
                          color: allDone ? 'var(--accent-ink)' : 'var(--text-muted)',
                        }}
                      >
                        {allDone ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : <Circle className="h-2 w-2" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          <span className="mr-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {String(les.order).padStart(2, '0')}
                          </span>
                          {les.title}
                        </div>
                        <p className="truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          {les.whatIsIt}
                        </p>
                      </div>
                      <span
                        className="shrink-0 font-mono text-[11.5px] tabular-nums"
                        style={{ color: allDone ? 'var(--accent)' : 'var(--text-secondary)' }}
                      >
                        {done}/{les.exerciseIds.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between border-t pt-4 text-[12px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
          <span>All lessons stay unlocked so you can jump to any topic freely.</span>
          <button
            type="button"
            onClick={onOpenPractice}
            className="font-medium underline-offset-4 hover:underline cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Jump to Practice →
          </button>
        </div>
      </div>
    </div>
  );
}
