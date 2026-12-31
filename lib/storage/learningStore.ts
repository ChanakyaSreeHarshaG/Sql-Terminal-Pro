/**
 * Versioned local-only learning activity store for SQL Terminal Pro V2.
 *
 * Guarantees:
 * - Zero external network calls or telemetry.
 * - Backward-compatible: preserves ALL legacy localStorage keys untouched:
 *   sql_terminal_solved_ids, sql_terminal_saved_code, sql_terminal_word_wrap,
 *   sql_terminal_bookmarks, sql_terminal_theme, sql_terminal_font_size, sql_terminal_layout.
 * - Safe against corrupt JSON, quota failures, and untrusted imports.
 * - Never fabricates historical attempts for legacy solved questions.
 * - Never executes imported SQL.
 */

export const LEARNING_STORAGE_KEY = 'sql_terminal_learning_v1';
export const LEARNING_SCHEMA_VERSION = 1;
const MAX_ATTEMPTS = 1000;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB cap

export interface AttemptRecord {
  id: string;
  questionId: string;
  timestamp: string; // ISO
  localDate: string; // YYYY-MM-DD in local calendar
  passed: boolean;
  usedHints: boolean;
  viewedSolution: boolean;
  mistakeCategory?: string;
  mistakeTitle?: string;
  conceptId?: string;
}

export interface RevisionEntry {
  questionId: string;
  dueDate: string; // YYYY-MM-DD local calendar
  intervalStep: number; // 0=1d, 1=3d, 2=7d, 3=14d, 4=30d
  reason: string;
  lastUpdated: string; // ISO
  manual?: boolean;
}

export interface QuestionLearningMeta {
  questionId: string;
  attemptCount: number;
  correctCount: number;
  firstAttemptPassed: boolean | null;
  maxHintLevelUsed: 0 | 1 | 2 | 3;
  viewedSolutionBeforeSolve: boolean;
  lastAttemptDate: string; // YYYY-MM-DD
  lastAttemptIso: string; // ISO
  lastMistakeCategory?: string;
  lastMistakeTitle?: string;
  lastConceptId?: string;
  mistakeResolved: boolean;
}

export interface DailyGoalConfig {
  enabled: boolean;
  target: number; // 1, 3, 5, 10, or custom
}

export interface LifetimeTotals {
  totalAttempts: number;
  totalPassed: number;
  firstAttemptCount: number;
  firstAttemptHits: number;
}

