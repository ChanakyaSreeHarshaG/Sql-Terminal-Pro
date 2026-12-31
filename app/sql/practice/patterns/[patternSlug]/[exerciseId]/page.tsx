import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID, resolvePatternBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ patternSlug: string; exerciseId: string }> }): Promise<Metadata> {
  const { patternSlug, exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'SQL Pattern Exercise | SOZO Data Lab',
    alternates: { canonical: `/sql/practice/patterns/${patternSlug}/${exerciseId}` },
  };
}

export default async function SqlPatternExercisePage({ params }: { params: Promise<{ patternSlug: string; exerciseId: string }> }) {
  const { patternSlug, exerciseId } = await params;
  const pat = resolvePatternBySlug(patternSlug);
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!pat || !ex || ex.tech !== 'sql' || ex.track !== 'patterns' || ex.patternSlug !== pat.slug) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'sql',
        nav: 'practice',
        sqlTrack: 'patterns',
        patternId: pat.id,
        questionId: ex.id,
        backToListHref: pat.href,
        backToListLabel: `Pattern ${pat.number}`,
      }}
    />
  );
}
