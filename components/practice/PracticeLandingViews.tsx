'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronRight,
  Code2,
  Database,
  Layers,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  PANDAS_TOPICS,
  SQL_PATTERN_SLUGS,
  getDifficultyBreakdown,
  getExercisesByTrack,
} from '@/lib/curriculum/registry';
import { formatProgressPct, formatProgressWidth } from '@/lib/learn/format';

function useSolvedSet(key: string): Set<string> {
  const [set, setSet] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) queueMicrotask(() => setSet(new Set(JSON.parse(raw))));
    } catch { /* noop */ }
  }, [key]);
  return set;
}

export function SqlPracticeLanding() {
  const solved = useSolvedSet('sql_terminal_solved_ids');
  const coreItems = useMemo(() => getExercisesByTrack('sql', 'standard'), []);
  const patItems = useMemo(() => getExercisesByTrack('sql', 'patterns'), []);
  const coreDiff = getDifficultyBreakdown(coreItems);
  const patDiff = getDifficultyBreakdown(patItems);
  const coreDone = coreItems.filter((e) => solved.has(e.id)).length;
  const patDone = patItems.filter((e) => solved.has(e.id)).length;

  const coreResume = coreItems.find((e) => !solved.has(e.id)) ?? coreItems[0];
  const patResume = patItems.find((e) => !solved.has(e.id)) ?? patItems[0];

  const cards = [
    {
      id: 'core',
      icon: Database,
      title: 'Core SQL Practice',
      badge: `${coreDiff.total} exercises`,
      desc: 'Strengthen your SQL fundamentals through independent, topic-based challenges using realistic datasets.',
      diff: `${coreDiff.easy} Easy · ${coreDiff.medium} Medium · ${coreDiff.hard} Hard`,
      done: coreDone,
      total: coreDiff.total,
      exploreHref: '/sql/practice/standard',
      exploreLabel: 'Explore topics',
      resumeHref: coreResume?.href,
      resumeLabel: coreDone > 0 ? 'Resume' : 'Start Core SQL',
    },
    {
      id: 'patterns',
      icon: Layers,
      title: 'Interview Patterns',
      badge: `${SQL_PATTERN_SLUGS.length} patterns · ${patDiff.total} exercises`,
      desc: 'Develop advanced problem-solving skills through recurring SQL interview patterns and analytical challenges.',
      diff: `${patDiff.easy} Easy · ${patDiff.medium} Medium · ${patDiff.hard} Hard`,
      done: patDone,
      total: patDiff.total,
      exploreHref: '/sql/practice/patterns',
      exploreLabel: 'Explore patterns',
      resumeHref: patResume?.href,
      resumeLabel: patDone > 0 ? 'Resume' : 'Start Patterns',
    },
  ];

  return (
    <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1040px] space-y-8 px-4 py-8 sm:px-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
        <Link href="/" className="hover:underline">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href="/sql" className="hover:underline">SQL</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>Practice</span>
      </nav>

      <header className="space-y-1.5">
        <h1 className="text-[28px] font-semibold tracking-[-0.025em]">SQL Practice</h1>
        <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Choose how you want to strengthen your SQL skills.
        </p>
        <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
          New to SQL? Start with{' '}
          <Link href="/sql/learn" className="underline underline-offset-2" style={{ color: 'var(--accent)' }}>
            guided Learn lessons
          </Link>
          . Build independence in Core SQL, or drill multi-step query thinking in Interview Patterns.
        </p>
      </header>

      <section aria-label="SQL practice tracks" className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.id}
              className="flex flex-col justify-between gap-6 rounded-[10px] border p-6"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[8px]" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    {c.badge}
                  </span>
                </div>
                <h2 className="text-[20px] font-semibold">{c.title}</h2>
                <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {c.desc}
                </p>
                <p className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {c.diff}
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[11.5px] tabular-nums">
                    <span style={{ color: 'var(--text-secondary)' }}>{c.done} / {c.total} solved</span>
                    <span style={{ color: 'var(--accent)' }}>{formatProgressPct(c.done, c.total)}</span>
                  </div>
                  <div className="h-[5px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                    <div className="h-full" style={{ width: `${formatProgressWidth(c.done, c.total)}%`, backgroundColor: 'var(--accent)' }} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={c.exploreHref}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-4 text-[13px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                  >
                    <span>{c.exploreLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  {c.resumeHref && (
                    <Link
                      href={c.resumeHref}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border px-3.5 text-[13px] font-medium"
                      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
                    >
                      <span>{c.resumeLabel}</span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>
      </div>
    </main>
  );
}

export function PythonPracticeLanding() {
  const solved = useSolvedSet('sozo_python_solved_v1');
  const tracks = useMemo(() => ([
    {
      id: 'fundamentals',
      icon: Terminal,
      title: 'Python Fundamentals',
      desc: 'Syntax, conditions, loops, strings, lists, dictionaries, functions and independent logic building.',
      items: getExercisesByTrack('python', 'fundamentals'),
      href: '/python/practice/fundamentals',
    },
    {
      id: 'interview-patterns',
      icon: Layers,
      title: 'Interview Patterns',
      desc: 'Problem-solving techniques, algorithms, common interview patterns and efficient approaches.',
      items: getExercisesByTrack('python', 'interview-patterns'),
      href: '/python/practice/interview-patterns',
    },
    {
      id: 'data-engineering',
      icon: Wrench,
      title: 'Data Engineering',
      desc: 'Files, CSV, JSON, transformations, validation, pipelines, data quality and practical business problems.',
      items: getExercisesByTrack('python', 'data-engineering'),
      href: '/python/practice/data-engineering',
    },
  ]), []);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-8 sm:px-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
        <Link href="/" className="hover:underline">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href="/python" className="hover:underline">Python</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>Practice</span>
      </nav>

      <header className="space-y-1.5">
        <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Python Practice</h1>
        <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Choose a focused Python track to build fluency, algorithmic reasoning, or data engineering pipelines.
        </p>
      </header>

      <section aria-label="Python practice tracks" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {tracks.map((t) => {
          const Icon = t.icon;
          const diff = getDifficultyBreakdown(t.items);
          const done = t.items.filter((e) => solved.has(e.id)).length;
          const resume = t.items.find((e) => !solved.has(e.id)) ?? t.items[0];
          return (
            <div
              key={t.id}
              className="flex flex-col justify-between gap-5 rounded-[10px] border p-5"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-[7px]" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    {diff.total} exercises
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold">{t.title}</h2>
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{t.desc}</p>
                <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {diff.easy} Easy · {diff.medium} Medium · {diff.hard} Hard
                </p>
              </div>

              <div className="space-y-3.5">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px] tabular-nums">
                    <span style={{ color: 'var(--text-secondary)' }}>{done} / {diff.total} solved</span>
                    <span style={{ color: 'var(--accent)' }}>{formatProgressPct(done, diff.total)}</span>
                  </div>
                  <div className="h-[4px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                    <div className="h-full" style={{ width: `${formatProgressWidth(done, diff.total)}%`, backgroundColor: 'var(--accent)' }} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={t.href}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-3.5 text-[12.5px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                  >
                    <span>Open library</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  {resume && (
                    <Link
                      href={resume.href}
                      className="inline-flex h-9 items-center rounded-[6px] border px-3 text-[12.5px] font-medium"
                      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
                    >
                      {done > 0 ? 'Resume' : 'Start'}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>
      </div>
    </main>
  );
}

export function PandasPracticeLanding() {
  const solved = useSolvedSet('sozo_pandas_solved_v1');
  const [search, setSearch] = useState('');
  const allPandas = useMemo(() => getExercisesByTrack('pandas', 'pandas'), []);
  const totalDone = allPandas.filter((e) => solved.has(e.id)).length;

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PANDAS_TOPICS;
    return PANDAS_TOPICS.filter((t) => t.name.toLowerCase().includes(q));
  }, [search]);

  const resume = allPandas.find((e) => !solved.has(e.id)) ?? allPandas[0];

  return (
    <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1080px] space-y-6 px-4 py-8 sm:px-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
        <Link href="/" className="hover:underline">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href="/pandas" className="hover:underline">Pandas</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>Practice</span>
      </nav>

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Pandas Practice</h1>
          <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            {allPandas.length} DataFrame challenges across {PANDAS_TOPICS.length} focused topics · {totalDone} / {allPandas.length} solved.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter topics…"
              aria-label="Filter Pandas topics"
              className="h-9 rounded-[6px] border pl-8 pr-3 text-[13px]"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            />
          </div>
          {resume && (
            <Link
              href={resume.href}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-4 text-[13px] font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <span>{totalDone > 0 ? 'Resume' : 'Start Practice'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </header>

      <section aria-label="Pandas topics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTopics.map((topic) => {
          const items = allPandas.filter((e) => e.topicSlug === topic.slug);
          const done = items.filter((e) => solved.has(e.id)).length;
          return (
            <Link
              key={topic.slug}
              href={topic.href}
              className="group flex flex-col justify-between gap-4 rounded-[9px] border p-5 transition-colors hover:border-[var(--accent)]"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Code2 className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {topic.count} exercises
                  </span>
                </div>
                <h2 className="text-[16px] font-semibold">{topic.name}</h2>
                <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {topic.easy} Easy · {topic.medium} Medium · {topic.hard} Hard
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between font-mono text-[11px] tabular-nums">
                  <span style={{ color: 'var(--text-secondary)' }}>{done} / {topic.count}</span>
                  <span style={{ color: 'var(--accent)' }}>{formatProgressPct(done, topic.count)}</span>
                </div>
                <div className="h-[4px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="h-full" style={{ width: `${formatProgressWidth(done, topic.count)}%`, backgroundColor: 'var(--accent)' }} />
                </div>
              </div>
            </Link>
          );
        })}
      </section>
      </div>
    </main>
  );
}
