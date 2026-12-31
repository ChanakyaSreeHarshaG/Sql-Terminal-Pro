'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Code2, Search, Timer, X } from 'lucide-react';
import {
  ALL_REGISTRY_EXERCISES,
  PANDAS_TOPICS,
  PYTHON_LEARN_LESSONS,
  SQL_LEARN_LESSONS,
  SQL_PATTERN_SLUGS,
} from '@/lib/curriculum/registry';

interface SearchResult {
  id: string;
  kind: 'tech' | 'lesson' | 'topic' | 'pattern' | 'exercise';
  title: string;
  meta: string;
  href: string;
}

const STATIC_TECH: SearchResult[] = [
  { id: 't-sql', kind: 'tech', title: 'SQL Hub', meta: 'Technology · Learn, Practice & Interviews', href: '/sql' },
  { id: 't-py', kind: 'tech', title: 'Python Hub', meta: 'Technology · Learn, Practice & Interviews', href: '/python' },
  { id: 't-pd', kind: 'tech', title: 'Pandas Hub', meta: 'Technology · Practice & Interviews', href: '/pandas' },
  { id: 't-sp', kind: 'tech', title: 'SQL Practice Selection', meta: 'Core SQL Practice & Interview Patterns', href: '/sql/practice' },
  { id: 't-pp', kind: 'tech', title: 'Python Practice Selection', meta: 'Fundamentals, Interview Patterns & Data Engineering', href: '/python/practice' },
  { id: 't-dp', kind: 'tech', title: 'Pandas Practice Topics', meta: '10 DataFrame topic libraries', href: '/pandas/practice' },
];

export default function GlobalSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setQuery('');
      inputRef.current?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...STATIC_TECH,
        ...SQL_PATTERN_SLUGS.slice(0, 4).map((p) => ({
          id: p.id,
          kind: 'pattern' as const,
          title: `Pattern ${p.number}: ${p.name}`,
          meta: `SQL Pattern · ${p.count} questions`,
          href: p.href,
        })),
      ];
    }

    const out: SearchResult[] = [];
    for (const s of STATIC_TECH) {
      if (s.title.toLowerCase().includes(q) || s.meta.toLowerCase().includes(q)) out.push(s);
    }
    for (const l of [...SQL_LEARN_LESSONS, ...PYTHON_LEARN_LESSONS]) {
      if (l.title.toLowerCase().includes(q) || l.id.toLowerCase().includes(q)) {
        out.push({
          id: l.id,
          kind: 'lesson',
          title: l.title,
          meta: `${l.tech.toUpperCase()} Learn · Lesson ${l.order}`,
          href: l.href,
        });
      }
    }
    for (const p of SQL_PATTERN_SLUGS) {
      if (p.name.toLowerCase().includes(q) || p.slug.includes(q)) {
        out.push({
          id: p.id,
          kind: 'pattern',
          title: `Pattern ${p.number}: ${p.name}`,
          meta: `SQL Pattern · ${p.count} questions`,
          href: p.href,
        });
      }
    }
    for (const t of PANDAS_TOPICS) {
      if (t.name.toLowerCase().includes(q)) {
        out.push({
          id: t.slug,
          kind: 'topic',
          title: t.name,
          meta: `Pandas Topic · ${t.count} exercises`,
          href: t.href,
        });
      }
    }
    for (const ex of ALL_REGISTRY_EXERCISES) {
      if (out.length >= 24) break;
      if (
        ex.title.toLowerCase().includes(q) ||
        ex.id.toLowerCase().includes(q) ||
        ex.topic.toLowerCase().includes(q)
      ) {
        out.push({
          id: ex.id,
          kind: 'exercise',
          title: ex.title,
          meta: `${ex.tech.toUpperCase()} · ${ex.track} · ${ex.difficulty} · ${ex.id}`,
          href: ex.href,
        });
      }
    }
    return out.slice(0, 24);
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center p-4 pt-[12vh]"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.62)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global curriculum search"
        className="flex w-full max-w-[600px] flex-col overflow-hidden rounded-[10px] border"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
        }}
      >
        <div className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search technologies, lessons, patterns, topics, or exercise IDs…"
            aria-label="Search curriculum"
            className="w-full bg-transparent text-[14px] outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-[4px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
              No matching lessons, topics, or exercises found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <ul role="list" className="space-y-0.5">
              {results.map((r) => {
                const Icon = r.kind === 'lesson' ? BookOpen : r.kind === 'pattern' ? Timer : Code2;
                return (
                  <li key={`${r.kind}-${r.id}`}>
                    <Link
                      href={r.href}
                      onClick={onClose}
                      className="flex items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 transition-colors hover:bg-black/15"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" style={{ color: r.kind === 'tech' ? 'var(--accent)' : 'var(--text-muted)' }} aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-medium">{r.title}</div>
                          <div className="truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{r.meta}</div>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-4 py-2 font-mono text-[11px]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)', backgroundColor: 'var(--bg-panel)' }}
        >
          <span>Local metadata search · zero runtime loading</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
