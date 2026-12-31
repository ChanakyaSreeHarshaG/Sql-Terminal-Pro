'use client';

import React from 'react';
import { ArrowRight, ArrowUpRight, Check, Clock, Play } from 'lucide-react';
import { SozoHeroWave, TechCardMark } from './SozoBrandMarks';
import { CURRICULUM_COUNTS, formatProgressPct, formatProgressWidth, type MeaningfulActivity } from '@/lib/learn/format';

export interface HomeTechSummary {
  id: 'sql' | 'python' | 'pandas';
  name: string;
  description: string;
  solved: number;
  total: number;
  learnLessons: number;
  learnTotal: number;
  practiceTotal: number;
  tint: string;
}

export interface HomeResumeTarget {
  label: string;
  title: string;
  meta: string;
  ctaLabel: string;
  onClick: () => void;
}

interface SozoHomeViewProps {
  isReturningUser: boolean;
  resumeTarget: HomeResumeTarget;
  cards: HomeTechSummary[];
  recentActivity: MeaningfulActivity[];
  onOpenHub: (tech: 'sql' | 'python' | 'pandas') => void;
  onResumeActivity: (act: MeaningfulActivity) => void;
}

export default function SozoHomeView({
  isReturningUser,
  resumeTarget,
  cards,
  recentActivity,
  onOpenHub,
  onResumeActivity,
}: SozoHomeViewProps) {
  return (
    <main
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-[1060px] space-y-7">
        {/* Clean Greeting — generic when no user name is stored */}
        <div className="space-y-1.5">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">
            {isReturningUser ? 'Welcome back' : 'Welcome to SOZO Data Lab'}
            <span style={{ color: 'var(--accent)' }}>.</span>
          </h1>
          <p className="text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
            {isReturningUser
              ? 'Pick up where you left off or explore a new topic.'
              : 'Learn SQL and Python from zero, practise real challenges, and prepare with mock interviews.'}
          </p>
        </div>

        {/* Hero Continue / Start Card with Subtle Animated Wave Ribbon */}
        <section
          aria-label={isReturningUser ? 'Continue learning' : 'Get started'}
          className="relative overflow-hidden rounded-[12px] border px-6 py-6 sm:px-8 sm:py-8"
          style={{
            backgroundColor: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <SozoHeroWave />
          <div className="relative z-10 max-w-[520px] space-y-2.5">
            <div
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--accent)' }}
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>{resumeTarget.label}</span>
            </div>
            <h2 className="text-[23px] font-semibold tracking-[-0.025em] sm:text-[27px]">
              {resumeTarget.title}
            </h2>
            <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
              {resumeTarget.meta}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={resumeTarget.onClick}
                className="inline-flex h-[40px] items-center gap-2 rounded-[7px] px-5 text-[13.5px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                <span>{resumeTarget.ctaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Choose a Technology — 3 Real Live-Count Cards */}
        <section aria-label="Choose a technology" className="space-y-3.5">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
            Choose a technology
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {cards.map((card) => {
              const pctLabel = formatProgressPct(card.solved, card.total);
              const pctWidth = formatProgressWidth(card.solved, card.total);
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onOpenHub(card.id)}
                  className="group flex min-h-[198px] flex-col justify-between rounded-[11px] border p-5 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-sidebar)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between">
                      <TechCardMark tech={card.id} size={40} />
                      <ArrowUpRight
                        className="h-5 w-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </div>
                    <div>
                      <h3 className="text-[19px] font-semibold tracking-[-0.02em]">
                        {card.name}
                      </h3>
                      <p className="mt-1 text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {card.description}
                      </p>
                      <p className="mt-1.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {card.learnLessons > 0
                          ? `${card.learnLessons} lessons · ${card.learnTotal} learning · ${card.practiceTotal} practice`
                          : `${card.practiceTotal} practice exercises`}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 space-y-2">
                    <div
                      className="flex items-center justify-between font-mono text-[11.5px] tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>
                        {card.solved} / {card.total} exercises
                      </span>
                      <span>{pctLabel}</span>
                    </div>
                    <div
                      className="h-[4px] w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                      aria-hidden="true"
                    >
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${pctWidth}%`,
                          backgroundColor: card.tint,
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Genuine Recent Activity (hidden when empty — never shows fake data!) */}
        {recentActivity.length > 0 && (
          <section aria-label="Recent activity" className="space-y-3">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
              Recent activity
            </h2>
            <div
              className="divide-y rounded-[10px] border"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              {recentActivity.slice(0, 4).map((act) => (
                <button
                  key={`${act.tech}-${act.exerciseId}`}
                  type="button"
                  onClick={() => onResumeActivity(act)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-black/5 cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                        {act.title}
                      </span>
                      {act.completed && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          <Check className="h-2.5 w-2.5" /> Done
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <span>{act.tech.toUpperCase()}</span>
                      <span>·</span>
                      <span className="capitalize">{act.kind}</span>
                      {act.topic && (
                        <>
                          <span>·</span>
                          <span className="truncate">{act.topic}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <Clock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        <footer
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[12px]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          <span>
            SOZO Data Lab · {CURRICULUM_COUNTS.combined.lessons} lessons · {CURRICULUM_COUNTS.combined.totalExercises} exercises · Local browser execution
          </span>
          <span>SQLite WASM · Pyodide CPython · Pandas 2.2.3</span>
        </footer>
      </div>
    </main>
  );
}
