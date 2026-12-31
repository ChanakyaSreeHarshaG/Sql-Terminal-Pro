import Link from 'next/link';
import SozoAppHeader from '@/components/routing/SozoAppHeader';

export default function NotFound() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-[600px] flex-col items-start justify-center gap-4 px-6 py-16">
        <span className="font-mono text-[12px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
          404 · Route not found
        </span>
        <h1 className="text-[28px] font-semibold tracking-[-0.025em]">We could not find that exercise or page</h1>
        <p className="text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          The URL may have an invalid exercise ID, an outdated slug, or an unsupported technology combination.
          Your saved progress and drafts remain safely stored in your browser.
        </p>
        <div className="flex flex-wrap gap-2.5 pt-2">
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-[6px] px-4 text-[13px] font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            Go to Home
          </Link>
          <Link
            href="/sql/practice"
            className="inline-flex h-9 items-center rounded-[6px] border px-3.5 text-[13px] font-medium"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
          >
            SQL Practice
          </Link>
          <Link
            href="/python/practice"
            className="inline-flex h-9 items-center rounded-[6px] border px-3.5 text-[13px] font-medium"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
          >
            Python Practice
          </Link>
          <Link
            href="/pandas/practice"
            className="inline-flex h-9 items-center rounded-[6px] border px-3.5 text-[13px] font-medium"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
          >
            Pandas Practice
          </Link>
        </div>
        </div>
      </main>
    </div>
  );
}
