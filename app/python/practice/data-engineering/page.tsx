import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack } from '@/lib/curriculum/registry';

export const metadata: Metadata = {
  title: 'Python Data Engineering | SOZO Data Lab',
  description: '80 Python data engineering exercises spanning CSV, JSON, API processing, ETL cleaning, data quality, and logs.',
  alternates: { canonical: '/python/practice/data-engineering' },
};

export default function PythonDataEngPage() {
  const items = getExercisesByTrack('python', 'data-engineering');
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title="Python Data Engineering"
        subtitle="Practice real-world CSV, JSON, API pagination, ETL validation, cleaning, date transforms, and pipeline quality checks."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'Python', href: '/python' },
          { label: 'Practice', href: '/python/practice' },
          { label: 'Data Engineering' },
        ]}
        exercises={items}
        solvedStorageKey="sozo_python_solved_v1"
        bookmarkStorageKey="sozo_python_bookmarks_v1"
      />
    </div>
  );
}
