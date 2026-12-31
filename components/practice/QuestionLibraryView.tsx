'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Bookmark, Check, ChevronRight, Search } from 'lucide-react';
import type { RegistryExercise } from '@/lib/curriculum/registry';
import { formatProgressPct, formatProgressWidth } from '@/lib/learn/format';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface QuestionLibraryViewProps {
  title: string;
  subtitle: string;
  breadcrumbs: BreadcrumbItem[];
  exercises: readonly RegistryExercise[];
  solvedStorageKey: string;
  bookmarkStorageKey: string;
  initialTopicSlug?: string;
  patternIntro?: { whenToUse: string; description: string };
}

type StatusFilter = 'all' | 'unsolved' | 'solved' | 'bookmarked';
type DiffFilter = 'All' | 'Easy' | 'Medium' | 'Hard';
type SortMode = 'order' | 'difficulty';

const DIFF_ORDER: Record<string, number> = { Easy: 1, Medium: 2, Hard: 3 };

export default function QuestionLibraryView({
  title,
  subtitle,
  breadcrumbs,
  exercises,
  solvedStorageKey,
  bookmarkStorageKey,
  initialTopicSlug,
  patternIntro,
}: QuestionLibraryViewProps) {
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [difficulty, setDifficulty] = useState<DiffFilter>('All');
  const [topicFilter, setTopicFilter] = useState<string>(initialTopicSlug || 'all');
  const [sort, setSort] = useState<SortMode>('order');

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const s = localStorage.getItem(solvedStorageKey);
        if (s) setSolved(new Set(JSON.parse(s)));
        const b = localStorage.getItem(bookmarkStorageKey);
        if (b) setBookmarks(new Set(JSON.parse(b)));
      } catch { /* noop */ }
    });
  }, [solvedStorageKey, bookmarkStorageKey]);

  const toggleBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem(bookmarkStorageKey, JSON.stringify(Array.from(next))); } catch { /* noop */ }
      return next;
    });
  };

  const topics = useMemo(() => {
    const seen = new Map<string, string>();
    for (const ex of exercises) {
      if (!seen.has(ex.topicSlug)) seen.set(ex.topicSlug, ex.topic);
    }
    return Array.from(seen.entries());
  }, [exercises]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = exercises.filter((ex) => {
      if (topicFilter !== 'all' && ex.topicSlug !== topicFilter) return false;
      if (difficulty !== 'All' && ex.difficulty !== difficulty) return false;
      if (status === 'solved' && !solved.has(ex.id)) return false;
      if (status === 'unsolved' && solved.has(ex.id)) return false;
      if (status === 'bookmarked' && !bookmarks.has(ex.id)) return false;
      if (q && !ex.title.toLowerCase().includes(q) && !ex.id.toLowerCase().includes(q) && !ex.topic.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (sort === 'difficulty') {
      return [...list].sort((a, b) => (DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]) || (a.order - b.order));
    }
    return list;
  }, [exercises, topicFilter, difficulty, status, search, sort, solved, bookmarks]);

  const totalDone = exercises.filter((e) => solved.has(e.id)).length;

  return (
    <main className="mx-auto w-full max-w-[1080px] flex-1 space-y-6 px-4 py-8 sm:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
        {breadcrumbs.map((bc, idx) => (
          <React.Fragment key={bc.label}>
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {bc.href ? (
              <Link href={bc.href} className="hover:underline">{bc.label}</Link>
            ) : (
              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{bc.label}</span>
            )}
          </React.Fragment>
        ))}
      </nav>

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em]">{title}</h1>
          <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>
        </div>
        <div className="w-full shrink-0 space-y-1 sm:w-[210px]">
          <div className="flex justify-between font-mono text-[11.5px] tabular-nums">
            <span style={{ color: 'var(--text-secondary)' }}>{totalDone} / {exercises.length} solved</span>
            <span style={{ color: 'var(--accent)' }}>{formatProgressPct(totalDone, exercises.length)}</span>
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div className="h-full" style={{ width: `${formatProgressWidth(totalDone, exercises.length)}%`, backgroundColor: 'var(--accent)' }} />
          </div>
        </div>
      </header>

      {patternIntro && (
        <details className="rounded-[8px] border px-4 py-3 text-[13px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}>
          <summary className="cursor-pointer font-semibold" style={{ color: 'var(--text-primary)' }}>
            When to recognize this pattern
          </summary>
          <p className="mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{patternIntro.description}</p>
          <p className="mt-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            <strong>Use when:</strong> {patternIntro.whenToUse}
          </p>
        </details>
      )}

      {/* Compact Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, ID, or topic…"
            aria-label="Search exercises"
            className="h-9 w-full rounded-[6px] border pl-8 pr-3 text-[13px]"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
          />
        </div>

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className="h-9 rounded-[6px] border px-2.5 text-[12.5px] cursor-pointer"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
        >
          <option value="all">All statuses</option>
          <option value="unsolved">Unsolved</option>
          <option value="solved">Solved</option>
          <option value="bookmarked">Bookmarked</option>
        </select>

        <select
          aria-label="Filter by difficulty"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as DiffFilter)}
          className="h-9 rounded-[6px] border px-2.5 text-[12.5px] cursor-pointer"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
        >
          <option value="All">All levels</option>
          <option value="Easy">Easy</option>
          <option value="Medium">Medium</option>
          <option value="Hard">Hard</option>
        </select>

        {topics.length > 1 && (
          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="h-9 max-w-[210px] rounded-[6px] border px-2.5 text-[12.5px] cursor-pointer"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
          >
            <option value="all">All topics ({topics.length})</option>
            {topics.map(([slug, label]) => (
              <option key={slug} value={slug}>{label}</option>
            ))}
          </select>
        )}

        <select
          aria-label="Sort exercises"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortMode)}
          className="h-9 rounded-[6px] border px-2.5 text-[12.5px] cursor-pointer"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
        >
          <option value="order">Recommended order</option>
          <option value="difficulty">Difficulty (Easy → Hard)</option>
        </select>
      </div>

      {/* Desktop clean table */}
      <div className="hidden overflow-hidden rounded-[8px] border md:block" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}>
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b font-mono text-[11px] uppercase" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-header)', color: 'var(--text-muted)' }}>
              <th className="w-12 px-4 py-2.5">#</th>
              <th className="px-4 py-2.5">Exercise</th>
              <th className="px-4 py-2.5">Topic</th>
              <th className="w-24 px-4 py-2.5">Level</th>
              <th className="w-24 px-4 py-2.5">Status</th>
              <th className="w-16 px-4 py-2.5 text-right">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {filtered.map((ex, i) => {
              const isDone = solved.has(ex.id);
              const isBm = bookmarks.has(ex.id);
              return (
                <tr key={ex.id} className="hover:bg-black/10">
                  <td className="px-4 py-3 font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>{i + 1}</td>
                  <td className="px-4 py-3">
                    <Link href={ex.href} className="font-medium hover:underline" style={{ color: 'var(--text-primary)' }}>
                      {ex.title}
                    </Link>
                    <div className="font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>{ex.id}</div>
                  </td>
                  <td className="px-4 py-3 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>{ex.topic}</td>
                  <td className="px-4 py-3 font-mono text-[11.5px]" style={{ color: ex.difficulty === 'Easy' ? 'var(--accent)' : ex.difficulty === 'Hard' ? 'var(--error)' : 'var(--warn)' }}>
                    {ex.difficulty}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11.5px]" style={{ color: isDone ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {isDone ? (
                      <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" />Solved</span>
                    ) : 'Todo'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleBookmark(ex.id)}
                      aria-label={isBm ? `Remove bookmark for ${ex.title}` : `Bookmark ${ex.title}`}
                      aria-pressed={isBm}
                      className="ide-icon-btn inline-grid h-7 w-7 place-items-center rounded-[4px] cursor-pointer"
                      style={{ color: isBm ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      <Bookmark className="h-3.5 w-3.5" fill={isBm ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile compact stacked list (never squishes a table!) */}
      <div className="space-y-2.5 md:hidden">
        {filtered.map((ex, i) => {
          const isDone = solved.has(ex.id);
          const isBm = bookmarks.has(ex.id);
          return (
            <div
              key={ex.id}
              className="flex items-start justify-between gap-3 rounded-[8px] border p-3.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
            >
              <Link href={ex.href} className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  <span>#{i + 1}</span>
                  <span>·</span>
                  <span>{ex.difficulty}</span>
                  {isDone && (
                    <>
                      <span>·</span>
                      <span style={{ color: 'var(--accent)' }}>Solved</span>
                    </>
                  )}
                </div>
                <div className="text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>{ex.title}</div>
                <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>{ex.topic}</div>
              </Link>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleBookmark(ex.id)}
                  aria-label={isBm ? `Remove bookmark for ${ex.title}` : `Bookmark ${ex.title}`}
                  className="grid h-8 w-8 place-items-center rounded-[4px] cursor-pointer"
                  style={{ color: isBm ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  <Bookmark className="h-4 w-4" fill={isBm ? 'currentColor' : 'none'} />
                </button>
                <Link href={ex.href} aria-label={`Open ${ex.title}`} className="grid h-8 w-8 place-items-center rounded-[4px]" style={{ color: 'var(--accent)' }}>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="py-10 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
          No exercises match your current filters.
        </p>
      )}
    </main>
  );
}
