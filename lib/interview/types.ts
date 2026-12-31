export type InterviewModeId =
  | 'quick'
  | 'data_analyst'
  | 'data_engineer'
  | 'advanced_sql'
  | 'custom';

export interface InterviewModePreset {
  id: InterviewModeId;
  name: string;
  questionCount: number;
  durationMinutes: number;
  description: string;
  topics: string[];
  /** Pattern numbers mapped to this role (1..20) */
  patternNumbers: number[];
  includeStandard?: boolean;
  allowedDifficulties: ('Easy' | 'Medium' | 'Hard')[];
}

export interface CustomInterviewConfig {
  questionCount: number;
  durationMinutes: number;
  difficulties: ('Easy' | 'Medium' | 'Hard')[];
  patternIds: string[];
  track: 'patterns' | 'standard' | 'both';
  includeSolved: boolean;
  prioritizeWeak: boolean;
  randomizeOrder: boolean;
}

export type InterviewEventType =
  | 'question_opened'
  | 'query_executed'
  | 'query_error'
  | 'answer_submitted'
  | 'question_flagged'
  | 'question_revisited'
  | 'interview_completed';

export interface OutputSnapshot {
  columns: string[];
  /** Capped at MAX_SNAPSHOT_ROWS rows — never stores huge unbounded result sets */
  rows: (string | number | null)[][];
  totalRows: number;
  truncated: boolean;
  executionMs?: number;
  error?: string;
}

export interface ReplayEvent {
  id: string;
  type: InterviewEventType;
  /** Seconds elapsed since interview start */
  offsetSeconds: number;
  timestamp: string;
  questionId?: string;
  sqlSnapshot?: string;
  outputSnapshot?: OutputSnapshot;
  passed?: boolean;
  flagged?: boolean;
  note?: string;
}

export type QuestionOutcomeStatus =
  | 'correct'
  | 'incorrect'
  | 'unanswered'
  | 'execution_error'
  | 'evaluation_unavailable';

export interface InterviewQuestionResult {
  questionId: string;
  title: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  database: 'hospital' | 'enterprise';
  status: QuestionOutcomeStatus;
  points: 0 | 1;
  submittedSql: string;
  timeSpentSeconds: number;
  flagged: boolean;
  attemptCount: number;
  outputSnapshot?: OutputSnapshot;
  expectedSnapshot?: OutputSnapshot;
  mismatchMessage?: string;
}

export interface InterviewSession {
  id: string;
  modeId: InterviewModeId;
  modeName: string;
  status: 'active' | 'completed' | 'abandoned' | 'expired';
  startedAt: string; // ISO
  /** Fixed UTC epoch ms deadline so background tabs & reloads never drift */
  deadlineAt: number;
  completedAt?: string; // ISO
  durationMinutes: number;
  elapsedSeconds: number;
  questionIds: string[];
  activeQuestionIndex: number;
  drafts: Record<string, string>;
  flaggedIds: string[];
  /** Time spent per question (seconds) */
  timePerQuestion: Record<string, number>;
  /** Finalized results once completed / expired */
  results?: InterviewQuestionResult[];
  score?: number;
  totalQuestions: number;
  percentage?: number;
  events: ReplayEvent[];
  customConfig?: CustomInterviewConfig;
}

export const INTERVIEW_PRESETS: InterviewModePreset[] = [
  {
    id: 'quick',
    name: 'Quick Assessment',
    questionCount: 3,
    durationMinutes: 15,
    description: 'Mixed SQL fundamentals for a fast timed check-in.',
    topics: ['Filtering', 'Aggregations', 'JOINs', 'Ranking'],
    patternNumbers: [1, 3, 4, 9, 10],
    includeStandard: true,
    allowedDifficulties: ['Easy', 'Medium'],
  },
  {
    id: 'data_analyst',
    name: 'Data Analyst',
    questionCount: 5,
    durationMinutes: 30,
    description: 'Reporting, aggregations, JOINs, dates, and practical window functions.',
    topics: ['Aggregations', 'JOINs', 'Business reporting', 'Dates', 'Window functions'],
    patternNumbers: [4, 6, 9, 10, 11, 13, 15],
    allowedDifficulties: ['Easy', 'Medium'],
  },
  {
    id: 'data_engineer',
    name: 'Data Engineer',
    questionCount: 5,
    durationMinutes: 45,
    description: 'CTEs, deduplication, data quality, fan-out safety, and transformations.',
    topics: ['CTEs', 'Deduplication', 'Data quality', 'Advanced JOINs', 'Window functions'],
    patternNumbers: [1, 3, 4, 5, 14, 16, 17, 20],
    allowedDifficulties: ['Medium', 'Hard'],
  },
  {
    id: 'advanced_sql',
    name: 'Advanced SQL',
    questionCount: 6,
    durationMinutes: 60,
    description: 'Gaps and islands, consecutive events, ranking, cohorts, and multi-stage pipelines.',
    topics: ['Gaps & islands', 'Consecutive events', 'Ranking', 'Running totals', 'Multi-step CTEs'],
    patternNumbers: [1, 2, 6, 7, 8, 12, 18, 19],
    allowedDifficulties: ['Medium', 'Hard'],
  },
  {
    id: 'custom',
    name: 'Custom Interview',
    questionCount: 5,
    durationMinutes: 30,
    description: 'Configure question count, duration, difficulty, patterns, and weak-topic focus.',
    topics: ['Custom filters'],
    patternNumbers: Array.from({ length: 20 }, (_, i) => i + 1),
    includeStandard: true,
    allowedDifficulties: ['Easy', 'Medium', 'Hard'],
  },
];
