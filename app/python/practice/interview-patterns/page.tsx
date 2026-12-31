import type { Metadata } from 'next';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack } from '@/lib/curriculum/registry';

export const metadata: Metadata = {
  title: 'Python Interview Patterns | SOZO Data Lab',
  description: '120 Python algorithmic and problem-solving interview pattern challenges.',
  alternates: { canonical: '/python/practice/interview-patterns' },
};

export default function PythonInterviewPatternsPage() {
  const items = getExercisesByTrack('python', 'interview-patterns');
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title="Python Interview Patterns"
        subtitle="Sharpen algorithmic problem solving across two pointers, sliding windows, hash maps, stacks, trees, greedy, and DP."
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'Python', href: '/python' },
          { label: 'Practice', href: '/python/practice' },
          { label: 'Interview Patterns' },
        ]}
        exercises={items}
        solvedStorageKey="sozo_python_solved_v1"
        bookmarkStorageKey="sozo_python_bookmarks_v1"
      />
    </div>
  );
}
