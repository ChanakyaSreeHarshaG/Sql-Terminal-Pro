'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, Search, X } from 'lucide-react';
import type { PandasQuestion } from '@/lib/pandas/types';

interface PandasQuestionDrawerProps {
  open: boolean;
  questions: PandasQuestion[];
  activeQuestionId: string;
  solvedIds: Set<string>;
  bookmarkedIds: Set<string>;
  onSelect: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export default function PandasQuestionDrawer({
  open,
  questions,
  activeQuestionId,
  solvedIds,
  bookmarkedIds,
  onSelect,
  onToggleBookmark,
  onClose,
  triggerRef,
}: PandasQuestionDrawerProps) {
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('All');
  const [difficulty, setDifficulty] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');
  const searchRef = useRef<HTMLInputElement>(null);

  const topics = useMemo(() => ['All', ...Array.from(new Set(questions.map((q) => q.topic)))], [questions]);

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
      if (topic !== 'All' && item.topic !== topic) return false;
      if (difficulty !== 'All' && item.difficulty !== difficulty) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.topic.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [questions, topic, difficulty, search]);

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
        aria-label="Pandas exercises navigator"
        className="flex h-full w-full max-w-[400px] flex-col border-r"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
      >
        <div className="flex h-[52px] shrink-0 items-center justify-between border-b px-4" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
          <div>
            <h2 className="text-[14px] font-semibold">Pandas exercises</h2>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {solvedIds.size} / {questions.length} solved
            </p>
          </div>
          <button type="button" aria-label="Close Pandas exercises" onClick={onClose} className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[5px] cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2.5 border-b p-3" style={{ borderColor: 'var(--border)' }}>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Pandas exercises…"
              className="h-[34px] w-full rounded-[5px] border pl-8 pr-2.5 text-[13px] focus:outline-none"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by Pandas topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="min-w-0 flex-1 rounded-[4px] border px-2 py-1 text-[12px]"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              {topics.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select
              aria-label="Filter by difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
              className="rounded-[4px] border px-2 py-1 text-[12px]"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
            >
              <option value="All">All</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {filtered.map((q) => {
            const active = q.id === activeQuestionId;
            const solved = solvedIds.has(q.id);
            const bm = bookmarkedIds.has(q.id);
            return (
              <div key={q.id} className="flex items-center gap-2 px-3 py-2.5" style={{ backgroundColor: active ? 'var(--bg-elevated)' : 'transparent', borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(q.id);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                    {solved ? <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} /> : <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--border)' }} />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium" style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}>
                      {q.title}
                    </p>
                    <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {q.id} · {q.topic} · {q.difficulty}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={bm ? `Remove bookmark ${q.title}` : `Bookmark ${q.title}`}
                  onClick={() => onToggleBookmark(q.id)}
                  className="ide-icon-btn grid h-7 w-7 shrink-0 place-items-center rounded-[4px] cursor-pointer"
                  style={{ color: bm ? 'var(--warn)' : 'var(--text-muted)' }}
                >
                  <Bookmark className="h-3.5 w-3.5" fill={bm ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
