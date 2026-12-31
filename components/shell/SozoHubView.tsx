'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  ChevronRight,
  Code2,
  LayoutGrid,
  Menu,
  Timer,
} from 'lucide-react';
import { TechCardMark } from './SozoBrandMarks';

interface SozoHubViewProps {
  tech: 'sql' | 'python' | 'pandas';
  counts: {
    learnTotal: number;
    learnSolved: number;
    practiceTotal: number;
    practiceSolved: number;
  };
  onGoHome: () => void;
  onChangeTech: (tech: 'sql' | 'python' | 'pandas') => void;
  onOpenLearn: () => void;
  onOpenPractice: () => void;
  onOpenInterview: () => void;
}

export function SozoHubView({
  tech,
  counts,
  onGoHome,
  onChangeTech,
  onOpenLearn,
  onOpenPractice,
  onOpenInterview,
}: SozoHubViewProps) {
  const [railExpanded, setRailExpanded] = useState(false);
  const name = tech === 'sql' ? 'SQL' : tech === 'python' ? 'Python' : 'Pandas';

  const pathways = [
    ...(counts.learnTotal > 0
      ? [
          {
            id: 'learn',
            icon: BookOpen,
            title: 'Learn from zero',
            desc:
              tech === 'python'
                ? '22 guided lessons covering print, variables, input, conditions, loops, collections, functions, exceptions and files.'
                : '20 guided lessons from databases and SELECT * through JOINs, CASE, subqueries, CTEs and window functions.',
            meta: `${counts.learnSolved} / ${counts.learnTotal} lessons completed`,
            cta: counts.learnSolved > 0 ? 'Continue learning' : 'Start learning',
            onClick: onOpenLearn,
          },
        ]
      : []),
    {
      id: 'practice',
      icon: Code2,
      title: 'Practice',
      desc:
        tech === 'sql'
          ? '272 independent SQL challenges across Standard Practice and 20 real interview patterns with SQLite visualization.'
          : tech === 'python'
            ? '300 coding exercises spanning Fundamentals, Interview Patterns and Data Engineering with CPython tracing.'
            : '100 DataFrame challenges covering cleaning, grouping, merges, windows, time series and business analytics.',
      meta: `${counts.practiceSolved} / ${counts.practiceTotal} solved`,
      cta: 'Open practice',
      onClick: onOpenPractice,
    },
    {
      id: 'interview',
      icon: Timer,
      title: 'Mock interview',
      desc: 'Timed assessments using verified curriculum items with full attempt history, coaching and snapshot replay.',
      meta: 'Client-side timer & replay',
      cta: 'Start assessment',
      onClick: onOpenInterview,
    },
  ];

  return (
    <div className="flex flex-1 overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      {/* Compact Collapsible Keyboard-Accessible Rail (hidden on mobile) */}
      <aside
        aria-label="Technology navigation rail"
        className={`hidden md:flex shrink-0 flex-col border-r py-3 transition-all duration-150 ${railExpanded ? 'w-[178px] px-2.5' : 'w-[52px] items-center'}`}
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          onClick={() => setRailExpanded((v) => !v)}
          aria-expanded={railExpanded}
          aria-label="Toggle sidebar labels"
          className={`ide-icon-btn mb-3 flex h-8 items-center gap-2 rounded-[5px] cursor-pointer ${railExpanded ? 'px-2' : 'w-8 justify-center'}`}
          style={{ color: 'var(--text-secondary)' }}
        >
          <Menu className="h-4 w-4 shrink-0" />
          {railExpanded && <span className="text-[12.5px] font-medium">Collapse</span>}
        </button>

        <div className="flex w-full flex-col gap-1">
          {[
            { icon: LayoutGrid, label: 'Overview', active: true, onClick: () => undefined },
            ...(counts.learnTotal > 0 ? [{ icon: BookOpen, label: 'Learn', active: false, onClick: onOpenLearn }] : []),
            { icon: Code2, label: 'Practice', active: false, onClick: onOpenPractice },
            { icon: Timer, label: 'Interview', active: false, onClick: onOpenInterview },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                title={item.label}
                onClick={item.onClick}
                className={`ide-icon-btn flex h-9 items-center gap-2.5 rounded-[5px] text-[13px] font-medium cursor-pointer ${railExpanded ? 'px-2.5' : 'mx-auto w-9 justify-center'}`}
                style={{
                  color: item.active ? 'var(--accent)' : 'var(--text-secondary)',
                  backgroundColor: item.active ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {railExpanded && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Hub Overview */}
      <main className="flex-1 overflow-y-auto px-4 py-7 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-[960px] space-y-8">
          {/* Breadcrumb + Tech Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <button type="button" onClick={onGoHome} className="hover:underline cursor-pointer">
                Home
              </button>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{name}</span>
            </nav>

            <select
              aria-label="Change technology"
              value={tech}
              onChange={(e) => onChangeTech(e.target.value as 'sql' | 'python' | 'pandas')}
              className="rounded-[5px] border px-2.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="sql">SQL</option>
              <option value="python">Python</option>
              <option value="pandas">Pandas</option>
            </select>
          </div>

          {/* Hub Header */}
          <div className="flex items-center gap-4">
            <TechCardMark tech={tech} size={46} />
            <div>
              <h1 className="text-[26px] font-semibold tracking-[-0.025em]">{name}</h1>
              <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
                {counts.learnTotal > 0
                  ? `${counts.learnTotal} guided lessons · ${counts.practiceTotal} practice challenges · timed mock interviews`
                  : `${counts.practiceTotal} DataFrame practice challenges · timed mock interviews`}
              </p>
            </div>
          </div>

          {/* Pathway Cards */}
          <div className={`grid grid-cols-1 gap-4 ${pathways.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
            {pathways.map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={p.onClick}
                  className="group flex flex-col justify-between rounded-[10px] border p-5 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-sidebar)',
                    borderColor: p.id === 'learn' ? 'var(--accent)' : 'var(--border)',
                  }}
                >
                  <div className="space-y-2.5">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-[7px]"
                      style={{
                        backgroundColor: p.id === 'learn' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        color: p.id === 'learn' ? 'var(--accent)' : 'var(--text-primary)',
                      }}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <h2 className="text-[17px] font-semibold">{p.title}</h2>
                    <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {p.desc}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                      {p.meta}
                    </span>
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 font-semibold" style={{ color: 'var(--accent)' }}>
                      {p.cta}
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

export interface SavedBookmarkItem {
  id: string;
  tech: 'sql' | 'python' | 'pandas';
  title: string;
  subtitle: string;
}

export function SozoSavedView({
  items,
  onOpen,
  onGoHome,
}: {
  items: SavedBookmarkItem[];
  onOpen: (item: SavedBookmarkItem) => void;
  onGoHome: () => void;
}) {
  return (
    <main
      className="flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-12"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-[820px] space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em]">Saved exercises</h1>
          <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
            Bookmarked SQL, Python and Pandas challenges saved locally in your browser.
          </p>
        </div>

        {items.length === 0 ? (
          <div
            className="flex flex-col items-start gap-3 rounded-[10px] border p-6"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <Bookmark className="h-5 w-5" style={{ color: 'var(--text-muted)' }} />
            <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
              No exercises bookmarked yet. Use the bookmark icon inside any Practice exercise to save it here.
            </p>
            <button
              type="button"
              onClick={onGoHome}
              className="rounded-[6px] px-3.5 py-1.5 text-[12.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              Browse technologies
            </button>
          </div>
        ) : (
          <div className="divide-y rounded-[10px] border" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            {items.map((it) => (
              <button
                key={`${it.tech}-${it.id}`}
                type="button"
                onClick={() => onOpen(it)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-black/10 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {it.title}
                  </div>
                  <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {it.tech.toUpperCase()} · {it.subtitle}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
