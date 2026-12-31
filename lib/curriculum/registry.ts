/**
 * Centralized Curriculum & Native Route Registry (Batch 8.3 — Phase 27).
 * Single source of truth deriving URL slugs, public routes, counts, topic groupings,
 * difficulty distributions, and exercise lookups across all 922 exercises.
 *
 * NOTE: Never imports heavy runtimes (SQLite WASM / Pyodide / Pandas wheels) or hidden tests.
 */

import {
  PATTERN_QUESTIONS,
  SQL_PATTERNS,
  SQL_PRACTICE_QUESTIONS,
  type SqlQuestion,
} from '@/data/sqlPracticeData';
import pyQuestionsRaw from '@/data/python/questions.json';
import pdQuestionsRaw from '@/data/pandas/questions.json';
import sqlLearnLessonsRaw from '@/data/learn/sql/lessons.json';
import sqlLearnQuestionsRaw from '@/data/learn/sql/questions.json';
import pyLearnLessonsRaw from '@/data/learn/python/lessons.json';
import pyLearnQuestionsRaw from '@/data/learn/python/questions.json';

export type TechId = 'sql' | 'python' | 'pandas';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type SqlTrack = 'standard' | 'patterns';
export type PythonTrack = 'fundamentals' | 'interview-patterns' | 'data-engineering';

export interface RegistryExercise {
  id: string;
  tech: TechId;
  mode: 'learn' | 'practice';
  track: string; // 'learn' | 'standard' | 'patterns' | 'fundamentals' | 'interview-patterns' | 'data-engineering' | 'pandas'
  title: string;
  topic: string;
  topicSlug: string;
  skillGroup?: string;
  skillGroupSlug?: string;
  difficulty: Difficulty;
  database?: string;
  lessonId?: string;
  lessonSlug?: string;
  patternId?: string;
  patternSlug?: string;
  href: string;
  order: number;
}

export const CORE_SQL_SKILL_GROUPS: ReadonlyArray<{
  slug: string;
  name: string;
  topics: readonly string[];
}> = [
  {
    slug: 'filtering-sorting',
    name: 'Filtering & Sorting',
    topics: [
      'Filtering',
      'Complex Filtering',
      'Multi-condition',
      'Pattern Matching',
      'Ranges',
      'Set Filtering',
      'Distinct Values',
      'NULL Handling',
      'Sorting',
      'Sorting & Limits',
      'Custom Sorting',
      'Filtering & Multi-sorting',
      'Sorting by Length',
    ],
  },
  {
    slug: 'joins-relationships',
    name: 'Joins & Relationships',
    topics: [
      'Joins',
      '3-Table Joins & Distinct',
      'Multi-table Joins',
      'Self Joins',
      'Anti-joins',
      'Joins & Aggregations',
      'Joins & Limits',
      'Fan-Out Prevention',
    ],
  },
  {
    slug: 'aggregation-grouping',
    name: 'Aggregation & Grouping',
    topics: [
      'Aggregation',
      'Aggregation & Filtering',
      'Aggregation & HAVING',
      'HAVING with Filtered Counts',
      'Conditional Aggregation',
      'Average Calculations',
      'Min/Max with Grouping',
      'Floor Division Grouping',
      'Share of Total Percentage',
      'Ratio Calculation',
    ],
  },
  {
    slug: 'strings-text',
    name: 'Strings & Text',
    topics: ['String Functions', 'String Construction', 'String Length'],
  },
  {
    slug: 'dates-time',
    name: 'Dates & Time',
    topics: [
      'Date Functions',
      'Date Filtering',
      'Date Aggregation',
      'Date Grouping & Rollup',
      'Stay Length Calculation',
    ],
  },
  {
    slug: 'subqueries-sets',
    name: 'Subqueries & Sets',
    topics: ['Subqueries', 'Subqueries & IN', 'Subqueries & Ordering', 'Set Operations'],
  },
  {
    slug: 'window-functions',
    name: 'Window Functions',
    topics: [
      'Window Functions (LAG)',
      'Window Functions (LEAD)',
      'Window Ranking',
      'Window Running Totals',
    ],
  },
  {
    slug: 'ctes-logic',
    name: 'CTEs & Conditional Logic',
    topics: ['Recursive CTEs', 'Conditional Logic', 'Mathematical Formula & Boolean'],
  },
];

