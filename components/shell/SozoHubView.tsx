'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  Code2,
  LayoutGrid,
  Menu,
  Play,
  Timer,
  X,
} from 'lucide-react';
import { TechCardMark } from './SozoBrandMarks';
import {
  CURRICULUM_COUNTS,
  formatProgressPct,
  formatProgressWidth,
  loadHubRailExpanded,
  saveHubRailExpanded,
  type MeaningfulActivity,
} from '@/lib/learn/format';

interface SozoHubViewProps {
  tech: 'sql' | 'python' | 'pandas';
  counts: {
    learnLessons: number;
    learnTotal: number;
    learnSolved: number;
    practiceTotal: number;
    practiceSolved: number;
    savedCount: number;
    revisionDueCount: number;
  };
  continueInfo: {
    label: string;
    title: string;
    meta: string;
    completed: boolean;
    cta: string;
    onClick: () => void;
  };
  recentItems: MeaningfulActivity[];
  recommendedNextLesson?: { id: string; order: number; title: string; onClick: () => void } | null;
  onGoHome: () => void;
  onGoSaved: () => void;
  onGoProgress: () => void;
  onChangeTech: (tech: 'sql' | 'python' | 'pandas') => void;
  onOpenLearn: () => void;
  onOpenPractice: () => void;
  onOpenInterview: () => void;
  onResumeActivity: (act: MeaningfulActivity) => void;
}

