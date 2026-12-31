import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ exerciseId: string }> }): Promise<Metadata> {
  const { exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'Python Exercise | SOZO Data Lab',
    alternates: { canonical: `/python/practice/fundamentals/${exerciseId}` },
  };
}

export default async function PythonFundamentalExercisePage({ params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!ex || ex.tech !== 'python' || ex.track !== 'fundamentals') notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'python',
        nav: 'practice',
        questionId: ex.id,
        backToListHref: '/python/practice/fundamentals',
      }}
    />
  );
}