const CORE_TOPIC_TO_GROUP = new Map<string, { slug: string; name: string }>();
for (const g of CORE_SQL_SKILL_GROUPS) {
  for (const t of g.topics) {
    CORE_TOPIC_TO_GROUP.set(t, { slug: g.slug, name: g.name });
  }
}

export function getCoreSqlSkillGroup(topic: string): { slug: string; name: string } {
  return CORE_TOPIC_TO_GROUP.get(topic) ?? { slug: 'other', name: 'General SQL' };
}

export interface RegistryTopicSummary {
  slug: string;
  name: string;
  tech: TechId;
  track: string;
  count: number;
  easy: number;
  medium: number;
  hard: number;
  href: string;
  description?: string;
  patternNumber?: number;
}

export interface RegistryLessonSummary {
  id: string;
  slug: string;
  order: number;
  title: string;
  tech: 'sql' | 'python';
  summary: string;
  exerciseCount: number;
  href: string;
  firstExerciseId: string;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'topic';
}

interface RawLearnLesson {
  id: string;
  order: number;
  title: string;
  whatIsIt?: string;
  summary?: string;
  exerciseIds: string[];
}

interface RawLearnQ {
  id: string;
  lessonId: string;
  order: number;
  title: string;
  topic?: string;
  difficulty?: Difficulty;
}

interface RawPyQ {
  id: string;
  track?: string;
  topic: string;
  difficulty: Difficulty;
  title: string;
}

interface RawPdQ {
  id: string;
  topic: string;
  difficulty: Difficulty;
  title: string;
}

// Classify Python practice tracks cleanly from ID prefix (zero hardcoded totals!)
function getPythonTrack(q: RawPyQ): PythonTrack {
  if (q.id.startsWith('py-de-') || (q.id >= 'py-021' && q.id <= 'py-030')) {
    return 'data-engineering';
  }
  if (q.id.startsWith('py-i-') || (q.id >= 'py-011' && q.id <= 'py-020')) {
    return 'interview-patterns';
  }
  return 'fundamentals';
}

// SQL Learn lessons
export const SQL_LEARN_LESSONS: RegistryLessonSummary[] = (sqlLearnLessonsRaw as RawLearnLesson[]).map((l) => {
  const slug = `${String(l.order).padStart(2, '0')}-${slugify(l.title)}`;
  return {
    id: l.id,
    slug,
    order: l.order,
    title: l.title,
    tech: 'sql',
    summary: l.whatIsIt || l.summary || '',
    exerciseCount: l.exerciseIds.length,
    href: `/sql/learn/${slug}`,
    firstExerciseId: l.exerciseIds[0] || '',
  };
});

// Python Learn lessons
export const PYTHON_LEARN_LESSONS: RegistryLessonSummary[] = (pyLearnLessonsRaw as RawLearnLesson[]).map((l) => {
  const slug = `${String(l.order).padStart(2, '0')}-${slugify(l.title)}`;
  return {
    id: l.id,
    slug,
    order: l.order,
    title: l.title,
    tech: 'python',
    summary: l.whatIsIt || l.summary || '',
    exerciseCount: l.exerciseIds.length,
    href: `/python/learn/${slug}`,
    firstExerciseId: l.exerciseIds[0] || '',
  };
});

const sqlLessonById = new Map(SQL_LEARN_LESSONS.map((l) => [l.id, l]));
const pyLessonById = new Map(PYTHON_LEARN_LESSONS.map((l) => [l.id, l]));

// SQL Interview Patterns metadata
export const SQL_PATTERN_SLUGS = SQL_PATTERNS.map((p) => {
  const slug = `pattern-${p.number}-${slugify(p.name)}`;
  const qs = PATTERN_QUESTIONS.filter((q) => q.category.startsWith(`Pattern ${p.number}:`));
  return {
    id: p.id,
    number: p.number,
    name: p.name,
    slug,
    description: p.shortDesc,
    whenToUse: p.technique,
    count: qs.length,
    easy: qs.filter((q) => q.difficulty === 'Easy').length,
    medium: qs.filter((q) => q.difficulty === 'Medium').length,
    hard: qs.filter((q) => q.difficulty === 'Hard').length,
    href: `/sql/practice/patterns/${slug}`,
  };
});

const sqlPatternByNumber = new Map(SQL_PATTERN_SLUGS.map((p) => [p.number, p]));

