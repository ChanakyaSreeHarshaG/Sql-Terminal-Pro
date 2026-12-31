import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import { PandasPracticeLanding } from '@/components/practice/PracticeLandingViews';

export const metadata: Metadata = {
  title: 'Pandas Practice | SOZO Data Lab',
  description: '100 DataFrame exercises organized directly across 10 focused Pandas topics.',
  alternates: { canonical: '/pandas/practice' },
};

export default function PandasPracticePage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <PandasPracticeLanding />
    </div>
  );
}
