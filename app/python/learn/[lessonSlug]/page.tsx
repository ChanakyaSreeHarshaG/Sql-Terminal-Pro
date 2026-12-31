import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { resolveLessonBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ lessonSlug: string }> }): Promise<Metadata> {
  const { lessonSlug } = await params;
  const les = resolveLessonBySlug('python', lessonSlug);
  return {
    title: les ? `${les.title} | Python Learning | SOZO Data Lab` : 'Python Lesson | SOZO Data Lab',
    alternates: { canonical: `/python/learn/${lessonSlug}` },
  };
}

export default async function PythonLessonPage({ params }: { params: Promise<{ lessonSlug: string }> }) {
  const { lessonSlug } = await params;
  const les = resolveLessonBySlug('python', lessonSlug);
  if (!les) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'python',
        nav: 'learn',
        lessonId: les.id,
        questionId: les.firstExerciseId,
        backToListHref: '/python/learn',
      }}
    />
  );
}
