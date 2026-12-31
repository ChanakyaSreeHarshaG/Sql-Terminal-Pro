'use client';

import React from 'react';
import { ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import { SozoHeroWave, TechCardMark } from './SozoBrandMarks';

export interface HomeTechSummary {
  id: 'sql' | 'python' | 'pandas';
  name: string;
  description: string;
  solved: number;
  total: number;
  practiceTotal: number;
  learnTotal: number;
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
  onOpenHub: (tech: 'sql' | 'python' | 'pandas') => void;
}

export default function SozoHomeView({
  isReturningUser,
  resumeTarget,
  cards,
  onOpenHub,
}: SozoHomeViewProps) {
  return (
    <main
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-[1060px] space-y-7">
        {/* Clean Greeting (generic — never hardcodes a fabricated name) */}
        <div className="space-y-2">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">
            {isReturningUser ? 'Welcome back' : 'Welcome to SOZO Data Lab'}
            <span style={{ color: 'var(--accent)' }}>.</span>
          </h1>
          <p className="text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
            {isReturningUser
              ? 'Pick up where you left off or explore a new topic.'
              : 'Learn SQL, Python and Pandas from zero — or jump straight into practice and mock interviews.'}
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
          <div className="relative z-10 max-w-[500px] space-y-3">
            <div
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--accent)' }}
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>{resumeTarget.label}</span>
            </div>
            <h2 className="text-[24px] font-semibold tracking-[-0.025em] sm:text-[28px]">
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
        <section aria-label="Choose a technology" className="space-y-4">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
            Choose a technology
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {cards.map((card) => {
              const pct = card.total > 0 ? Math.round((card.solved / card.total) * 100) : 0;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onOpenHub(card.id)}
                  className="group flex min-h-[186px] flex-col justify-between rounded-[11px] border p-5 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-sidebar)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <TechCardMark tech={card.id} size={42} />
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
                    </div>
                  </div>

                  <div className="mt-6 space-y-2">
                    <div
                      className="flex items-center justify-between font-mono text-[11.5px] tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>
                        {card.solved} / {card.total} exercises
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div
                      className="h-[4px] w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                      aria-hidden="true"
                    >
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${pct}%`,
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

        <footer
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-[12px]"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          <span>
            SOZO Data Lab · Browser-local execution · {cards.reduce((a, c) => a + c.total, 0)} verified exercises
          </span>
          <span>SQLite WASM · Pyodide CPython · Pandas 2.2.3</span>
        </footer>
      </div>
    </main>
  );
}
