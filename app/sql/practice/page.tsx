import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import { SqlPracticeLanding } from '@/components/practice/PracticeLandingViews';

export const metadata: Metadata = {
  title: 'SQL Practice | SOZO Data Lab',
  description: 'Choose between Core SQL Practice (72 exercises) and SQL Interview Patterns (200 exercises across 20 patterns).',
  alternates: { canonical: '/sql/practice' },
};

export default function SqlPracticePage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <SqlPracticeLanding />
    </div>
  );
}
