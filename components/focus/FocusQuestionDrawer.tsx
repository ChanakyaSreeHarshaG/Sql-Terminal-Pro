'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import {
  PATTERN_QUESTIONS,
  SQL_PATTERNS,
  SQL_PRACTICE_QUESTIONS,
  type SqlQuestion,
} from '@/data/sqlPracticeData';

interface FocusQuestionDrawerProps {
  open: boolean;
  onClose: () => void;
  practiceMode: 'standard' | 'patterns';
  selectedPatternId: string;
  selectedDifficulty: 'All' | 'Easy' | 'Medium' | 'Hard';
  activeQuestionId: string | undefined;
  solvedIds: Set<string>;
  bookmarkedIds: Set<string>;
  onSwitchMode: (mode: 'standard' | 'patterns') => void;
  onSelectPattern: (patternId: string) => void;
  onSelectDifficulty: (diff: 'All' | 'Easy' | 'Medium' | 'Hard') => void;
  onToggleBookmark: (id: string) => void;
  onSelectQuestion: (questionId: string) => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

type StatusFilter = 'all' | 'solved' | 'unsolved' | 'bookmarked';

export default function FocusQuestionDrawer({
  open,
  onClose,
  practiceMode,
  selectedPatternId,
  selectedDifficulty,
  activeQuestionId,
  solvedIds,
  bookmarkedIds,
  onSwitchMode,
  onSelectPattern,
  onSelectDifficulty,
  onToggleBookmark,
  onSelectQuestion,
  triggerRef,
}: FocusQuestionDrawerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement>(null);

  const trackQuestions = useMemo(
    () => (practiceMode === 'patterns' ? PATTERN_QUESTIONS : SQL_PRACTICE_QUESTIONS),
    [practiceMode]
  );

  // Focus search input on open; restore focus to trigger on close
  useEffect(() => {
    if (!open) return undefined;
    const triggerEl = triggerRef?.current ?? null;
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      triggerEl?.focus();
    };
  }, [open, onClose, triggerRef]);

  // Expand the active question's pattern group automatically when opening
  useEffect(() => {
    if (!open || practiceMode !== 'patterns' || !activeQuestionId) return;
    const q = PATTERN_QUESTIONS.find((item) => item.id === activeQuestionId);
    if (q) {
      const pat = SQL_PATTERNS.find((p) => q.category.startsWith(`Pattern ${p.number}:`));
      if (pat) {
        setExpandedGroups((prev) => ({ ...prev, [pat.id]: true }));
      }
    }
  }, [open, practiceMode, activeQuestionId]);

  const filteredWithIndex = useMemo(() => {
    const query = search.trim().toLowerCase();
    return trackQuestions
      .map((q, idx) => ({ q, num: idx + 1 }))
      .filter(({ q, num }) => {
        if (practiceMode === 'patterns' && selectedPatternId !== 'all') {
          const pat = SQL_PATTERNS.find((p) => p.id === selectedPatternId);
          if (pat && !q.category.startsWith(`Pattern ${pat.number}:`)) return false;
        }
        if (selectedDifficulty !== 'All' && q.difficulty !== selectedDifficulty) return false;
        if (statusFilter === 'solved' && !solvedIds.has(q.id)) return false;
        if (statusFilter === 'unsolved' && solvedIds.has(q.id)) return false;
        if (statusFilter === 'bookmarked' && !bookmarkedIds.has(q.id)) return false;
        if (!query) return true;
        return (
          q.title.toLowerCase().includes(query) ||
          q.category.toLowerCase().includes(query) ||
          String(num).padStart(2, '0').includes(query) ||
          String(num) === query
        );
      });
  }, [trackQuestions, practiceMode, selectedPatternId, selectedDifficulty, statusFilter, solvedIds, bookmarkedIds, search]);

  const solvedInTrack = useMemo(
    () => trackQuestions.filter((q) => solvedIds.has(q.id)).length,
    [trackQuestions, solvedIds]
  );

