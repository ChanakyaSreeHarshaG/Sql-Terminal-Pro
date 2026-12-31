import {
  addDaysLocal,
  toLocalDateKey,
  type LearningStoreV1,
  type RevisionEntry,
} from '@/lib/storage/learningStore';

/** Transparent spaced-revision interval ladder (days): 1 -> 3 -> 7 -> 14 -> 30 */
export const REVISION_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;

export interface ScheduleOutcomeInput {
  questionId: string;
  passed: boolean;
  usedHints: boolean;
  viewedSolution: boolean;
  mistakeTitle?: string;
  now?: Date;
}

/**
 * Computes the next spaced revision entry deterministically.
 * - Independent pass advances the interval ladder (1 -> 3 -> 7 -> 14 -> 30 days).
 * - Passing with hints resets to 1–3 day reinforcement.
 * - Incorrect attempt or viewing the solution schedules an earlier 1-day review
 *   (never treats viewing a solution as mastery!).
 */
export function computeNextRevision(
  previous: RevisionEntry | undefined,
  input: ScheduleOutcomeInput
): RevisionEntry {
  const today = toLocalDateKey(input.now ?? new Date());
  const nowIso = (input.now ?? new Date()).toISOString();

  if (!input.passed) {
    return {
      questionId: input.questionId,
      dueDate: addDaysLocal(today, 1),
      intervalStep: 0,
      reason: input.mistakeTitle
        ? `Previous attempt issue: ${input.mistakeTitle}.`
        : 'Incorrect on your last independent attempt.',
      lastUpdated: nowIso,
    };
  }

  if (input.viewedSolution) {
    return {
      questionId: input.questionId,
      dueDate: addDaysLocal(today, 1),
      intervalStep: 0,
      reason: 'Solution was viewed before solving — retry independently.',
      lastUpdated: nowIso,
    };
  }

  if (input.usedHints) {
    const step = Math.min(1, previous?.intervalStep ?? 0);
    const days = REVISION_INTERVALS_DAYS[step];
    return {
      questionId: input.questionId,
      dueDate: addDaysLocal(today, days),
      intervalStep: step,
      reason: 'Used hints during your last attempt.',
      lastUpdated: nowIso,
    };
  }

  // Successful independent solve advances interval step
  const nextStep = previous
    ? Math.min(REVISION_INTERVALS_DAYS.length - 1, previous.intervalStep + 1)
    : 0;
  const days = REVISION_INTERVALS_DAYS[nextStep];
  const label =
    days === 1
      ? 'Scheduled for a one-day reinforcement review.'
      : `Scheduled for a ${days}-day review.`;

  return {
    questionId: input.questionId,
    dueDate: addDaysLocal(today, days),
    intervalStep: nextStep,
    reason: label,
    lastUpdated: nowIso,
  };
}

export function getDueRevisions(
  store: LearningStoreV1,
  now: Date = new Date()
): RevisionEntry[] {
  const today = toLocalDateKey(now);
  return Object.values(store.revisionQueue)
    .filter((e) => e.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function postponeRevisionEntry(
  entry: RevisionEntry,
  days: number,
  now: Date = new Date()
): RevisionEntry {
  const today = toLocalDateKey(now);
  const base = entry.dueDate > today ? entry.dueDate : today;
  return {
    ...entry,
    dueDate: addDaysLocal(base, days),
    lastUpdated: now.toISOString(),
  };
}
