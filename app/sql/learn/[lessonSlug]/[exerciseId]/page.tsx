import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID, resolveLessonBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ lessonSlug: string; exerciseId: string }> }): Promise<Metadata> {
  const { lessonSlug, exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'SQL Exercise | SOZO Data Lab',
    alternates: { canonical: `/sql/learn/${lessonSlug}/${exerciseId}` },
  };
}

export default async function SqlLearnExercisePage({ params }: { params: Promise<{ lessonSlug: string; exerciseId: string }> }) {
  const { lessonSlug, exerciseId } = await params;
  const lesson = resolveLessonBySlug('sql', lessonSlug);
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!lesson || !ex || ex.tech !== 'sql' || ex.mode !== 'learn' || ex.lessonSlug !== lesson.slug) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'sql',
        nav: 'learn',
        lessonId: lesson.id,
        questionId: ex.id,
        backToListHref: lesson.href,
        backToListLabel: 'SQL Learn',
      }}
    />
  );
}