  // Group by 20 interview patterns when in patterns track & showing multiple patterns
  const patternGroups = useMemo(() => {
    if (practiceMode !== 'patterns') return null;
    const map = new Map<string, { pat: (typeof SQL_PATTERNS)[number]; items: { q: SqlQuestion; num: number }[] }>();
    for (const pat of SQL_PATTERNS) {
      map.set(pat.id, { pat, items: [] });
    }
    for (const item of filteredWithIndex) {
      const pat = SQL_PATTERNS.find((p) => item.q.category.startsWith(`Pattern ${p.number}:`));
      if (pat) map.get(pat.id)?.items.push(item);
    }
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [practiceMode, filteredWithIndex]);

  if (!open) return null;

  const diffColor = (d: SqlQuestion['difficulty']) =>
    d === 'Easy' ? 'var(--diff-easy)' : d === 'Medium' ? 'var(--diff-medium)' : 'var(--diff-hard)';

  const renderRow = (q: SqlQuestion, num: number) => {
    const active = q.id === activeQuestionId;
    const solved = solvedIds.has(q.id);
    const bookmarked = bookmarkedIds.has(q.id);

    return (
      <div
        key={q.id}
        className="flex items-center gap-1 border-b px-3 py-1 transition-colors"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => {
            onSelectQuestion(q.id);
            onClose();
          }}
          className="flex min-h-[42px] min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left cursor-pointer"
        >
          <span
            className="w-7 shrink-0 font-mono text-[11px] tabular-nums"
            style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
          >
            {String(num).padStart(2, '0')}
          </span>
          <span
            className="min-w-0 flex-1 truncate text-[13px] font-medium"
            style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
          >
            {q.title}
          </span>
          <span
            className="shrink-0 font-mono text-[11px]"
            style={{ color: diffColor(q.difficulty) }}
          >
            {q.difficulty[0]}
          </span>
          <span className="grid w-4 shrink-0 place-items-center" aria-label={solved ? 'Solved' : 'Unsolved'}>
            {solved ? (
              <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            ) : (
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--border)' }}
              />
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onToggleBookmark(q.id)}
          aria-label={bookmarked ? `Remove bookmark from ${q.title}` : `Bookmark ${q.title}`}
          aria-pressed={bookmarked}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-[4px] transition-colors cursor-pointer"
          style={{ color: bookmarked ? 'var(--sql-number)' : 'var(--text-muted)' }}
        >
          <Bookmark className={`h-3.5 w-3.5 ${bookmarked ? 'fill-current' : ''}`} />
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Question navigator"
        className="flex h-full w-full flex-col border-r sm:w-[400px]"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          animation: 'focusFadeIn 180ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        }}
      >
        {/* Drawer Header */}
        <div
          className="flex h-[54px] shrink-0 items-center justify-between border-b px-4"
          style={{
            backgroundColor: 'var(--bg-header)',
            borderColor: 'var(--border)',
          }}
        >
          <div>
            <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Questions
            </h2>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {solvedInTrack} / {trackQuestions.length} solved
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close questions drawer"
            className="grid h-8 w-8 place-items-center rounded-[5px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="shrink-0 space-y-2.5 border-b p-3.5" style={{ borderColor: 'var(--border)' }}>
          {/* Track Switch */}
          <div
            className="grid grid-cols-2 rounded-[5px] border p-0.5 text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border)',
            }}
          >
            <button
              type="button"
              onClick={() => onSwitchMode('standard')}
              className="rounded-[4px] py-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: practiceMode === 'standard' ? 'var(--bg-elevated)' : 'transparent',
                color: practiceMode === 'standard' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Standard (72)
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('patterns')}
              className="rounded-[4px] py-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: practiceMode === 'patterns' ? 'var(--bg-elevated)' : 'transparent',
                color: practiceMode === 'patterns' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Patterns (200)
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title or number..."
              aria-label="Search questions"
              className="h-[34px] w-full rounded-[5px] border pr-3 pl-8 text-[13px] focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Pattern Selector (Patterns track only) */}
          {practiceMode === 'patterns' && (
            <select
              aria-label="Filter by interview pattern"
              value={selectedPatternId}
              onChange={(e) => onSelectPattern(e.target.value)}
              className="h-[32px] w-full rounded-[5px] border px-2 text-[12px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">All 20 patterns (200)</option>
              {SQL_PATTERNS.map((p) => (
                <option key={p.id} value={p.id}>
                  {String(p.number).padStart(2, '0')} · {p.name}
                </option>
              ))}
            </select>
          )}

          {/* Difficulty + Status Filters */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {(['All', 'Easy', 'Medium', 'Hard'] as const).map((d) => {
                const active = selectedDifficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectDifficulty(d)}
                    className="rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                      borderColor: active ? 'var(--border)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'solved', 'unsolved', 'bookmarked'] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(st)}
                    className="rounded-[4px] border px-2 py-0.5 text-[11px] capitalize font-medium cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scrollable Question List */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {filteredWithIndex.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
              No questions match your current filters.
            </p>
          ) : patternGroups && selectedPatternId === 'all' ? (
            patternGroups.map(({ pat, items }) => {
              const isSearching = Boolean(search.trim()) || statusFilter !== 'all' || selectedDifficulty !== 'All';
              const isExp = isSearching || Boolean(expandedGroups[pat.id]);
              const patSolved = items.filter(({ q }) => solvedIds.has(q.id)).length;
              return (
                <div key={pat.id}>
                  <button
                    type="button"
                    aria-expanded={isExp}
                    onClick={() =>
                      setExpandedGroups((prev) => ({ ...prev, [pat.id]: !prev[pat.id] }))
                    }
                    className="sticky top-0 z-10 flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-header)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {isExp ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      )}
                      <span className="truncate">
                        {String(pat.number).padStart(2, '0')} · {pat.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {patSolved}/{items.length}
                    </span>
                  </button>
                  {isExp && items.map(({ q, num }) => renderRow(q, num))}
                </div>
              );
            })
          ) : (
            filteredWithIndex.map(({ q, num }) => renderRow(q, num))
          )}
        </div>
      </div>
    </div>
  );
}
