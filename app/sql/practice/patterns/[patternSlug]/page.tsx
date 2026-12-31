import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SozoAppHeader from '@/components/routing/SozoAppHeader';
import QuestionLibraryView from '@/components/practice/QuestionLibraryView';
import { getExercisesByTrack, resolvePatternBySlug } from '@/lib/curriculum/registry';

export async function generateMetadata({ params }: { params: Promise<{ patternSlug: string }> }): Promise<Metadata> {
  const { patternSlug } = await params;
  const p = resolvePatternBySlug(patternSlug);
  return {
    title: p ? `${p.name} | SQL Interview Patterns | SOZO Data Lab` : 'SQL Pattern | SOZO Data Lab',
    alternates: { canonical: `/sql/practice/patterns/${patternSlug}` },
  };
}

export default async function SqlPatternDetailPage({ params }: { params: Promise<{ patternSlug: string }> }) {
  const { patternSlug } = await params;
  const pat = resolvePatternBySlug(patternSlug);
  if (!pat) notFound();
  const items = getExercisesByTrack('sql', 'patterns').filter((e) => e.patternSlug === pat.slug);
  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <QuestionLibraryView
        title={`Pattern ${pat.number}: ${pat.name}`}
        subtitle={`${pat.count} challenges · ${pat.easy} Easy · ${pat.medium} Medium · ${pat.hard} Hard`}
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'SQL', href: '/sql' },
          { label: 'Practice', href: '/sql/practice' },
          { label: 'Patterns', href: '/sql/practice/patterns' },
          { label: pat.name },
        ]}
        exercises={items}
        solvedStorageKey="sql_terminal_solved_ids"
        bookmarkStorageKey="sql_terminal_bookmarks"
        patternIntro={{ description: pat.description, whenToUse: pat.whenToUse }}
      />
    </div>
  );
}
