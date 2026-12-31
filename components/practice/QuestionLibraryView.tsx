'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, Bookmark, Check, ChevronRight, Filter, Search, X } from 'lucide-react';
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
  useSkillGroups?: boolean;
  patternIntro?: { whenToUse: string; description: string };
}

type StatusFilter = 'all' | 'unsolved' | 'solved' | 'bookmarked';
type DiffFilter = 'All' | 'Easy' | 'Medium' | 'Hard';
type SortMode = 'order' | 'difficulty';

interface SavedLibraryState {
  search: string;
  status: StatusFilter;
  difficulty: DiffFilter;
  groupFilter: string;
  topicFilter: string;
  sort: SortMode;
  scrollY: number;
}

const DIFF_ORDER: Record<string, number> = { Easy: 1, Medium: 2, Hard: 3 };

export default function QuestionLibraryView({
  title,
  subtitle,
  breadcrumbs,
  exercises,
  solvedStorageKey,
  bookmarkStorageKey,
  initialTopicSlug,
  useSkillGroups = false,
  patternIntro,
}: QuestionLibraryViewProps) {
  const pathname = usePathname() || 'library';
  const sessionKey = `sozo_lib_state_v1:${pathname}`;
  const mainRef = useRef<HTMLElement>(null);
  const restoredScrollRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef<number>(0);
  const [stateHydrated, setStateHydrated] = useState(false);

  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [difficulty, setDifficulty] = useState<DiffFilter>('All');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>(initialTopicSlug || 'all');
  const [sort, setSort] = useState<SortMode>('order');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const s = localStorage.getItem(solvedStorageKey);
        if (s) setSolved(new Set(JSON.parse(s)));
        const b = localStorage.getItem(bookmarkStorageKey);
        if (b) setBookmarks(new Set(JSON.parse(b)));
      } catch { /* noop */ }
      try {
        const raw = sessionStorage.getItem(sessionKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SavedLibraryState>;
          if (typeof parsed.search === 'string') setSearch(parsed.search);
          if (parsed.status && ['all', 'unsolved', 'solved', 'bookmarked'].includes(parsed.status)) {
            setStatus(parsed.status);
          }
          if (parsed.difficulty && ['All', 'Easy', 'Medium', 'Hard'].includes(parsed.difficulty)) {
            setDifficulty(parsed.difficulty);
          }
          if (typeof parsed.groupFilter === 'string') setGroupFilter(parsed.groupFilter);
          if (!initialTopicSlug && typeof parsed.topicFilter === 'string') setTopicFilter(parsed.topicFilter);
          if (parsed.sort && ['order', 'difficulty'].includes(parsed.sort)) setSort(parsed.sort);
          if (typeof parsed.scrollY === 'number' && parsed.scrollY > 0) {
            restoredScrollRef.current = parsed.scrollY;
          }
        }
      } catch { /* noop */ }
      setStateHydrated(true);
    });
  }, [solvedStorageKey, bookmarkStorageKey, sessionKey, initialTopicSlug]);

  // Restore scroll once after hydration renders filtered rows inside <main>
  useEffect(() => {
    if (!stateHydrated || restoredScrollRef.current === null) return;
    const targetY = restoredScrollRef.current;
    restoredScrollRef.current = null;
    lastScrollTopRef.current = targetY;
    const apply = () => {
      if (mainRef.current && targetY > 0) {
        mainRef.current.scrollTop = targetY;
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(apply));
    const retryTimer = setTimeout(apply, 120);
    return () => clearTimeout(retryTimer);
  }, [stateHydrated]);

  // Persist filters & scroll position in sessionStorage (never clobber saved scrollY with 0 during mount/unmount!)
  useEffect(() => {
    if (!stateHydrated) return;
    const el = mainRef.current;
    const persist = (scrollY: number) => {
      try {
        const payload: SavedLibraryState = {
          search,
          status,
          difficulty,
          groupFilter,
          topicFilter,
          sort,
          scrollY,
        };
        sessionStorage.setItem(sessionKey, JSON.stringify(payload));
      } catch { /* noop */ }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (el) lastScrollTopRef.current = el.scrollTop;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => persist(lastScrollTopRef.current), 80);
    };
    el?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer) clearTimeout(timer);
      if (restoredScrollRef.current === null) {
        persist(lastScrollTopRef.current);
      }
      el?.removeEventListener('scroll', onScroll);
    };
  }, [stateHydrated, sessionKey, search, status, difficulty, groupFilter, topicFilter, sort]);

  const toggleBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem(bookmarkStorageKey, JSON.stringify(Array.from(next))); } catch { /* noop */ }
      return next;
    });
  };

  const skillGroups = useMemo(() => {
    if (!useSkillGroups) return [];
    const seen = new Map<string, { name: string; count: number }>();
    for (const ex of exercises) {
      if (ex.skillGroupSlug && ex.skillGroup) {
        const cur = seen.get(ex.skillGroupSlug);
        seen.set(ex.skillGroupSlug, { name: ex.skillGroup, count: (cur?.count ?? 0) + 1 });
      }
    }
    return Array.from(seen.entries());
  }, [exercises, useSkillGroups]);

  const topics = useMemo(() => {
    const seen = new Map<string, string>();
    for (const ex of exercises) {
      if (useSkillGroups && groupFilter !== 'all' && ex.skillGroupSlug !== groupFilter) continue;
      if (!seen.has(ex.topicSlug)) seen.set(ex.topicSlug, ex.topic);
    }
    return Array.from(seen.entries());
  }, [exercises, useSkillGroups, groupFilter]);

  const activeFilterCount =
    (status !== 'all' ? 1 : 0) +
    (difficulty !== 'All' ? 1 : 0) +
    (groupFilter !== 'all' ? 1 : 0) +
    (topicFilter !== 'all' ? 1 : 0) +
    (sort !== 'order' ? 1 : 0);

  const hasAnyFilter = activeFilterCount > 0 || search.trim().length > 0;

  const clearAllFilters = () => {
    setSearch('');
    setStatus('all');
    setDifficulty('All');
    setGroupFilter('all');
    setTopicFilter('all');
    setSort('order');
    if (mainRef.current) mainRef.current.scrollTop = 0;
    try {
      sessionStorage.removeItem(sessionKey);
    } catch { /* noop */ }
  };

  const saveScrollBeforeNavigate = () => {
    const cur = mainRef.current?.scrollTop ?? lastScrollTopRef.current;
    lastScrollTopRef.current = cur;
    try {
      const payload: SavedLibraryState = {
        search,
        status,
        difficulty,
        groupFilter,
        topicFilter,
        sort,
        scrollY: cur,
      };
      sessionStorage.setItem(sessionKey, JSON.stringify(payload));
    } catch { /* noop */ }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = exercises.filter((ex) => {
      if (useSkillGroups && groupFilter !== 'all' && ex.skillGroupSlug !== groupFilter) return false;
      if (topicFilter !== 'all' && ex.topicSlug !== topicFilter) return false;
      if (difficulty !== 'All' && ex.difficulty !== difficulty) return false;
      if (status === 'solved' && !solved.has(ex.id)) return false;
      if (status === 'unsolved' && solved.has(ex.id)) return false;
      if (status === 'bookmarked' && !bookmarks.has(ex.id)) return false;
      if (
        q &&
        !ex.title.toLowerCase().includes(q) &&
        !ex.id.toLowerCase().includes(q) &&
        !ex.topic.toLowerCase().includes(q) &&
        !(ex.skillGroup && ex.skillGroup.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
    if (sort === 'difficulty') {
      return [...list].sort((a, b) => (DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]) || (a.order - b.order));
    }
    return list;
  }, [exercises, useSkillGroups, groupFilter, topicFilter, difficulty, status, search, sort, solved, bookmarks]);

  const totalDone = exercises.filter((e) => solved.has(e.id)).length;

  return (
    <main
      ref={mainRef}
      tabIndex={-1}
      className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] focus:outline-none"
    >
      <div className="mx-auto w-full max-w-[1080px] space-y-4 sm:space-y-6 [@media(max-height:480px)]:space-y-2 px-4 py-4 sm:py-8 [@media(max-height:480px)]:py-2 sm:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[12.5px] [@media(max-height:480px)]:text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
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

      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end [@media(max-height:480px)]:gap-2">
        <div className="space-y-1 [@media(max-height:480px)]:space-y-0">
          <h1 className="text-[24px] sm:text-[26px] [@media(max-height:480px)]:text-[20px] font-semibold tracking-[-0.025em]">{title}</h1>
          <p className="text-[13px] sm:text-[13.5px] [@media(max-height:480px)]:hidden" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>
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

      {/* Responsive Search + Collapsible Mobile Filters Toolbar */}
      <div className="space-y-2 sm:space-y-3 [@media(max-height:480px)]:space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[180px] flex-1 sm:max-w-[280px]">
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

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            aria-controls="library-filter-panel"
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px] font-medium md:hidden [@media(max-height:480px)]:inline-flex cursor-pointer"
            style={{
              borderColor: activeFilterCount > 0 ? 'var(--accent-border)' : 'var(--border)',
              backgroundColor: activeFilterCount > 0 ? 'var(--accent-soft)' : 'var(--bg-panel)',
              color: activeFilterCount > 0 ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          {/* Desktop inline filter controls (collapses behind Filters toggle on short landscape screens!) */}
          <div className="hidden md:flex md:flex-wrap md:items-center md:gap-2.5 [@media(max-height:480px)]:hidden">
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

            {useSkillGroups && skillGroups.length > 0 ? (
              <select
                aria-label="Filter by skill group"
                value={groupFilter}
                onChange={(e) => {
                  setGroupFilter(e.target.value);
                  setTopicFilter('all');
                }}
                className="h-9 max-w-[230px] rounded-[6px] border px-2.5 text-[12.5px] cursor-pointer"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
              >
                <option value="all">All skill groups ({skillGroups.length})</option>
                {skillGroups.map(([slug, meta]) => (
                  <option key={slug} value={slug}>{meta.name} ({meta.count})</option>
                ))}
              </select>
            ) : topics.length > 1 ? (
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
            ) : null}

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
        </div>

        {/* Mobile / short-landscape collapsible filter drawer */}
        {mobileFiltersOpen && (
          <div
            id="library-filter-panel"
            className="grid grid-cols-1 gap-2.5 rounded-[8px] border p-3 sm:grid-cols-2 md:hidden [@media(max-height:480px)]:grid"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
          >
            <select
              aria-label="Filter by status (mobile)"
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              className="h-9 rounded-[6px] border px-2.5 text-[12.5px]"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            >
              <option value="all">All statuses</option>
              <option value="unsolved">Unsolved</option>
              <option value="solved">Solved</option>
              <option value="bookmarked">Bookmarked</option>
            </select>

            <select
              aria-label="Filter by difficulty (mobile)"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DiffFilter)}
              className="h-9 rounded-[6px] border px-2.5 text-[12.5px]"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            >
              <option value="All">All levels</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>

            {useSkillGroups && skillGroups.length > 0 ? (
              <select
                aria-label="Filter by skill group (mobile)"
                value={groupFilter}
                onChange={(e) => {
                  setGroupFilter(e.target.value);
                  setTopicFilter('all');
                }}
                className="h-9 rounded-[6px] border px-2.5 text-[12.5px]"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
              >
                <option value="all">All skill groups ({skillGroups.length})</option>
                {skillGroups.map(([slug, meta]) => (
                  <option key={slug} value={slug}>{meta.name} ({meta.count})</option>
                ))}
              </select>
            ) : topics.length > 1 ? (
              <select
                aria-label="Filter by topic (mobile)"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="h-9 rounded-[6px] border px-2.5 text-[12.5px]"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
              >
                <option value="all">All topics ({topics.length})</option>
                {topics.map(([slug, label]) => (
                  <option key={slug} value={slug}>{label}</option>
                ))}
              </select>
            ) : null}

            <select
              aria-label="Sort exercises (mobile)"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              className="h-9 rounded-[6px] border px-2.5 text-[12.5px]"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            >
              <option value="order">Recommended order</option>
              <option value="difficulty">Difficulty (Easy → Hard)</option>
            </select>
          </div>
        )}

        {/* Result count & Clear all bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          <span aria-live="polite" className="font-mono tabular-nums">
            Showing <strong style={{ color: 'var(--text-primary)' }}>{filtered.length}</strong> of {exercises.length} exercises
          </span>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[12px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear all
            </button>
          )}
        </div>
      </div>

      {/* Desktop clean table */}
      {filtered.length > 0 && (
      <div className="hidden overflow-hidden rounded-[8px] border md:block" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}>
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b font-mono text-[11px] uppercase" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-header)', color: 'var(--text-muted)' }}>
              <th className="w-12 px-4 py-2.5">#</th>
              <th className="px-4 py-2.5">Exercise</th>
              <th className="px-4 py-2.5">{useSkillGroups ? 'Skill group / tag' : 'Topic'}</th>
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
                    <Link
                      href={ex.href}
                      onClick={saveScrollBeforeNavigate}
                      className="font-medium hover:underline"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {ex.title}
                    </Link>
                    <div className="font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>{ex.id}</div>
                  </td>
                  <td className="px-4 py-3 text-[12.5px]">
                    {useSkillGroups && ex.skillGroup ? (
                      <>
                        <div style={{ color: 'var(--text-primary)' }}>{ex.skillGroup}</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{ex.topic}</div>
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-secondary)' }}>{ex.topic}</span>
                    )}
                  </td>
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
      )}

      {/* Mobile compact stacked list (never squishes a table!) */}
      {filtered.length > 0 && (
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
              <Link href={ex.href} onClick={saveScrollBeforeNavigate} className="min-w-0 flex-1 space-y-1">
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
                <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {useSkillGroups && ex.skillGroup ? `${ex.skillGroup} · ${ex.topic}` : ex.topic}
                </div>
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
                <Link
                  href={ex.href}
                  onClick={saveScrollBeforeNavigate}
                  aria-label={`Open ${ex.title}`}
                  className="grid h-8 w-8 place-items-center rounded-[4px]"
                  style={{ color: 'var(--accent)' }}
                >
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {filtered.length === 0 && (
        <div
          className="space-y-3 rounded-[8px] border px-6 py-10 text-center"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <p className="text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
            No exercises match your current filters.
          </p>
          <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
            Try adjusting your search query or clearing active filters to see all {exercises.length} items.
          </p>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Clear all filters
            </button>
          )}
        </div>
      )}
      </div>
    </main>
  );
}
