import {
  PATTERN_QUESTIONS,
  SQL_PATTERNS,
  SQL_PRACTICE_QUESTIONS,
  type SqlQuestion,
} from '@/data/sqlPracticeData';
import {
  addDaysLocal,
  toLocalDateKey,
  type LearningStoreV1,
} from '@/lib/storage/learningStore';
import { getDueRevisions } from '@/lib/revision/scheduler';

export type TopicStatus = 'Insufficient data' | 'Needs practice' | 'Improving' | 'Consistent';

export interface LearningOverview {
  totalSolved: number;
  totalQuestions: number;
  standardSolved: number;
  standardTotal: number;
  interviewSolved: number;
  interviewTotal: number;
  /** Null when insufficient tracked attempts exist (never invented for legacy solves!) */
  firstAttemptAccuracy: number | null;
  trackedFirstAttempts: number;
  currentStreak: number;
  longestStreak: number;
  activeDaysCount: number;
  solvedThisWeek: number;
  dueRevisionCount: number;
  revisionsCompleted: number;
}

export interface PatternPerformanceRow {
  patternId: string;
  number: number;
  name: string;
  completed: number;
  total: number;
  trackedAttempts: number;
  firstAttemptAccuracy: number | null;
  hintUsedCount: number;
  solutionViewedCount: number;
  lastPracticed: string | null;
  status: TopicStatus;
  statusReason: string;
  nextQuestionId: string;
  hasDueRevision: boolean;
}

export interface HeatmapCell {
  dateKey: string;
  count: number;
  intensity: 0 | 1 | 2 | 3;
}

