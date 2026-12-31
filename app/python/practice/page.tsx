import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import { PythonPracticeLanding } from '@/components/practice/PracticeLandingViews';

export const metadata: Metadata = {
  title: 'Python Practice | SOZO Data Lab',
  description: 'Practice Python Fundamentals (100), Interview Patterns (120), and Data Engineering (80).',
  alternates: { canonical: '/python/practice' },
};

export default function PythonPracticePage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <PythonPracticeLanding />
    </div>
  );
}