export function SozoHubView({
  tech,
  counts,
  continueInfo,
  recentItems,
  recommendedNextLesson,
  onGoHome,
  onGoSaved,
  onGoProgress,
  onChangeTech,
  onOpenLearn,
  onOpenPractice,
  onOpenInterview,
  onResumeActivity,
}: SozoHubViewProps) {
  const [railExpanded, setRailExpanded] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setRailExpanded(loadHubRailExpanded()));
  }, []);

  const toggleRail = () => {
    setRailExpanded((v) => {
      const next = !v;
      saveHubRailExpanded(next);
      return next;
    });
  };

  const name = tech === 'sql' ? 'SQL' : tech === 'python' ? 'Python' : 'Pandas';
  const totalEx = counts.learnTotal + counts.practiceTotal;
  const totalDone = counts.learnSolved + counts.practiceSolved;
  const totalPctLabel = formatProgressPct(totalDone, totalEx);
  const totalPctWidth = formatProgressWidth(totalDone, totalEx);
  const accentTint = tech === 'sql' ? '#77b8ff' : tech === 'python' ? '#ffcf64' : '#b99afa';

  const navItems = [
    { id: 'overview', icon: LayoutGrid, label: 'Overview', active: true, onClick: () => setMobileDrawer(false) },
    ...(counts.learnTotal > 0
      ? [{ id: 'learn', icon: BookOpen, label: 'Learn', active: false, onClick: onOpenLearn }]
      : []),
    { id: 'practice', icon: Code2, label: 'Practice', active: false, onClick: onOpenPractice },
    { id: 'interview', icon: Timer, label: 'Mock Interview', active: false, onClick: onOpenInterview },
    { id: 'saved', icon: Bookmark, label: 'Saved', active: false, onClick: onGoSaved },
    { id: 'progress', icon: BarChart3, label: 'Progress', active: false, onClick: onGoProgress },
    { id: 'home', icon: ArrowLeft, label: 'Back to Home', active: false, onClick: onGoHome },
  ];

  const pathways = [
    ...(counts.learnTotal > 0
      ? [
          {
            id: 'learn',
            icon: BookOpen,
            title: 'Learn from zero',
            desc:
              tech === 'python'
                ? `${CURRICULUM_COUNTS.python.lessons} guided lessons covering print, variables, input, conditions, loops, collections, functions, exceptions and files.`
                : `${CURRICULUM_COUNTS.sql.lessons} guided lessons from databases and SELECT * through JOINs, CASE, subqueries, CTEs and window functions.`,
            meta: `${counts.learnSolved} / ${counts.learnTotal} exercises`,
            pct: formatProgressPct(counts.learnSolved, counts.learnTotal),
            cta: counts.learnSolved > 0 ? 'Continue' : 'Start',
            onClick: onOpenLearn,
          },
        ]
      : []),
    {
      id: 'practice',
      icon: Code2,
      title: 'Practice exercises',
      desc:
        tech === 'sql'
          ? `${CURRICULUM_COUNTS.sql.practiceExercises} independent SQL challenges across Standard Practice and 20 interview patterns with SQLite visualization.`
          : tech === 'python'
            ? `${CURRICULUM_COUNTS.python.practiceExercises} coding exercises spanning Fundamentals, Interview Patterns and Data Engineering with CPython tracing.`
            : `${CURRICULUM_COUNTS.pandas.practiceExercises} DataFrame challenges covering cleaning, grouping, merges, windows, time series and analytics.`,
      meta: `${counts.practiceSolved} / ${counts.practiceTotal} solved`,
      pct: formatProgressPct(counts.practiceSolved, counts.practiceTotal),
      cta: 'Practice',
      onClick: onOpenPractice,
    },
    {
      id: 'interview',
      icon: Timer,
      title: 'Mock interviews',
      desc: 'Timed assessments drawn strictly from verified curriculum items with attempt history, coaching and snapshot replay.',
      meta: 'Client-side timer & replay',
      pct: null,
      cta: 'Assess',
      onClick: onOpenInterview,
    },
  ];

  const hasPersonalized = recentItems.length > 0 || counts.revisionDueCount > 0 || Boolean(recommendedNextLesson);

  return (
    <div className="flex flex-1 overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      {/* Level 2 Collapsible Keyboard-Accessible Sidebar Rail (desktop) */}
      <aside
        aria-label={`${name} navigation`}
        className={`hidden md:flex shrink-0 flex-col border-r py-3 transition-all duration-150 ${railExpanded ? 'w-[196px] px-2.5' : 'w-[56px] items-center'}`}
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          onClick={toggleRail}
          aria-expanded={railExpanded}
          aria-label={railExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          title={railExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          className={`ide-icon-btn mb-3 flex h-8 items-center gap-2 rounded-[5px] cursor-pointer ${railExpanded ? 'px-2.5' : 'w-9 justify-center'}`}
          style={{ color: 'var(--text-secondary)' }}
        >
          <Menu className="h-4 w-4 shrink-0" />
          {railExpanded && <span className="text-[12px] font-medium">Collapse</span>}
        </button>

        {/* Compact Tech Switcher inside expanded/collapsed rail */}
        {railExpanded && (
          <div className="mb-3 px-1">
            <label htmlFor="hub-tech-switch" className="mb-1 block font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Technology
            </label>
            <select
              id="hub-tech-switch"
              value={tech}
              onChange={(e) => onChangeTech(e.target.value as 'sql' | 'python' | 'pandas')}
              className="w-full rounded-[5px] border px-2 py-1.5 text-[12.5px] font-medium cursor-pointer"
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
        )}

        <nav aria-label={`${name} destinations`} className="flex w-full flex-col gap-1">
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-current={item.active ? 'page' : undefined}
                onClick={item.onClick}
                className={`ide-icon-btn flex h-9 items-center gap-2.5 rounded-[5px] text-[13px] font-medium cursor-pointer ${railExpanded ? 'px-2.5' : 'mx-auto w-9 justify-center'}`}
                style={{
                  color: item.active ? 'var(--accent)' : 'var(--text-secondary)',
                  backgroundColor: item.active ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {railExpanded && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          <hr className="my-2 border-0 border-t" style={{ borderColor: 'var(--border)' }} />

          {navItems.slice(4).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={item.onClick}
                className={`ide-icon-btn flex h-9 items-center gap-2.5 rounded-[5px] text-[13px] font-medium cursor-pointer ${railExpanded ? 'px-2.5' : 'mx-auto w-9 justify-center'}`}
                style={{ color: 'var(--text-secondary)' }}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {railExpanded && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile slide-in Hub navigation drawer */}
      {mobileDrawer && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setMobileDrawer(false); }}
        >
          <div className="flex h-full w-[260px] flex-col border-r p-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
            <div className="mb-3 flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border)' }}>
              <span className="text-[14px] font-semibold">{name} Hub</span>
              <button type="button" onClick={() => setMobileDrawer(false)} aria-label="Close navigation menu" className="ide-icon-btn p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { setMobileDrawer(false); item.onClick(); }}
                    className="flex w-full items-center gap-2.5 rounded-[5px] px-3 py-2.5 text-left text-[13.5px] font-medium cursor-pointer"
                    style={{
                      color: item.active ? 'var(--accent)' : 'var(--text-primary)',
                      backgroundColor: item.active ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main 4-Section Hub Overview */}
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[980px] space-y-6">
          {/* Breadcrumb + Mobile Drawer Trigger + Mobile Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`Open ${name} menu`}
                onClick={() => setMobileDrawer(true)}
                className="ide-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-[5px] border md:hidden cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
              >
                <Menu className="h-4 w-4" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                <button type="button" onClick={onGoHome} className="hover:underline cursor-pointer">
                  Home
                </button>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{name}</span>
              </nav>
            </div>

            <select
              aria-label="Switch technology"
              value={tech}
              onChange={(e) => onChangeTech(e.target.value as 'sql' | 'python' | 'pandas')}
              className="rounded-[5px] border px-2.5 py-1.5 text-[12.5px] font-medium md:hidden cursor-pointer"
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

          {/* Section A — Technology Overview */}
          <section
            aria-label={`${name} overview`}
            className="flex flex-col justify-between gap-5 rounded-[11px] border p-5 sm:flex-row sm:items-center sm:p-6"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-start gap-4">
              <TechCardMark tech={tech} size={46} />
              <div className="space-y-1">
                <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">{name}</h1>
                <p className="max-w-[500px] text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
                  {tech === 'sql'
                    ? 'Relational querying from your first SELECT to joins, CTEs, window functions and business analysis.'
                    : tech === 'python'
                      ? 'From print() and stdin/stdout programs to algorithms, data pipelines and clean Python functions.'
                      : 'DataFrame cleaning, grouping, merges, time-series analysis and real business transformations.'}
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {counts.learnLessons > 0 && <span>{counts.learnLessons} beginner lessons</span>}
                  {counts.learnTotal > 0 && <span>{counts.learnTotal} learning exercises</span>}
                  <span>{counts.practiceTotal} practice exercises</span>
                  <span>{totalEx} total exercises</span>
                </div>
              </div>
            </div>

            <div className="w-full shrink-0 space-y-1.5 sm:w-[200px]">
              <div className="flex items-center justify-between font-mono text-[11.5px] tabular-nums">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {totalDone} / {totalEx} solved
                </span>
                <span style={{ color: accentTint }}>{totalPctLabel}</span>
              </div>
              <div className="h-[5px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="h-full transition-all duration-200" style={{ width: `${totalPctWidth}%`, backgroundColor: accentTint }} />
              </div>
            </div>
          </section>

          {/* Section B — Continue Learning / Recommended Starting Point */}
          <section
            aria-label={continueInfo.label}
            className="flex flex-col justify-between gap-4 rounded-[10px] border p-5 sm:flex-row sm:items-center"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}
          >
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--accent)' }}>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>{continueInfo.label}</span>
              </div>
              <h2 className="truncate text-[18px] font-semibold">{continueInfo.title}</h2>
              <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                {continueInfo.meta}
                {continueInfo.completed ? ' · Completed' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={continueInfo.onClick}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[6px] px-4 text-[13px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <span>{continueInfo.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </section>

          {/* Section C — Learning Modes */}
          <section aria-label="Learning modes" className="space-y-3">
            <h2 className="text-[14px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Learning modes
            </h2>
            <div className={`grid grid-cols-1 gap-4 ${pathways.length === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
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
                      <h3 className="text-[16.5px] font-semibold">{p.title}</h3>
                      <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {p.desc}
                      </p>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                        {p.meta}
                        {p.pct ? ` · ${p.pct}` : ''}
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
          </section>

          {/* Section D — Personalized Learning (ONLY rendered when genuine data exists!) */}
          {hasPersonalized && (
            <section aria-label="Personalized learning" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {recommendedNextLesson && (
                <div className="flex flex-col justify-between gap-3 rounded-[10px] border p-4" style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}>
                  <div className="space-y-1">
                    <div className="font-mono text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                      Recommended next lesson
                    </div>
                    <div className="text-[15px] font-semibold">
                      {String(recommendedNextLesson.order).padStart(2, '0')} · {recommendedNextLesson.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={recommendedNextLesson.onClick}
                    className="inline-flex w-fit items-center gap-1 text-[12.5px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Open lesson <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {counts.revisionDueCount > 0 && (
                <div className="flex flex-col justify-between gap-3 rounded-[10px] border p-4" style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}>
                  <div className="space-y-1">
                    <div className="font-mono text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--warn)' }}>
                      Revision queue
                    </div>
                    <div className="text-[15px] font-semibold">
                      {counts.revisionDueCount} topic{counts.revisionDueCount === 1 ? '' : 's'} due for review
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGoProgress}
                    className="inline-flex w-fit items-center gap-1 text-[12.5px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Review in Progress <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {recentItems.length > 0 && (
                <div className="space-y-2 rounded-[10px] border p-4 md:col-span-2" style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}>
                  <div className="font-mono text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Recently active in {name}
                  </div>
                  <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                    {recentItems.slice(0, 4).map((act) => (
                      <button
                        key={`${act.tech}-${act.exerciseId}`}
                        type="button"
                        onClick={() => onResumeActivity(act)}
                        className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px] cursor-pointer"
                      >
                        <span className="truncate font-medium">{act.title}</span>
                        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px]" style={{ color: act.completed ? 'var(--accent)' : 'var(--text-muted)' }}>
                          {act.completed && <Check className="h-3 w-3" />}
                          {act.completed ? 'Done' : 'In progress'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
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
            Bookmarked SQL, Python and Pandas challenges stored locally in your browser.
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