function patternForQuestion(q: SqlQuestion) {
  const m = q.category.match(/^Pattern\s+(\d+):/i);
  if (!m) return null;
  return sqlPatternByNumber.get(Number(m[1])) ?? null;
}

// Build complete normalized registry of ALL 922 exercises
const _allExercises: RegistryExercise[] = [];

// 1. SQL Learn (100)
(sqlLearnQuestionsRaw as RawLearnQ[]).forEach((q, idx) => {
  const les = sqlLessonById.get(q.lessonId);
  const slug = les?.slug ?? slugify(q.lessonId);
  _allExercises.push({
    id: q.id,
    tech: 'sql',
    mode: 'learn',
    track: 'learn',
    title: q.title,
    topic: q.topic || les?.title || 'SQL Learn',
    topicSlug: slug,
    difficulty: q.difficulty || 'Easy',
    lessonId: q.lessonId,
    lessonSlug: slug,
    href: `/sql/learn/${slug}/${q.id}`,
    order: idx + 1,
  });
});

// 2. Core SQL Practice / Standard (72)
SQL_PRACTICE_QUESTIONS.forEach((q, idx) => {
  const grp = getCoreSqlSkillGroup(q.category);
  _allExercises.push({
    id: q.id,
    tech: 'sql',
    mode: 'practice',
    track: 'standard',
    title: q.title,
    topic: q.category,
    topicSlug: slugify(q.category),
    skillGroup: grp.name,
    skillGroupSlug: grp.slug,
    difficulty: q.difficulty,
    database: q.database,
    href: `/sql/practice/standard/${q.id}`,
    order: idx + 1,
  });
});

// 3. SQL Interview Patterns (200)
PATTERN_QUESTIONS.forEach((q, idx) => {
  const pat = patternForQuestion(q);
  const patSlug = pat?.slug ?? 'pattern-1';
  _allExercises.push({
    id: q.id,
    tech: 'sql',
    mode: 'practice',
    track: 'patterns',
    title: q.title,
    topic: pat?.name ?? q.category.replace(/^Pattern \d+:\s*/, ''),
    topicSlug: patSlug,
    difficulty: q.difficulty,
    database: q.database,
    patternId: pat?.id,
    patternSlug: patSlug,
    href: `/sql/practice/patterns/${patSlug}/${q.id}`,
    order: idx + 1,
  });
});

// 4. Python Learn (150)
(pyLearnQuestionsRaw as RawLearnQ[]).forEach((q, idx) => {
  const les = pyLessonById.get(q.lessonId);
  const slug = les?.slug ?? slugify(q.lessonId);
  _allExercises.push({
    id: q.id,
    tech: 'python',
    mode: 'learn',
    track: 'learn',
    title: q.title,
    topic: q.topic || les?.title || 'Python Learn',
    topicSlug: slug,
    difficulty: q.difficulty || 'Easy',
    lessonId: q.lessonId,
    lessonSlug: slug,
    href: `/python/learn/${slug}/${q.id}`,
    order: idx + 1,
  });
});

// 5. Python Practice (300)
(pyQuestionsRaw as RawPyQ[]).forEach((q, idx) => {
  const track = getPythonTrack(q);
  _allExercises.push({
    id: q.id,
    tech: 'python',
    mode: 'practice',
    track,
    title: q.title,
    topic: q.topic,
    topicSlug: slugify(q.topic),
    difficulty: q.difficulty,
    href: `/python/practice/${track}/${q.id}`,
    order: idx + 1,
  });
});

// 6. Pandas Practice (100)
(pdQuestionsRaw as RawPdQ[]).forEach((q, idx) => {
  const tSlug = slugify(q.topic);
  _allExercises.push({
    id: q.id,
    tech: 'pandas',
    mode: 'practice',
    track: 'pandas',
    title: q.title,
    topic: q.topic,
    topicSlug: tSlug,
    difficulty: q.difficulty,
    href: `/pandas/practice/${tSlug}/${q.id}`,
    order: idx + 1,
  });
});

export const ALL_REGISTRY_EXERCISES: readonly RegistryExercise[] = _allExercises;
export const REGISTRY_BY_ID = new Map<string, RegistryExercise>(
  _allExercises.map((e) => [e.id, e])
);

