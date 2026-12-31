'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, Circle } from 'lucide-react';
import type { LearnLessonSpec, LearnProgressV1, LearnTech } from '@/lib/learn/types';
import { CURRICULUM_COUNTS, formatProgressPct, formatProgressWidth } from '@/lib/learn/format';

interface StageDef {
  id: string;
  title: string;
  summary: string;
  lessonIds: string[];
}

const PYTHON_STAGES: StageDef[] = [
  { id: 'py-s1', title: 'Stage 1 — Getting Started', summary: 'Print output, variables, data types, user input, conversion and math.', lessonIds: ['py-l01', 'py-l02', 'py-l03', 'py-l04', 'py-l05', 'py-l06'] },
  { id: 'py-s2', title: 'Stage 2 — Decision Making', summary: 'Comparisons, boolean logic, if/elif/else and nested conditions.', lessonIds: ['py-l07', 'py-l08', 'py-l09'] },
  { id: 'py-s3', title: 'Stage 3 — Repetition', summary: 'for loops, while loops, break/continue/pass and nested loops.', lessonIds: ['py-l10', 'py-l11', 'py-l12', 'py-l13'] },
  { id: 'py-s4', title: 'Stage 4 — Working with Data', summary: 'Strings, lists, tuples, sets and dictionaries.', lessonIds: ['py-l14', 'py-l15', 'py-l16', 'py-l17'] },
  { id: 'py-s5', title: 'Stage 5 — Writing Reusable Programs', summary: 'Functions, return values, scope, mutability and list comprehensions.', lessonIds: ['py-l18', 'py-l19', 'py-l20'] },
  { id: 'py-s6', title: 'Stage 6 — Practical Python', summary: 'Exception handling and isolated file reading/writing.', lessonIds: ['py-l21', 'py-l22'] },
];

