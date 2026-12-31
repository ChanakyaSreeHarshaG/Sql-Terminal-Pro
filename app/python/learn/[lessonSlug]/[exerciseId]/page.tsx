import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { REGISTRY_BY_ID, resolveLessonBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ lessonSlug: string; exerciseId: string }> }): Promise<Metadata> {
  const { lessonSlug, exerciseId } = await params;
  const ex = REGISTRY_BY_ID.get(exerciseId);
  return {
    title: ex ? `${ex.title} | SOZO Data Lab` : 'Python Exercise | SOZO Data Lab',
    alternates: { canonical: `/python/learn/${lessonSlug}/${exerciseId}` },
  };
}

export default async function PythonLearnExercisePage({ params }: { params: Promise<{ lessonSlug: string; exerciseId: string }> }) {
  const { lessonSlug, exerciseId } = await params;
  const les = resolveLessonBySlug('python', lessonSlug);
  const ex = REGISTRY_BY_ID.get(exerciseId);
  if (!les || !ex || ex.tech !== 'python' || ex.mode !== 'learn' || ex.lessonSlug !== les.slug) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'python',
        nav: 'learn',
        lessonId: les.id,
        questionId: ex.id,
        backToListHref: les.href,
        backToListLabel: 'Python Learn',
      }}
    />
  );
}
