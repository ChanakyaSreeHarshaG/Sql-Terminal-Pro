import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ exerciseId: string }> }): Promise<Metadata> {
  const { exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'SQL Exercise | SOZO Data Lab',
    alternates: { canonical: `/sql/practice/standard/${exerciseId}` },
  };
}

export default async function SqlStandardExercisePage({ params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!ex || ex.tech !== 'sql' || ex.track !== 'standard') notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'sql',
        nav: 'practice',
        sqlTrack: 'standard',
        questionId: ex.id,
        backToListHref: '/sql/practice/standard',
        backToListLabel: 'Core SQL',
      }}
    />
  );
}
