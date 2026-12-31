import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import { SQL_PATTERN_SLUGS } from '@/lib/curriculum/registry';

export const metadata: Metadata = {
  title: 'SQL Interview Patterns | SOZO Data Lab',
  description: '20 recurring SQL interview patterns covering 200 analytical challenges.',
  alternates: { canonical: '/sql/practice/patterns' },
};

export default function SqlPatternsIndexPage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-[1080px] space-y-6 px-4 py-8 sm:px-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
          <Link href="/" className="hover:underline">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <Link href="/sql" className="hover:underline">SQL</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <Link href="/sql/practice" className="hover:underline">Practice</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>Interview Patterns</span>
        </nav>

        <header className="space-y-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em]">SQL Interview Patterns</h1>
          <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
            Master {SQL_PATTERN_SLUGS.length} recurring analytical SQL patterns across 200 challenges.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SQL_PATTERN_SLUGS.map((p) => (
            <Link
              key={p.id}
              href={p.href}
              className="group flex flex-col justify-between gap-4 rounded-[9px] border p-5 transition-colors hover:border-[var(--accent)]"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
                  <span>PATTERN {String(p.number).padStart(2, '0')}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{p.count} Qs</span>
                </div>
                <h2 className="text-[15.5px] font-semibold">{p.name}</h2>
                <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{p.description}</p>
              </div>
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  {p.easy}E · {p.medium}M · {p.hard}H
                </span>
                <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent)' }}>
                  Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
        </div>
      </main>
    </div>
  );
}
