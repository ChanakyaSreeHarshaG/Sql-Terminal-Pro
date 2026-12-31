import { compareQueryResults } from '@/lib/sqlUtils';
import type { SqlQuestion } from '@/data/sqlPracticeData';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import {
  verifyAgainstSecondaryFixture,
  type EphemeralDbModule,
} from '@/lib/validation/secondaryFixtures';
import { getSqlRequireOrderOverride } from '@/lib/validation/sqlContractOverrides';
import type { InterviewQuestionResult, OutputSnapshot } from './types';

export const MAX_SNAPSHOT_ROWS = 40;

export function makeOutputSnapshot(
  columns: string[],
  values: (string | number | null)[][],
  executionMs?: number,
  error?: string
): OutputSnapshot {
  if (error) {
    return { columns: [], rows: [], totalRows: 0, truncated: false, executionMs, error };
  }
  const truncated = values.length > MAX_SNAPSHOT_ROWS;
  return {
    columns,
    rows: truncated ? values.slice(0, MAX_SNAPSHOT_ROWS) : values,
    totalRows: values.length,
    truncated,
    executionMs,
  };
}

/**
 * Transparent interview scoring engine:
 * - Correct = 1 point, Incorrect / Unanswered / Error = 0 points.
 * - Percentage = Correct / Total × 100.
 * - No partial credit or hidden weights.
 * - Infrastructure/evaluation failure is marked 'evaluation_unavailable' explicitly.
 */
function getZeroRowColumns(db: SqliteLikeDb, sql: string): string[] {
  const maybePrepare = db as SqliteLikeDb & {
    prepare?: (q: string) => { getColumnNames: () => string[]; free: () => void };
  };
  if (typeof maybePrepare.prepare !== 'function') return [];
  try {
    const stmt = maybePrepare.prepare(sql);
    const cols = stmt.getColumnNames();
    stmt.free();
    return cols;
  } catch {
    return [];
  }
}

