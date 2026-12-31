import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack } from '@/lib/curriculum/registry';

export const metadata: Metadata = {
  title: 'Python Fundamentals | SOZO Data Lab',
  description: '100 Python fundamentals exercises covering variables, conditions, loops, strings, collections, functions, exceptions, and files.',
  alternates: { canonical: '/python/practice/fundamentals' },
};

export default function PythonFundamentalsPage() {
  const items = getExercisesByTrack('python', 'fundamentals');
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title="Python Fundamentals"
        subtitle="Build independent fluency across syntax, conditions, loops, strings, lists, dictionaries, functions, exceptions, and files."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'Python', href: '/python' },
          { label: 'Practice', href: '/python/practice' },
          { label: 'Fundamentals' },
        ]}
        exercises={items}
        solvedStorageKey="sozo_python_solved_v1"
        bookmarkStorageKey="sozo_python_bookmarks_v1"
      />
    </div>
  );
}
