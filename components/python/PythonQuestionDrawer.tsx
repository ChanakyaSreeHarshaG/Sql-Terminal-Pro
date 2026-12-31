'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, Search, X } from 'lucide-react';
import type { PythonQuestion } from '@/lib/python/types';

interface PythonQuestionDrawerProps {
  open: boolean;
  questions: PythonQuestion[];
  activeQuestionId: string;
  solvedIds: Set<string>;
  bookmarkedIds: Set<string>;
  onSelect: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

type StatusFilter = 'all' | 'solved' | 'unsolved' | 'bookmarked';

export default function PythonQuestionDrawer({
  open,
  questions,
  activeQuestionId,
  solvedIds,
  bookmarkedIds,
  onSelect,
  onToggleBookmark,
  onClose,
  triggerRef,
}: PythonQuestionDrawerProps) {
  const [search, setSearch] = useState('');
  const [track, setTrack] = useState('All');
  const [difficulty, setDifficulty] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');
  const [status, setStatus] = useState<StatusFilter>('all');
  const searchRef = useRef<HTMLInputElement>(null);

  const tracks = useMemo(() => {
    const uniq = Array.from(new Set(questions.map((q) => q.track)));
    return ['All', ...uniq];
  }, [questions]);

  useEffect(() => {
    if (!open) return undefined;
    const trig = triggerRef?.current ?? null;
    const t = window.setTimeout(() => searchRef.current?.focus(), 20);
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
      trig?.focus();
    };
  }, [open, onClose, triggerRef]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (track !== 'All' && item.track !== track) return false;
      if (difficulty !== 'All' && item.difficulty !== difficulty) return false;
      if (status === 'solved' && !solvedIds.has(item.id)) return false;
      if (status === 'unsolved' && solvedIds.has(item.id)) return false;
      if (status === 'bookmarked' && !bookmarkedIds.has(item.id)) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.topic.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [questions, track, difficulty, status, search, solvedIds, bookmarkedIds]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      style={{ backgroundColor: 'rgba(0,0,0,0.52)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Python questions navigator"
        className="flex h-full w-full max-w-[390px] flex-col border-r"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="flex h-[52px] shrink-0 items-center justify-between border-b px-4"
          style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="text-[14px] font-semibold">Python exercises</h2>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {solvedIds.size} / {questions.length} solved
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Python questions"
            onClick={onClose}
            className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[5px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-2.5 border-b p-3" style={{ borderColor: 'var(--border)' }}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Python exercises…"
              className="h-[34px] w-full rounded-[5px] border pl-8 pr-2.5 text-[13px] focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {tracks.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={track === t}
                onClick={() => setTrack(t)}
                className="rounded-[4px] border px-2 py-0.5 text-[11.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: track === t ? 'var(--accent-soft)' : 'var(--bg-app)',
                  borderColor: track === t ? 'var(--accent-border)' : 'var(--border)',
                  color: track === t ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex gap-1">
              {(['All', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={difficulty === d}
                  onClick={() => setDifficulty(d)}
                  className="rounded-[4px] border px-1.5 py-0.5 cursor-pointer"
                  style={{
                    backgroundColor: difficulty === d ? 'var(--bg-elevated)' : 'transparent',
                    borderColor: difficulty === d ? 'var(--border)' : 'transparent',
                    color: difficulty === d ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter by completion status"
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              className="rounded-[4px] border px-1.5 py-0.5 text-[11.5px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <option value="all">All status</option>
              <option value="solved">Solved</option>
              <option value="unsolved">Unsolved</option>
              <option value="bookmarked">Bookmarked</option>
            </select>
          </div>
        </div>

        {/* Question list */}
        <div className="min-h-0 flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
              No exercises match your filters.
            </p>
          ) : (
            filtered.map((q) => {
              const active = q.id === activeQuestionId;
              const solved = solvedIds.has(q.id);
              const bm = bookmarkedIds.has(q.id);
              return (
                <div
                  key={q.id}
                  className="flex items-center gap-2 px-3 py-2.5"
                  style={{
                    backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(q.id);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                      {solved ? (
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-label="Solved" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--border)' }} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium" style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}>
                        {q.title}
                      </p>
                      <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {q.id} · {q.track} · {q.difficulty}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={bm ? `Remove bookmark ${q.title}` : `Bookmark ${q.title}`}
                    aria-pressed={bm}
                    onClick={() => onToggleBookmark(q.id)}
                    className="ide-icon-btn grid h-7 w-7 shrink-0 place-items-center rounded-[4px] cursor-pointer"
                    style={{ color: bm ? 'var(--warn)' : 'var(--text-muted)' }}
                  >
                    <Bookmark className="h-3.5 w-3.5" fill={bm ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
