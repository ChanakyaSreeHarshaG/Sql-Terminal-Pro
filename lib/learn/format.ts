/**
 * Single source of truth for SOZO Data Lab curriculum counts and honest
 * progress percentage formatting.
 */

export const CURRICULUM_COUNTS = {
  sql: {
    lessons: 20,
    learnExercises: 100,
    practiceExercises: 272,
    totalExercises: 372,
  },
  python: {
    lessons: 22,
    learnExercises: 150,
    practiceExercises: 300,
    totalExercises: 450,
  },
  pandas: {
    lessons: 0,
    learnExercises: 0,
    practiceExercises: 100,
    totalExercises: 100,
  },
  combined: {
    lessons: 42,
    learnExercises: 250,
    practiceExercises: 672,
    totalExercises: 922,
  },
} as const;

/**
 * Honest completion percentage:
 * - 0 completed -> "0%"
 * - Positive progress below 1% -> "<1%"
 * - Complete (done >= total > 0) -> "100%"
 * - Otherwise -> rounded integer percentage (capped at 99% until genuinely complete)
 */
export function formatProgressPct(done: number, total: number): string {
  if (total <= 0 || done <= 0) return '0%';
  if (done >= total) return '100%';
  const raw = (done / total) * 100;
  if (raw < 1) return '<1%';
  return `${Math.min(99, Math.round(raw))}%`;
}

export function formatProgressWidth(done: number, total: number): number {
  if (total <= 0 || done <= 0) return 0;
  if (done >= total) return 100;
  return Math.max(1.5, Math.min(99, (done / total) * 100));
}

export interface MeaningfulActivity {
  tech: 'sql' | 'python' | 'pandas';
  kind: 'learn' | 'practice';
  exerciseId: string;
  lessonId?: string;
  title: string;
  topic: string;
  completed: boolean;
  timestamp: string;
}

export const LAST_ACTIVITY_KEY = 'sozo_last_activity_v1';
export const HUB_RAIL_KEY = 'sozo_hub_rail_expanded_v1';

export function loadLastActivity(): MeaningfulActivity | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVITY_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<MeaningfulActivity>;
    if (
      !p ||
      (p.tech !== 'sql' && p.tech !== 'python' && p.tech !== 'pandas') ||
      (p.kind !== 'learn' && p.kind !== 'practice') ||
      typeof p.exerciseId !== 'string' ||
      typeof p.title !== 'string'
    ) {
      return null;
    }
    return {
      tech: p.tech,
      kind: p.kind,
      exerciseId: p.exerciseId,
      lessonId: typeof p.lessonId === 'string' ? p.lessonId : undefined,
      title: p.title,
      topic: typeof p.topic === 'string' ? p.topic : '',
      completed: Boolean(p.completed),
      timestamp: typeof p.timestamp === 'string' ? p.timestamp : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLastActivity(activity: MeaningfulActivity): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_ACTIVITY_KEY, JSON.stringify(activity));
  } catch {
    // noop
  }
}

export function loadHubRailExpanded(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const v = window.localStorage.getItem(HUB_RAIL_KEY);
    return v === null ? true : v === 'true';
  } catch {
    return true;
  }
}

export function saveHubRailExpanded(expanded: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HUB_RAIL_KEY, String(expanded));
  } catch {
    // noop
  }
}
