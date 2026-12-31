/**
 * Completely isolated browser-local storage for SOZO Data Lab Pandas module.
 * Uses strictly `sozo_pandas_*` keys so ALL SQL (`sql_terminal_*`) and Python
 * (`sozo_python_*`) progress and drafts remain untouched.
 */
export const PD_SOLVED_KEY = 'sozo_pandas_solved_v1';
export const PD_DRAFTS_KEY = 'sozo_pandas_drafts_v1';
export const PD_BOOKMARKS_KEY = 'sozo_pandas_bookmarks_v1';
export const PD_ACTIVE_Q_KEY = 'sozo_pandas_active_qid_v1';
export const PD_LEARNING_KEY = 'sozo_pandas_learning_v1';
export const PD_INTERVIEWS_KEY = 'sozo_pandas_interviews_v1';

export interface PandasQuestionMeta {
  questionId: string;
  attempts: number;
  correctCount: number;
  lastAttemptIso: string;
  lastMistakeTitle?: string;
  mistakeResolved?: boolean;
}

export interface PandasLearningStoreV1 {
  version: 1;
  totalAttempts: number;
  totalCorrect: number;
  activeDays: Record<string, number>;
  questionMeta: Record<string, PandasQuestionMeta>;
}

export interface PandasInterviewEvent {
  id: string;
  type: 'question_opened' | 'check' | 'submitted';
  questionId: string;
  offsetSeconds: number;
  timestamp: string;
  codeSnapshot: string;
  passedAll?: boolean;
  error?: string;
  coachNote?: string;
}

export interface PandasInterviewResultItem {
  questionId: string;
  title: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  finalCode: string;
  passedAll: boolean;
  attempts: number;
  error?: string;
}

export type PandasInterviewModeId =
  | 'pd-quick'
  | 'pd-analyst'
  | 'pd-cleaning'
  | 'pd-advanced'
  | 'pd-custom';

export interface PandasInterviewSession {
  id: string;
  modeId: PandasInterviewModeId;
  modeName: string;
  status: 'active' | 'completed' | 'abandoned';
  startedAt: string;
  completedAt?: string;
  deadlineAt: number;
  durationMinutes: number;
  questionIds: string[];
  activeQuestionIndex: number;
  drafts: Record<string, string>;
  results: PandasInterviewResultItem[];
  scorePassed: number;
  scoreTotal: number;
  events: PandasInterviewEvent[];
}

export function loadPdStringSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function savePdStringSet(key: string, s: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(s)));
  } catch {}
}

export function loadPdDrafts(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PD_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function savePdDrafts(d: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PD_DRAFTS_KEY, JSON.stringify(d));
  } catch {}
}

export function loadPdActiveQId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(PD_ACTIVE_Q_KEY);
  } catch {
    return null;
  }
}

export function savePdActiveQId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PD_ACTIVE_Q_KEY, id);
  } catch {}
}

export function loadPdLearningStore(): PandasLearningStoreV1 {
  const empty: PandasLearningStoreV1 = {
    version: 1,
    totalAttempts: 0,
    totalCorrect: 0,
    activeDays: {},
    questionMeta: {},
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(PD_LEARNING_KEY);
    if (!raw) return empty;
    const p = JSON.parse(raw) as Partial<PandasLearningStoreV1>;
    return {
      version: 1,
      totalAttempts: Number(p.totalAttempts ?? 0) || 0,
      totalCorrect: Number(p.totalCorrect ?? 0) || 0,
      activeDays: p.activeDays && typeof p.activeDays === 'object' ? p.activeDays : {},
      questionMeta: p.questionMeta && typeof p.questionMeta === 'object' ? p.questionMeta : {},
    };
  } catch {
    return empty;
  }
}

export function recordPdCheckAttempt(params: {
  questionId: string;
  passed: boolean;
  mistakeTitle?: string;
}): PandasLearningStoreV1 {
  const store = loadPdLearningStore();
  const nowIso = new Date().toISOString();
  const dayKey = nowIso.slice(0, 10);
  const prev = store.questionMeta[params.questionId] ?? {
    questionId: params.questionId,
    attempts: 0,
    correctCount: 0,
    lastAttemptIso: nowIso,
  };
  store.totalAttempts += 1;
  if (params.passed) store.totalCorrect += 1;
  store.activeDays[dayKey] = (store.activeDays[dayKey] ?? 0) + 1;
  store.questionMeta[params.questionId] = {
    questionId: params.questionId,
    attempts: prev.attempts + 1,
    correctCount: prev.correctCount + (params.passed ? 1 : 0),
    lastAttemptIso: nowIso,
    lastMistakeTitle: params.passed ? prev.lastMistakeTitle : params.mistakeTitle ?? prev.lastMistakeTitle,
    mistakeResolved: params.passed,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PD_LEARNING_KEY, JSON.stringify(store));
    } catch {}
  }
  return store;
}

export function loadPdInterviews(): PandasInterviewSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PD_INTERVIEWS_KEY);
    if (!raw) return [];
    const p = JSON.parse(raw);
    return Array.isArray(p) ? (p as PandasInterviewSession[]) : [];
  } catch {
    return [];
  }
}

export function savePdInterviews(sessions: PandasInterviewSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PD_INTERVIEWS_KEY, JSON.stringify(sessions.slice(0, 40)));
  } catch {}
}