const SQL_STAGES: StageDef[] = [
  { id: 'sql-s1', title: 'Stage 1 — Foundations', summary: 'Databases, tables, rows, SELECT columns, aliases and DISTINCT.', lessonIds: ['sql-l01', 'sql-l02', 'sql-l03', 'sql-l04'] },
  { id: 'sql-s2', title: 'Stage 2 — Filtering Rows', summary: 'WHERE, AND/OR/NOT, IN/BETWEEN/LIKE and NULL handling.', lessonIds: ['sql-l05', 'sql-l06', 'sql-l07', 'sql-l08'] },
  { id: 'sql-s3', title: 'Stage 3 — Sorting & Summarizing', summary: 'ORDER BY, LIMIT, aggregate functions, GROUP BY and HAVING.', lessonIds: ['sql-l09', 'sql-l10', 'sql-l11', 'sql-l12'] },
  { id: 'sql-s4', title: 'Stage 4 — Combining Tables', summary: 'Primary/foreign keys, INNER JOIN, LEFT JOIN and multi-table JOINs.', lessonIds: ['sql-l13', 'sql-l14', 'sql-l15'] },
  { id: 'sql-s5', title: 'Stage 5 — Advanced Queries', summary: 'CASE expressions, subqueries, CTEs and window functions.', lessonIds: ['sql-l16', 'sql-l17', 'sql-l18', 'sql-l19'] },
  { id: 'sql-s6', title: 'Stage 6 — Business Analysis', summary: 'Combine filtering, joins, grouping and CASE on realistic KPIs.', lessonIds: ['sql-l20'] },
];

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
  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds]);
  const allExerciseIds = useMemo(() => lessons.flatMap((l) => l.exerciseIds), [lessons]);
  const totalDone = useMemo(
    () => allExerciseIds.filter((id) => completedSet.has(id)).length,
    [allExerciseIds, completedSet]
  );

  const stageDefs = tech === 'python' ? PYTHON_STAGES : SQL_STAGES;
  const lessonMap = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);

  const recommended = useMemo(
    () => lessons.find((l) => l.exerciseIds.some((id) => !completedSet.has(id))) ?? lessons[0],
    [lessons, completedSet]
  );

  // Default all stages expanded so learners see the full progression immediately
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleStage = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const meta = CURRICULUM_COUNTS[tech];

  return (
    <div
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-[880px] space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">
              Learn {tech === 'python' ? 'Python' : 'SQL'} from zero
            </h1>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {meta.lessons} beginner lessons · {meta.learnExercises} guided exercises ·{' '}
              {tech === 'python' ? 'Write programs that take input and display results' : 'Readable HR & orders SQLite tables'}
            </p>
          </div>
          <div
            role="group"
            aria-label="Choose learning track"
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

        {/* Summary & Resume Row */}
        <div
          className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border p-4 sm:p-5"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Overall progress
            </div>
            <div className="flex items-baseline gap-2.5 font-mono">
              <span className="text-[15px] font-semibold tabular-nums">
                {totalDone} / {allExerciseIds.length} exercises
              </span>
              <span className="text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>
                {formatProgressPct(totalDone, allExerciseIds.length)}
              </span>
            </div>
            <div className="h-[4px] w-52 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${formatProgressWidth(totalDone, allExerciseIds.length)}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          </div>

          {recommended && (
            <button
              type="button"
              onClick={() => onSelectLesson(recommended.id)}
              className="inline-flex h-9 items-center gap-2 rounded-[6px] px-4 text-[13px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <span>{totalDone === 0 ? 'Start Lesson 1' : `Resume: ${recommended.title}`}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* 6 Collapsible Learning Stages */}
        <div className="space-y-3.5">
          {stageDefs.map((stage) => {
            const stageLessons = stage.lessonIds
              .map((id) => lessonMap.get(id))
              .filter((x): x is LearnLessonSpec => Boolean(x));
            const stExIds = stageLessons.flatMap((l) => l.exerciseIds);
            const stDone = stExIds.filter((id) => completedSet.has(id)).length;
            const isOpen = !collapsed.has(stage.id);
            const stAllDone = stDone === stExIds.length && stExIds.length > 0;
            const containsCurrent = stageLessons.some((l) => l.id === recommended?.id);

            return (
              <section
                key={stage.id}
                className="overflow-hidden rounded-[8px] border"
                style={{ borderColor: containsCurrent ? 'var(--accent-border)' : 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleStage(stage.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {stage.title}
                        </h2>
                        {containsCurrent && !stAllDone && (
                          <span
                            className="rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            Current
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {stage.summary}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="hidden sm:inline font-mono text-[11px] tabular-nums" style={{ color: stAllDone ? 'var(--accent)' : 'var(--text-secondary)' }}>
                      {stDone}/{stExIds.length} · {formatProgressPct(stDone, stExIds.length)}
                    </span>
                    <div className="hidden md:block h-[4px] w-16 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                      <div className="h-full" style={{ width: `${formatProgressWidth(stDone, stExIds.length)}%`, backgroundColor: 'var(--accent)' }} />
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="space-y-2 border-t px-4 py-3 pl-9 relative" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                    <div
                      aria-hidden="true"
                      className="absolute bottom-5 left-[23px] top-5 w-px"
                      style={{ backgroundColor: 'var(--border)' }}
                    />
                    {stageLessons.map((les) => {
                      const done = les.exerciseIds.filter((id) => completedSet.has(id)).length;
                      const allDone = done === les.exerciseIds.length && les.exerciseIds.length > 0;
                      const isCurrent = recommended?.id === les.id;
                      return (
                        <button
                          key={les.id}
                          type="button"
                          onClick={() => onSelectLesson(les.id)}
                          className="relative flex w-full items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                          style={{
                            borderColor: isCurrent ? 'var(--accent)' : 'var(--border)',
                            backgroundColor: 'var(--bg-panel)',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute -left-[21px] flex h-4 w-4 items-center justify-center rounded-full border"
                            style={{
                              borderColor: allDone || isCurrent ? 'var(--accent)' : 'var(--border)',
                              backgroundColor: allDone ? 'var(--accent)' : 'var(--bg-app)',
                              color: allDone ? 'var(--on-accent)' : 'var(--text-muted)',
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
                            <p className="mt-0.5 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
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
                )}
              </section>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[12px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
          <span>All lessons stay unlocked — learn in sequence or jump straight to any topic.</span>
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