export interface LearningStoreV1 {
  version: 1;
  lastActiveQuestionId: string | null;
  dailyGoal: DailyGoalConfig;
  attempts: AttemptRecord[];
  questionMeta: Record<string, QuestionLearningMeta>;
  revisionQueue: Record<string, RevisionEntry>;
  /** Local date key (YYYY-MM-DD) -> meaningful practice event count */
  activeDays: Record<string, number>;
  /** Completed revision sessions count */
  revisionsCompleted: number;
  /** Lifetime counters preserved even after attempts[] is capped at 1,000 entries */
  lifetimeTotals?: LifetimeTotals;
}

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysLocal(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

export function createEmptyLearningStore(): LearningStoreV1 {
  return {
    version: LEARNING_SCHEMA_VERSION,
    lastActiveQuestionId: null,
    dailyGoal: { enabled: false, target: 3 },
    attempts: [],
    questionMeta: {},
    revisionQueue: {},
    activeDays: {},
    revisionsCompleted: 0,
    lifetimeTotals: {
      totalAttempts: 0,
      totalPassed: 0,
      firstAttemptCount: 0,
      firstAttemptHits: 0,
    },
  };
}

/** Defensive parse — returns empty store + recovered flag on corrupt data */
export function loadLearningStore(): { store: LearningStoreV1; corrupted: boolean } {
  if (typeof window === 'undefined') return { store: createEmptyLearningStore(), corrupted: false };
  try {
    const raw = window.localStorage.getItem(LEARNING_STORAGE_KEY);
    if (!raw) return { store: createEmptyLearningStore(), corrupted: false };
    const parsed = JSON.parse(raw) as Partial<LearningStoreV1>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== LEARNING_SCHEMA_VERSION) {
      return { store: createEmptyLearningStore(), corrupted: true };
    }
    const attemptsArr = Array.isArray(parsed.attempts) ? parsed.attempts.slice(-MAX_ATTEMPTS) : [];
    const metaObj =
      parsed.questionMeta && typeof parsed.questionMeta === 'object'
        ? parsed.questionMeta
        : {};
    // Backwards-compatible migration: derive lifetimeTotals safely if older store lacks it
    const migratedLifetime: LifetimeTotals =
      parsed.lifetimeTotals && typeof parsed.lifetimeTotals.totalAttempts === 'number'
        ? {
            totalAttempts: Math.max(0, parsed.lifetimeTotals.totalAttempts),
            totalPassed: Math.max(0, parsed.lifetimeTotals.totalPassed ?? 0),
            firstAttemptCount: Math.max(0, parsed.lifetimeTotals.firstAttemptCount ?? 0),
            firstAttemptHits: Math.max(0, parsed.lifetimeTotals.firstAttemptHits ?? 0),
          }
        : (() => {
            const metas = Object.values(metaObj);
            const firstList = metas.filter((m) => m && m.firstAttemptPassed !== null);
            return {
              totalAttempts: Math.max(
                attemptsArr.length,
                metas.reduce((acc, m) => acc + (m?.attemptCount ?? 0), 0)
              ),
              totalPassed: Math.max(
                attemptsArr.filter((a) => a.passed).length,
                metas.reduce((acc, m) => acc + (m?.correctCount ?? 0), 0)
              ),
              firstAttemptCount: firstList.length,
              firstAttemptHits: firstList.filter((m) => m.firstAttemptPassed === true).length,
            };
          })();

    return {
      store: {
        version: LEARNING_SCHEMA_VERSION,
        lastActiveQuestionId:
          typeof parsed.lastActiveQuestionId === 'string' ? parsed.lastActiveQuestionId : null,
        dailyGoal:
          parsed.dailyGoal &&
          typeof parsed.dailyGoal.enabled === 'boolean' &&
          typeof parsed.dailyGoal.target === 'number' &&
          parsed.dailyGoal.target >= 1 &&
          parsed.dailyGoal.target <= 50
            ? { enabled: parsed.dailyGoal.enabled, target: Math.round(parsed.dailyGoal.target) }
            : { enabled: false, target: 3 },
        attempts: attemptsArr,
        questionMeta: metaObj,
        revisionQueue:
          parsed.revisionQueue && typeof parsed.revisionQueue === 'object'
            ? parsed.revisionQueue
            : {},
        activeDays:
          parsed.activeDays && typeof parsed.activeDays === 'object' ? parsed.activeDays : {},
        revisionsCompleted:
          typeof parsed.revisionsCompleted === 'number' ? Math.max(0, parsed.revisionsCompleted) : 0,
        lifetimeTotals: migratedLifetime,
      },
      corrupted: false,
    };
  } catch {
    return { store: createEmptyLearningStore(), corrupted: true };
  }
}

export function saveLearningStore(store: LearningStoreV1): { ok: boolean; error?: string } {
  if (typeof window === 'undefined') return { ok: true };
  try {
    const trimmed: LearningStoreV1 = {
      ...store,
      attempts: store.attempts.slice(-MAX_ATTEMPTS),
    };
    window.localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(trimmed));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Browser storage quota exceeded. Export a backup or clear older history.',
    };
  }
}

// =====================================================================
// EXPORT & IMPORT BACKUP VALIDATION
// =====================================================================

export interface ExportBackupPayload {
  app: 'sql-terminal-pro';
  schemaVersion: 1;
  exportedAt: string;
  legacy: {
    solvedIds: string[];
    savedCode: Record<string, string>;
    bookmarks: string[];
    theme?: 'dark' | 'light';
    wordWrap?: boolean;
  };
  learning: LearningStoreV1;
  /** Optional beginner Learn track snapshot (backward-compatible) */
  learnProgress?: Record<string, unknown>;
}

export interface ImportValidationResult {
  ok: boolean;
  error?: string;
  preview?: {
    exportedAt: string;
    solvedCount: number;
    savedCodeCount: number;
    bookmarkCount: number;
    attemptCount: number;
    revisionCount: number;
    unknownIdsSkipped: number;
  };
  payload?: ExportBackupPayload;
}

export function buildExportBackup(
  learning: LearningStoreV1,
  solvedIds: Set<string>,
  savedCode: Record<string, string>,
  bookmarks: Set<string>,
  theme: 'dark' | 'light',
  wordWrap: boolean | null
): ExportBackupPayload {
  return {
    app: 'sql-terminal-pro',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    legacy: {
      solvedIds: Array.from(solvedIds),
      savedCode: { ...savedCode },
      bookmarks: Array.from(bookmarks),
      theme,
      wordWrap: wordWrap ?? undefined,
    },
    learning,
    learnProgress: (() => {
      if (typeof window === 'undefined') return undefined;
      try {
        const raw = window.localStorage.getItem('sozo_learn_progress_v1');
        return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
      } catch {
        return undefined;
      }
    })(),
  };
}

