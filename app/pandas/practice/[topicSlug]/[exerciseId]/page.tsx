import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID, resolvePandasTopicBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ topicSlug: string; exerciseId: string }> }): Promise<Metadata> {
  const { topicSlug, exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'Pandas Exercise | SOZO Data Lab',
    alternates: { canonical: `/pandas/practice/${topicSlug}/${exerciseId}` },
  };
}

export default async function PandasExercisePage({ params }: { params: Promise<{ topicSlug: string; exerciseId: string }> }) {
  const { topicSlug, exerciseId } = await params;
  const topic = resolvePandasTopicBySlug(topicSlug);
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!topic || !ex || ex.tech !== 'pandas' || ex.topicSlug !== topic.slug) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'pandas',
        nav: 'practice',
        questionId: ex.id,
        backToListHref: topic.href,
        backToListLabel: topic.name,
      }}
    />
  );
}
