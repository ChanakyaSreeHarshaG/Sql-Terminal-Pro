import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { resolveLessonBySlug } from '@/lib/curriculum/registry';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export async function generateMetadata({ params }: { params: Promise<{ lessonSlug: string }> }): Promise<Metadata> {
  const { lessonSlug } = await params;
  const lesson = resolveLessonBySlug('sql', lessonSlug);
  return {
    title: lesson ? `${lesson.title} | SQL Learning | SOZO Data Lab` : 'SQL Lesson | SOZO Data Lab',
    alternates: { canonical: `/sql/learn/${lessonSlug}` },
  };
}

export default async function SqlLessonPage({ params }: { params: Promise<{ lessonSlug: string }> }) {
  const { lessonSlug } = await params;
  const lesson = resolveLessonBySlug('sql', lessonSlug);
  if (!lesson) notFound();
  return (
    <SozoTerminalApp
      routeOverride={{
        shellView: 'workspace',
        module: 'sql',
        nav: 'learn',
        lessonId: lesson.id,
        questionId: lesson.firstExerciseId,
        backToListHref: '/sql/learn',
      }}
    />
  );
}