export function validateImportJson(
  rawText: string,
  validQuestionIds: Set<string>
): ImportValidationResult {
  if (rawText.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'File exceeds the 2 MB safety limit.' };
  }

  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please select a valid SQL Terminal Pro backup.' };
  }

  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Backup file must be a JSON object.' };
  }

  const obj = data as Partial<ExportBackupPayload>;
  if (obj.app !== 'sql-terminal-pro' || obj.schemaVersion !== 1) {
    return { ok: false, error: 'Unrecognized backup format or unsupported schema version.' };
  }

  if (!obj.legacy || typeof obj.legacy !== 'object' || !obj.learning || typeof obj.learning !== 'object') {
    return { ok: false, error: 'Backup is missing required legacy or learning sections.' };
  }

  let unknownIdsSkipped = 0;
  const filterId = (id: unknown): id is string => {
    if (typeof id !== 'string') return false;
    if (validQuestionIds.has(id)) return true;
    unknownIdsSkipped += 1;
    return false;
  };

  const cleanSolved = Array.isArray(obj.legacy.solvedIds)
    ? obj.legacy.solvedIds.filter(filterId)
    : [];
  const cleanBookmarks = Array.isArray(obj.legacy.bookmarks)
    ? obj.legacy.bookmarks.filter(filterId)
    : [];
  const cleanSavedCode: Record<string, string> = {};
  if (obj.legacy.savedCode && typeof obj.legacy.savedCode === 'object') {
    for (const [k, v] of Object.entries(obj.legacy.savedCode)) {
      if (filterId(k) && typeof v === 'string' && v.length <= 20000) {
        cleanSavedCode[k] = v;
      }
    }
  }

  const cleanAttempts = Array.isArray(obj.learning.attempts)
    ? obj.learning.attempts
        .filter((a) => a && filterId(a.questionId) && typeof a.passed === 'boolean')
        .slice(-MAX_ATTEMPTS)
    : [];

  const cleanMeta: Record<string, QuestionLearningMeta> = {};
  if (obj.learning.questionMeta && typeof obj.learning.questionMeta === 'object') {
    for (const [k, v] of Object.entries(obj.learning.questionMeta)) {
      if (filterId(k) && v && typeof v === 'object') cleanMeta[k] = v;
    }
  }

  const cleanQueue: Record<string, RevisionEntry> = {};
  if (obj.learning.revisionQueue && typeof obj.learning.revisionQueue === 'object') {
    for (const [k, v] of Object.entries(obj.learning.revisionQueue)) {
      if (filterId(k) && v && typeof v.dueDate === 'string') cleanQueue[k] = v;
    }
  }

  const payload: ExportBackupPayload = {
    app: 'sql-terminal-pro',
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    legacy: {
      solvedIds: cleanSolved,
      savedCode: cleanSavedCode,
      bookmarks: cleanBookmarks,
      theme: obj.legacy.theme === 'light' || obj.legacy.theme === 'dark' ? obj.legacy.theme : undefined,
      wordWrap: typeof obj.legacy.wordWrap === 'boolean' ? obj.legacy.wordWrap : undefined,
    },
    learning: {
      version: 1,
      lastActiveQuestionId:
        obj.learning.lastActiveQuestionId && validQuestionIds.has(obj.learning.lastActiveQuestionId)
          ? obj.learning.lastActiveQuestionId
          : null,
      dailyGoal:
        obj.learning.dailyGoal &&
        typeof obj.learning.dailyGoal.enabled === 'boolean' &&
        typeof obj.learning.dailyGoal.target === 'number'
          ? {
              enabled: obj.learning.dailyGoal.enabled,
              target: Math.max(1, Math.min(50, Math.round(obj.learning.dailyGoal.target))),
            }
          : { enabled: false, target: 3 },
      attempts: cleanAttempts,
      questionMeta: cleanMeta,
      revisionQueue: cleanQueue,
      activeDays:
        obj.learning.activeDays && typeof obj.learning.activeDays === 'object'
          ? obj.learning.activeDays
          : {},
      revisionsCompleted:
        typeof obj.learning.revisionsCompleted === 'number'
          ? Math.max(0, obj.learning.revisionsCompleted)
          : 0,
    },
  };

  return {
    ok: true,
    payload,
    preview: {
      exportedAt: payload.exportedAt,
      solvedCount: cleanSolved.length,
      savedCodeCount: Object.keys(cleanSavedCode).length,
      bookmarkCount: cleanBookmarks.length,
      attemptCount: cleanAttempts.length,
      revisionCount: Object.keys(cleanQueue).length,
      unknownIdsSkipped,
    },
  };
}
