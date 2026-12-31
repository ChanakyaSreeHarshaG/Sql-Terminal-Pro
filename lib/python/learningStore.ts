/**
 * Client-side isolated storage for SOZO Data Lab Python learning history
 * and Mock Python Interviews. Uses strictly `sozo_python_*` keys — zero
 * collision with SQL keys (`sql_terminal_*`).
 */
export const PY_LEARNING_KEY = 'sozo_python_learning_v1';
export const PY_INTERVIEWS_KEY = 'sozo_python_interviews_v1';

export interface PythonQuestionMeta {
  questionId: string;
  attempts: number;
  correctCount: number;
  lastAttemptIso: string;
  lastMistakeTitle?: string;
  mistakeResolved?: boolean;
}

export interface PythonLearningStoreV1 {
  version: 1;
  totalAttempts: number;
  totalCorrect: number;
  activeDays: Record<string, number>;
  questionMeta: Record<string, PythonQuestionMeta>;
}

export function createEmptyPythonLearningStore(): PythonLearningStoreV1 {
  return {
    version: 1,
    totalAttempts: 0,
    totalCorrect: 0,
    activeDays: {},
    questionMeta: {},
  };
}

export function loadPythonLearningStore(): PythonLearningStoreV1 {
  if (typeof window === 'undefined') return createEmptyPythonLearningStore();
  try {
    const raw = window.localStorage.getItem(PY_LEARNING_KEY);
    if (!raw) return createEmptyPythonLearningStore();
    const parsed = JSON.parse(raw) as Partial<PythonLearningStoreV1>;
    if (!parsed || typeof parsed !== 'object') return createEmptyPythonLearningStore();
    return {
      version: 1,
      totalAttempts: Number(parsed.totalAttempts ?? 0) || 0,
      totalCorrect: Number(parsed.totalCorrect ?? 0) || 0,
      activeDays: parsed.activeDays && typeof parsed.activeDays === 'object' ? parsed.activeDays : {},
      questionMeta: parsed.questionMeta && typeof parsed.questionMeta === 'object' ? parsed.questionMeta : {},
    };
  } catch {
    return createEmptyPythonLearningStore();
  }
}

export function recordPythonCheckAttempt(params: {
  questionId: string;
  passed: boolean;
  mistakeTitle?: string;
}): PythonLearningStoreV1 {
  const store = loadPythonLearningStore();
  const nowIso = new Date().toISOString();
  const dayKey = nowIso.slice(0, 10);
  const existing = store.questionMeta[params.questionId] ?? {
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
    attempts: existing.attempts + 1,
    correctCount: existing.correctCount + (params.passed ? 1 : 0),
    lastAttemptIso: nowIso,
    lastMistakeTitle: params.passed ? existing.lastMistakeTitle : params.mistakeTitle ?? existing.lastMistakeTitle,
    mistakeResolved: params.passed ? true : false,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PY_LEARNING_KEY, JSON.stringify(store));
    } catch {
      // noop
    }
  }
  return store;
}

export type PythonInterviewModeId =
  | 'py-quick'
  | 'py-fundamentals'
  | 'py-coding'
  | 'py-advanced'
  | 'py-custom';

export interface PythonInterviewEvent {
  id: string;
  type: 'question_opened' | 'run' | 'check' | 'submitted';
  questionId: string;
  offsetSeconds: number;
  timestamp: string;
  codeSnapshot: string;
  passedAll?: boolean;
  passedCount?: number;
  totalCount?: number;
  error?: string;
  coachNote?: string;
}

export interface PythonInterviewResultItem {
  questionId: string;
  title: string;
  track: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  finalCode: string;
  passedAll: boolean;
  passedCount: number;
  totalCount: number;
  attempts: number;
  error?: string;
}

export interface PythonInterviewSession {
  id: string;
  modeId: PythonInterviewModeId;
  modeName: string;
  status: 'active' | 'completed' | 'abandoned';
  startedAt: string;
  completedAt?: string;
  deadlineAt: number;
  durationMinutes: number;
  questionIds: string[];
  activeQuestionIndex: number;
  drafts: Record<string, string>;
  results: PythonInterviewResultItem[];
  scorePassed: number;
  scoreTotal: number;
  events: PythonInterviewEvent[];
}

export function loadPythonInterviews(): PythonInterviewSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PY_INTERVIEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PythonInterviewSession[]) : [];
  } catch {
    return [];
  }
}

export function savePythonInterviews(sessions: PythonInterviewSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PY_INTERVIEWS_KEY, JSON.stringify(sessions.slice(0, 40)));
  } catch {
    // noop
  }
}