export function evaluateInterviewQuestion(
  question: SqlQuestion,
  db: SqliteLikeDb | null,
  submittedSql: string,
  meta: {
    timeSpentSeconds: number;
    flagged: boolean;
    attemptCount: number;
    /** Optional ephemeral DB builder & base SQL for secondary non-empty validation on 0-row seed questions */
    sqlModule?: EphemeralDbModule | null;
    baseInitSql?: string;
  }
): InterviewQuestionResult {
  const base: Omit<InterviewQuestionResult, 'status' | 'points'> = {
    questionId: question.id,
    title: question.title,
    category: question.category,
    difficulty: question.difficulty,
    database: question.database,
    submittedSql,
    timeSpentSeconds: Math.max(0, Math.round(meta.timeSpentSeconds)),
    flagged: meta.flagged,
    attemptCount: meta.attemptCount,
  };

  if (!submittedSql.trim()) {
    return { ...base, status: 'unanswered', points: 0 };
  }

  if (!db) {
    return {
      ...base,
      status: 'evaluation_unavailable',
      points: 0,
      mismatchMessage: 'SQLite engine was unavailable during evaluation.',
    };
  }

  let expectedCols: string[];
  let expectedRows: (string | number | null)[][];
  try {
    const exp = db.exec(question.solutionSql);
    expectedCols = exp?.[0]?.columns ?? getZeroRowColumns(db, question.solutionSql);
    expectedRows = exp?.[0]?.values ?? [];
  } catch {
    return {
      ...base,
      status: 'evaluation_unavailable',
      points: 0,
      mismatchMessage: 'Could not compute expected output for this question.',
    };
  }

  try {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const res = db.exec(submittedSql);
    const ms = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
    const uCols = res?.[0]?.columns ?? getZeroRowColumns(db, submittedSql);
    const uRows = res?.[0]?.values ?? [];

    const reqOrder = getSqlRequireOrderOverride(question.id);
    let diff = compareQueryResults(
      uCols,
      uRows,
      expectedCols,
      expectedRows,
      question.solutionSql,
      typeof reqOrder === 'boolean' ? { requireOrder: reqOrder } : undefined
    );
    // Re-verify against isolated secondary fixtures when defined (prevents 0-row exploits and tie-breaking blind spots)
    if (diff.state === 'correct') {
      const sec = verifyAgainstSecondaryFixture(
        meta.sqlModule,
        meta.baseInitSql,
        question,
        submittedSql
      );
      if (sec) diff = sec;
    }
    const isCorrect = diff.state === 'correct';

    return {
      ...base,
      status: isCorrect ? 'correct' : 'incorrect',
      points: isCorrect ? 1 : 0,
      outputSnapshot: makeOutputSnapshot(uCols, uRows, ms),
      expectedSnapshot: makeOutputSnapshot(expectedCols, expectedRows),
      mismatchMessage: isCorrect ? undefined : diff.message,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SQL execution failed.';
    return {
      ...base,
      status: 'execution_error',
      points: 0,
      outputSnapshot: makeOutputSnapshot([], [], undefined, msg),
      expectedSnapshot: makeOutputSnapshot(expectedCols, expectedRows),
      mismatchMessage: msg,
    };
  }
}

export interface InterviewSummaryStats {
  score: number;
  totalQuestions: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  errorCount: number;
  unavailableCount: number;
  avgTimeSeconds: number;
  byDifficulty: { difficulty: 'Easy' | 'Medium' | 'Hard'; correct: number; total: number }[];
  byConcept: { concept: string; correct: number; total: number }[];
  insights: string[];
  recommendedRevisionIds: string[];
}

export function summarizeInterviewResults(
  results: InterviewQuestionResult[],
  elapsedSeconds: number
): InterviewSummaryStats {
  const total = results.length;
  const correctCount = results.filter((r) => r.status === 'correct').length;
  const incorrectCount = results.filter((r) => r.status === 'incorrect').length;
  const unansweredCount = results.filter((r) => r.status === 'unanswered').length;
  const errorCount = results.filter((r) => r.status === 'execution_error').length;
  const unavailableCount = results.filter((r) => r.status === 'evaluation_unavailable').length;
  const percentage = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const avgTimeSeconds = total > 0 ? Math.round(elapsedSeconds / total) : 0;

  const byDifficulty = (['Easy', 'Medium', 'Hard'] as const)
    .map((d) => {
      const subset = results.filter((r) => r.difficulty === d);
      return {
        difficulty: d,
        correct: subset.filter((r) => r.status === 'correct').length,
        total: subset.length,
      };
    })
    .filter((x) => x.total > 0);

  const conceptMap = new Map<string, { correct: number; total: number }>();
  for (const r of results) {
    const c = r.category.replace(/^Pattern \d+:\s*/, '');
    const cur = conceptMap.get(c) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (r.status === 'correct') cur.correct += 1;
    conceptMap.set(c, cur);
  }
  const byConcept = Array.from(conceptMap.entries()).map(([concept, v]) => ({
    concept,
    correct: v.correct,
    total: v.total,
  }));

  // Evidence-only insight statements
  const insights: string[] = [];
  const strong = byConcept.filter((c) => c.correct === c.total && c.total > 0).map((c) => c.concept);
  const weak = byConcept.filter((c) => c.correct < c.total).map((c) => c.concept);

  if (strong.length > 0 && weak.length > 0) {
    insights.push(
      `You completed ${strong.slice(0, 2).join(' and ')} questions successfully, but missed ${weak.slice(0, 2).join(' and ')}.`
    );
  } else if (correctCount === total && total > 0) {
    insights.push(`Every question in this session passed all output checks.`);
  } else if (unansweredCount > 0) {
    insights.push(`${unansweredCount} question${unansweredCount === 1 ? ' remained' : 's remained'} unanswered before finishing.`);
  }
  if (errorCount > 0) {
    insights.push(`${errorCount} submitted quer${errorCount === 1 ? 'y' : 'ies'} encountered SQLite execution errors.`);
  }

  const recommendedRevisionIds = results
    .filter((r) => r.status !== 'correct' && r.status !== 'evaluation_unavailable')
    .map((r) => r.questionId);

  return {
    score: correctCount,
    totalQuestions: total,
    percentage,
    correctCount,
    incorrectCount,
    unansweredCount,
    errorCount,
    unavailableCount,
    avgTimeSeconds,
    byDifficulty,
    byConcept,
    insights,
    recommendedRevisionIds,
  };
}
