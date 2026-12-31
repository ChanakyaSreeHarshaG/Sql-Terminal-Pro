import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack } from '@/lib/curriculum/registry';

export const metadata: Metadata = {
  title: 'Core SQL Practice | SOZO Data Lab',
  description: '72 independent, topic-based SQL challenges using Hospital and Enterprise datasets.',
  alternates: { canonical: '/sql/practice/standard' },
};

export default function SqlStandardLibraryPage() {
  const items = getExercisesByTrack('sql', 'standard');
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title="Core SQL Practice"
        subtitle="Strengthen SQL fundamentals through independent, topic-based challenges using realistic datasets."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'SQL', href: '/sql' },
          { label: 'Practice', href: '/sql/practice' },
          { label: 'Core SQL' },
        ]}
        exercises={items}
        solvedStorageKey="sql_terminal_solved_ids"
        bookmarkStorageKey="sql_terminal_bookmarks"
        useSkillGroups
      />
    </div>
  );
}
