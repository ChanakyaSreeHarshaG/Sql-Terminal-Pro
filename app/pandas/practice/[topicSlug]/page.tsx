import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack, resolvePandasTopicBySlug } from '@/lib/curriculum/registry';

export async function generateMetadata({ params }: { params: Promise<{ topicSlug: string }> }): Promise<Metadata> {
  const { topicSlug } = await params;
  const topic = resolvePandasTopicBySlug(topicSlug);
  return {
    title: topic ? `${topic.name} | Pandas Practice | SOZO Data Lab` : 'Pandas Topic | SOZO Data Lab',
    alternates: { canonical: `/pandas/practice/${topicSlug}` },
  };
}

export default async function PandasTopicPage({ params }: { params: Promise<{ topicSlug: string }> }) {
  const { topicSlug } = await params;
  const topic = resolvePandasTopicBySlug(topicSlug);
  if (!topic) notFound();
  const items = getExercisesByTrack('pandas', 'pandas').filter((e) => e.topicSlug === topic.slug);
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title={topic.name}
        subtitle={`${topic.count} exercises · ${topic.easy} Easy · ${topic.medium} Medium · ${topic.hard} Hard`}
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'Pandas', href: '/pandas' },
          { label: 'Practice', href: '/pandas/practice' },
          { label: topic.name },
        ]}
        exercises={items}
        solvedStorageKey="sozo_pandas_solved_v1"
        bookmarkStorageKey="sozo_pandas_bookmarks_v1"
      />
    </div>
  );
}