/** Compute consecutive daily streaks from local-calendar activeDays map */
export function computeStreaks(
  activeDays: Record<string, number>,
  now: Date = new Date()
): { current: number; longest: number; activeCount: number } {
  const keys = Object.keys(activeDays)
    .filter((k) => (activeDays[k] ?? 0) > 0)
    .sort();
  if (keys.length === 0) return { current: 0, longest: 0, activeCount: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < keys.length; i++) {
    if (addDaysLocal(keys[i - 1], 1) === keys[i]) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  // Current streak stays active if practised today OR yesterday
  const today = toLocalDateKey(now);
  const yesterday = addDaysLocal(today, -1);
  let anchor = activeDays[today] > 0 ? today : activeDays[yesterday] > 0 ? yesterday : null;
  let current = 0;
  while (anchor && (activeDays[anchor] ?? 0) > 0) {
    current += 1;
    anchor = addDaysLocal(anchor, -1);
  }

  return { current, longest, activeCount: keys.length };
}

export function computeLearningOverview(
  store: LearningStoreV1,
  solvedIds: Set<string>,
  now: Date = new Date()
): LearningOverview {
  const standardSolved = SQL_PRACTICE_QUESTIONS.filter((q) => solvedIds.has(q.id)).length;
  const interviewSolved = PATTERN_QUESTIONS.filter((q) => solvedIds.has(q.id)).length;

  const firstAttemptMetas = Object.values(store.questionMeta).filter(
    (m) => m.firstAttemptPassed !== null
  );
  const metaFirstHits = firstAttemptMetas.filter((m) => m.firstAttemptPassed === true).length;
  const lt = store.lifetimeTotals;
  const trackedFirstAttempts = Math.max(firstAttemptMetas.length, lt?.firstAttemptCount ?? 0);
  const firstAttemptHits = Math.max(metaFirstHits, lt?.firstAttemptHits ?? 0);
  const firstAttemptAccuracy =
    trackedFirstAttempts >= 3
      ? Math.round((firstAttemptHits / trackedFirstAttempts) * 100)
      : null;

  const streaks = computeStreaks(store.activeDays, now);
  const due = getDueRevisions(store, now);

  // Count distinct questions solved in the last 7 local days
  const weekCutoff = addDaysLocal(toLocalDateKey(now), -6);
  const solvedThisWeekSet = new Set(
    store.attempts
      .filter((a) => a.passed && a.localDate >= weekCutoff)
      .map((a) => a.questionId)
  );

  return {
    totalSolved: standardSolved + interviewSolved,
    totalQuestions: SQL_PRACTICE_QUESTIONS.length + PATTERN_QUESTIONS.length,
    standardSolved,
    standardTotal: SQL_PRACTICE_QUESTIONS.length,
    interviewSolved,
    interviewTotal: PATTERN_QUESTIONS.length,
    firstAttemptAccuracy,
    trackedFirstAttempts,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    activeDaysCount: streaks.activeCount,
    solvedThisWeek: solvedThisWeekSet.size,
    dueRevisionCount: due.length,
    revisionsCompleted: store.revisionsCompleted,
  };
}

/**
 * Transparent topic health classifier — requires sufficient tracked attempts
 * before ever marking a topic as 'Needs practice'. Never invents mastery %.
 */
export function classifyTopicStatus(
  trackedAttempts: number,
  firstAttemptAccuracy: number | null,
  hintDeps: number,
  solutionDeps: number,
  hasDueRevision: boolean
): { status: TopicStatus; reason: string } {
  if (trackedAttempts < 2) {
    return {
      status: 'Insufficient data',
      reason: 'Complete at least 2 tracked attempts to evaluate this pattern.',
    };
  }
  if (
    (firstAttemptAccuracy !== null && firstAttemptAccuracy < 50) ||
    solutionDeps >= 2 ||
    (hasDueRevision && hintDeps >= 2)
  ) {
    return {
      status: 'Needs practice',
      reason:
        solutionDeps >= 2
          ? 'Solution viewed on multiple questions in this pattern.'
          : 'Low independent first-attempt accuracy so far.',
    };
  }
  if (
    firstAttemptAccuracy !== null &&
    firstAttemptAccuracy >= 80 &&
    solutionDeps === 0 &&
    hintDeps <= 1
  ) {
    return {
      status: 'Consistent',
      reason: 'Strong independent first-attempt results.',
    };
  }
  return {
    status: 'Improving',
    reason: 'Making steady progress with occasional hints or retries.',
  };
}

export function computePatternPerformance(
  store: LearningStoreV1,
  solvedIds: Set<string>,
  now: Date = new Date()
): PatternPerformanceRow[] {
  const dueSet = new Set(getDueRevisions(store, now).map((e) => e.questionId));

  return SQL_PATTERNS.map((pat) => {
    const qs = PATTERN_QUESTIONS.filter((q) => q.category.startsWith(`Pattern ${pat.number}:`));
    const completed = qs.filter((q) => solvedIds.has(q.id)).length;
    const metas = qs
      .map((q) => store.questionMeta[q.id])
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    const trackedAttempts = metas.reduce((acc, m) => acc + m.attemptCount, 0);
    const firstList = metas.filter((m) => m.firstAttemptPassed !== null);
    const firstHits = firstList.filter((m) => m.firstAttemptPassed === true).length;
    const firstAttemptAccuracy =
      firstList.length > 0 ? Math.round((firstHits / firstList.length) * 100) : null;

    const hintUsedCount = metas.filter((m) => m.maxHintLevelUsed > 1).length;
    const solutionViewedCount = metas.filter((m) => m.viewedSolutionBeforeSolve).length;
    const lastPracticed = metas
      .map((m) => m.lastAttemptDate)
      .sort()
      .pop() ?? null;
    const hasDueRevision = qs.some((q) => dueSet.has(q.id));

    const { status, reason } = classifyTopicStatus(
      trackedAttempts,
      firstAttemptAccuracy,
      hintUsedCount,
      solutionViewedCount,
      hasDueRevision
    );

    const nextUnsolved = qs.find((q) => !solvedIds.has(q.id)) ?? qs[0];

    return {
      patternId: pat.id,
      number: pat.number,
      name: pat.name,
      completed,
      total: qs.length,
      trackedAttempts,
      firstAttemptAccuracy,
      hintUsedCount,
      solutionViewedCount,
      lastPracticed,
      status,
      statusReason: reason,
      nextQuestionId: nextUnsolved?.id ?? 'pat-1-1',
      hasDueRevision,
    };
  });
}

/** 12-week (84-day) local calendar heatmap ending today */
export function computeActivityHeatmap(
  store: LearningStoreV1,
  now: Date = new Date()
): HeatmapCell[] {
  const today = toLocalDateKey(now);
  const cells: HeatmapCell[] = [];
  for (let i = 83; i >= 0; i--) {
    const dateKey = addDaysLocal(today, -i);
    const count = store.activeDays[dateKey] ?? 0;
    const intensity: 0 | 1 | 2 | 3 =
      count === 0 ? 0 : count <= 1 ? 1 : count <= 3 ? 2 : 3;
    cells.push({ dateKey, count, intensity });
  }
  return cells;
}

export function getAllQuestionsMap(): Map<string, SqlQuestion> {
  const map = new Map<string, SqlQuestion>();
  for (const q of [...SQL_PRACTICE_QUESTIONS, ...PATTERN_QUESTIONS]) {
    map.set(q.id, q);
  }
  return map;
}
