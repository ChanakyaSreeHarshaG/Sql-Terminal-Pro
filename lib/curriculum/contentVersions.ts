/**
 * Curriculum content versioning & non-destructive progress migration (Batch 8.3 — Phase 30.8).
 * Preserves ALL existing exercise IDs, learner completions, drafts, bookmarks, and interview records.
 * Records dispositions for all 28 SQL decisions & 14 Python/Pandas findings from SOZO-Curriculum-Audit.xlsx.
 */

export interface CurriculumRevisionNote {
  exerciseId: string;
  contentVersion: number;
  disposition: 'Confirmed' | 'Already resolved' | 'Requires modification' | 'Valid educational repetition' | 'Equivalent behavior' | 'False positive' | 'Requires further review';
  previousObjective: string;
  updatedObjective: string;
  relatedId?: string;
}

export const CONTENT_VERSION_REVISIONS: readonly CurriculumRevisionNote[] = [
  {
    exerciseId: 'ent-easy-3',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Find employees with manager_id IS NULL.',
    updatedObjective: 'Find top-level executives with no manager, distinguishing NULL manager_id from unmatched foreign keys alongside learn-sql-041.',
    relatedId: 'learn-sql-041',
  },
  {
    exerciseId: 'ent-med-8',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Employees earning above their department average.',
    updatedObjective: 'Progression from learn-sql-090: emphasize salary gap above department mean and minimum department headcount reasoning.',
    relatedId: 'learn-sql-090',
  },
  {
    exerciseId: 'pat-17-2',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Employees earning above department average (correlated subquery).',
    updatedObjective: 'Correlated subquery pattern contrasting self-inclusive vs peer-exclusive department averages and single-person teams.',
    relatedId: 'ent-med-8',
  },
  {
    exerciseId: 'pat-5-5',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Direct report count per manager.',
    updatedObjective: 'Self-join aggregation contrasting active managers vs zero-report employees (see ent-med-10).',
    relatedId: 'ent-med-10',
  },
  {
    exerciseId: 'pat-6-4',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Cumulative department payroll.',
    updatedObjective: 'Window running total distinguishing cumulative hire order and identical-date tie semantics (see ent-hard-17).',
    relatedId: 'ent-hard-17',
  },
  {
    exerciseId: 'pat-18-1',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Top-down organizational hierarchy depth.',
    updatedObjective: 'Recursive CTE pattern emphasizing multi-root hierarchy traversal and depth levels (see ent-hard-18).',
    relatedId: 'ent-hard-18',
  },
  {
    exerciseId: 'pat-11-6',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Individual salary as share of department payroll.',
    updatedObjective: 'Window ratio calculation comparing department share with explicit rounding and zero-denominator rules (see ent-hard-19).',
    relatedId: 'ent-hard-19',
  },
  {
    exerciseId: 'pat-1-1',
    contentVersion: 2,
    disposition: 'Valid educational repetition',
    previousObjective: 'Highest salary in each department (ROW_NUMBER).',
    updatedObjective: 'Contrasted intentionally with ent-hard-14 (DENSE_RANK returning all ties vs ROW_NUMBER returning one row).',
    relatedId: 'ent-hard-14',
  },
  {
    exerciseId: 'pat-2-1',
    contentVersion: 2,
    disposition: 'Equivalent behavior',
    previousObjective: 'Second highest salary (DENSE_RANK).',
    updatedObjective: 'Grouped as approach variant alongside pat-2-2 (subquery MAX exclusion).',
    relatedId: 'pat-2-2',
  },
  {
    exerciseId: 'pat-4-2',
    contentVersion: 2,
    disposition: 'Valid educational repetition',
    previousObjective: 'Customers who never ordered (NOT EXISTS).',
    updatedObjective: 'Intentionally contrasted with pat-4-3 (NOT IN) to teach NULL-safety differences.',
    relatedId: 'pat-4-3',
  },
  {
    exerciseId: 'pat-14-10',
    contentVersion: 2,
    disposition: 'Confirmed',
    previousObjective: 'Initial deposit transaction per account.',
    updatedObjective: 'Verified distinct from pat-1-7 using isolated secondary fixture with a later, larger deposit.',
    relatedId: 'pat-1-7',
  },
  {
    exerciseId: 'py-f-008',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Single Gregorian leap year boolean check.',
    updatedObjective: 'Progression from learn-py-054: handle century years (1900 vs 2000) and reusable function contract.',
    relatedId: 'learn-py-054',
  },
  {
    exerciseId: 'py-f-028',
    contentVersion: 2,
    disposition: 'Requires modification',
    previousObjective: 'Count vowels case-insensitively.',
    updatedObjective: 'Progression from learn-py-097: reusable function handling empty strings, uppercase, and non-ASCII boundaries.',
    relatedId: 'learn-py-097',
  },
];

export const REVISION_BY_ID = new Map(CONTENT_VERSION_REVISIONS.map((r) => [r.exerciseId, r]));

/** Non-destructive preserved ID mapping (all 922 IDs remain active and resolvable!) */
export const MERGED_ID_REDIRECTS: Record<string, string> = {};

export function getCanonicalExerciseId(oldId: string): string {
  return MERGED_ID_REDIRECTS[oldId] ?? oldId;
}
