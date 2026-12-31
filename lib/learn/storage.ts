import type { AppPrimaryNav, LearnProgressV1, LearnTech } from './types';

export const SOZO_LEARN_STORAGE_KEY = 'sozo_learn_progress_v1';
export const SOZO_PRIMARY_NAV_KEY = 'sozo_primary_nav_v1';

export function createEmptyLearnProgress(): LearnProgressV1 {
  return {
    version: 1,
    openedLessons: [],
    completedIds: [],
    lastActiveLessonId: { python: null, sql: null },
    lastActiveExerciseId: { python: null, sql: null },
    hintUsage: {},
    revisionQueue: [],
    drafts: {},
    customStdin: {},
    knowledgeChecksPassed: [],
    lastPrimaryNav: null,
    dismissedWelcomeChoice: false,
  };
}

export function loadLearnProgress(): LearnProgressV1 {
  if (typeof window === 'undefined') return createEmptyLearnProgress();
  try {
    const raw = window.localStorage.getItem(SOZO_LEARN_STORAGE_KEY);
    if (!raw) return createEmptyLearnProgress();
    const p = JSON.parse(raw) as Partial<LearnProgressV1>;
    if (!p || typeof p !== 'object' || p.version !== 1) return createEmptyLearnProgress();
    const arrStr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    const recStr = (v: unknown): Record<string, string> => {
      if (!v || typeof v !== 'object') return {};
      const out: Record<string, string> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (typeof val === 'string') out[k] = val;
      }
      return out;
    };
    const recNum = (v: unknown): Record<string, number> => {
      if (!v || typeof v !== 'object') return {};
      const out: Record<string, number> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (typeof val === 'number' && Number.isFinite(val)) out[k] = Math.max(0, Math.round(val));
      }
      return out;
    };
    const validNav = (v: unknown): AppPrimaryNav | null =>
      v === 'learn' || v === 'practice' || v === 'interview' || v === 'progress' ? v : null;
    return {
      version: 1,
      openedLessons: arrStr(p.openedLessons),
      completedIds: arrStr(p.completedIds),
      lastActiveLessonId: {
        python: typeof p.lastActiveLessonId?.python === 'string' ? p.lastActiveLessonId.python : null,
        sql: typeof p.lastActiveLessonId?.sql === 'string' ? p.lastActiveLessonId.sql : null,
      },
      lastActiveExerciseId: {
        python: typeof p.lastActiveExerciseId?.python === 'string' ? p.lastActiveExerciseId.python : null,
        sql: typeof p.lastActiveExerciseId?.sql === 'string' ? p.lastActiveExerciseId.sql : null,
      },
      hintUsage: recNum(p.hintUsage),
      revisionQueue: arrStr(p.revisionQueue),
      drafts: recStr(p.drafts),
      customStdin: recStr(p.customStdin),
      knowledgeChecksPassed: arrStr(p.knowledgeChecksPassed),
      lastPrimaryNav: validNav(p.lastPrimaryNav),
      dismissedWelcomeChoice: Boolean(p.dismissedWelcomeChoice),
    };
  } catch {
    return createEmptyLearnProgress();
  }
}

export function saveLearnProgress(store: LearnProgressV1): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOZO_LEARN_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // noop
  }
}

export function loadLastPrimaryNav(): AppPrimaryNav | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(SOZO_PRIMARY_NAV_KEY);
    return v === 'learn' || v === 'practice' || v === 'interview' || v === 'progress' ? v : null;
  } catch {
    return null;
  }
}

export function saveLastPrimaryNav(nav: AppPrimaryNav): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOZO_PRIMARY_NAV_KEY, nav);
  } catch {
    // noop
  }
}

export function markLessonOpened(store: LearnProgressV1, tech: LearnTech, lessonId: string): LearnProgressV1 {
  const opened = store.openedLessons.includes(lessonId)
    ? store.openedLessons
    : [...store.openedLessons, lessonId];
  return {
    ...store,
    openedLessons: opened,
    lastActiveLessonId: { ...store.lastActiveLessonId, [tech]: lessonId },
  };
}

export function markLearnExerciseCompleted(store: LearnProgressV1, exerciseId: string): LearnProgressV1 {
  if (store.completedIds.includes(exerciseId)) return store;
  return {
    ...store,
    completedIds: [...store.completedIds, exerciseId],
    revisionQueue: store.revisionQueue.filter((id) => id !== exerciseId),
  };
}