export function getDifficultyBreakdown(items: readonly RegistryExercise[]) {
  return {
    total: items.length,
    easy: items.filter((e) => e.difficulty === 'Easy').length,
    medium: items.filter((e) => e.difficulty === 'Medium').length,
    hard: items.filter((e) => e.difficulty === 'Hard').length,
  };
}

export function getExercisesByTrack(tech: TechId, track: string): RegistryExercise[] {
  return _allExercises.filter((e) => e.tech === tech && e.track === track);
}

export function getTopicSummaries(tech: TechId, track: string): RegistryTopicSummary[] {
  if (tech === 'sql' && track === 'patterns') {
    return SQL_PATTERN_SLUGS.map((p) => ({
      slug: p.slug,
      name: `Pattern ${p.number}: ${p.name}`,
      tech: 'sql',
      track: 'patterns',
      count: p.count,
      easy: p.easy,
      medium: p.medium,
      hard: p.hard,
      href: p.href,
      description: p.description,
      patternNumber: p.number,
    }));
  }

  const map = new Map<string, RegistryExercise[]>();
  for (const ex of getExercisesByTrack(tech, track)) {
    const arr = map.get(ex.topicSlug) ?? [];
    arr.push(ex);
    map.set(ex.topicSlug, arr);
  }

  const base =
    tech === 'pandas'
      ? '/pandas/practice'
      : tech === 'sql'
        ? '/sql/practice/standard'
        : `/python/practice/${track}`;

  return Array.from(map.entries()).map(([slug, items]) => {
    const d = getDifficultyBreakdown(items);
    return {
      slug,
      name: items[0].topic,
      tech,
      track,
      count: d.total,
      easy: d.easy,
      medium: d.medium,
      hard: d.hard,
      href: tech === 'pandas' ? `${base}/${slug}` : `${base}?topic=${encodeURIComponent(slug)}`,
    };
  });
}

export const PANDAS_TOPICS: readonly RegistryTopicSummary[] = getTopicSummaries('pandas', 'pandas');
export const CORE_SQL_TOPICS: readonly RegistryTopicSummary[] = getTopicSummaries('sql', 'standard');

export function resolveLessonBySlug(tech: 'sql' | 'python', slug: string): RegistryLessonSummary | null {
  const list = tech === 'sql' ? SQL_LEARN_LESSONS : PYTHON_LEARN_LESSONS;
  return list.find((l) => l.slug === slug || l.id === slug) ?? null;
}

export function resolvePatternBySlug(slug: string) {
  return SQL_PATTERN_SLUGS.find((p) => p.slug === slug || p.id === slug) ?? null;
}

export function resolvePandasTopicBySlug(slug: string) {
  return PANDAS_TOPICS.find((t) => t.slug === slug) ?? null;
}

export const LEGACY_HASH_MAP: Record<string, string> = {
  home: '/',
  progress: '/progress',
  saved: '/saved',
  settings: '/settings',
  'hub/sql': '/sql',
  'hub/python': '/python',
  'hub/pandas': '/pandas',
  'learn/sql': '/sql/learn',
  'learn/python': '/python/learn',
  // Explicitly NEVER open Python Learn for legacy #learn/pandas!
  'learn/pandas': '/pandas?notice=learn-unavailable',
  'practice/sql': '/sql/practice',
  'practice/python': '/python/practice',
  'practice/pandas': '/pandas/practice',
  'interview/sql': '/sql/interview',
  'interview/python': '/python/interview',
  'interview/pandas': '/pandas/interview',
};

export function resolveLegacyHash(rawHash: string): string | null {
  const clean = rawHash.replace(/^#/, '').trim().toLowerCase();
  if (!clean) return null;
  if (LEGACY_HASH_MAP[clean]) return LEGACY_HASH_MAP[clean];
  return null;
}

export const PUBLIC_SITEMAP_PATHS: string[] = [
  '/',
  '/sql',
  '/sql/learn',
  '/sql/practice',
  '/sql/practice/standard',
  '/sql/practice/patterns',
  '/python',
  '/python/learn',
  '/python/practice',
  '/python/practice/fundamentals',
  '/python/practice/interview-patterns',
  '/python/practice/data-engineering',
  '/pandas',
  '/pandas/practice',
  ...SQL_LEARN_LESSONS.map((l) => l.href),
  ...PYTHON_LEARN_LESSONS.map((l) => l.href),
  ...SQL_PATTERN_SLUGS.map((p) => p.href),
  ...PANDAS_TOPICS.map((t) => t.href),
];
