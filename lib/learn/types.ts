export type LearnTech = 'python' | 'sql';

export type AppPrimaryNav = 'learn' | 'practice' | 'interview' | 'progress';

export type LearnExerciseFormat = 'code' | 'predict' | 'fill' | 'debug' | 'arrange' | 'mcq';

export type LearnExecutionMode = 'program' | 'function' | 'sql' | 'concept';

export type PythonCompareMode =
  | 'exact'
  | 'normalized'
  | 'rstrip'
  | 'numeric'
  | 'whitespace_sensitive';

export interface LearnExampleLineNote {
  line: string;
  explanation: string;
}

export interface LearnKnowledgeCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LearnLessonSpec {
  id: string;
  tech: LearnTech;
  order: number;
  moduleGroup: string;
  title: string;
  slug: string;
  exerciseIds: string[];
  prerequisites: string[];
  whatIsIt: string;
  whyUseIt: string;
  syntax: string;
  workedExample: {
    code: string;
    stdin?: string;
    expectedOutput: string;
    lineByLine: LearnExampleLineNote[];
    note?: string;
  };
  commonMistakes: string[];
  knowledgeCheck: LearnKnowledgeCheck;
  nextLessonId: string | null;
  relatedPracticeIds?: string[];
  tablesUsed?: string[];
  supportsViz?: boolean;
  summaryPoints: string[];
}

export interface ProgramTestCase {
  stdin: string;
  expectedOutput: string;
  label?: string;
  hidden?: boolean;
}

export interface LearnPythonExercise {
  id: string;
  lessonId: string;
  order: number;
  topic: string;
  moduleGroup: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  format: LearnExerciseFormat;
  executionMode: LearnExecutionMode;
  compareMode: PythonCompareMode;
  allowTrailingNewline?: boolean;
  numericTolerance?: number;
  requiredVars?: Record<string, string | number | boolean>;
  requiredConstruct?: string;
  prompt: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  starter: string;
  /** Used for 'arrange' format (shuffled starting lines) */
  arrangeLines?: string[];
  /** Used for 'mcq' / 'predict' option-based checks */
  options?: string[];
  correctOptionIndex?: number;
  /** Used for 'predict' free-text output checks */
  expectedPrediction?: string;
  /** Sample snippet shown for 'predict' format */
  snippet?: string;
  tests: ProgramTestCase[];
  vfs?: Record<string, string>;
  hints: [string, string, string];
  learningSummary: string;
  vizSupported?: boolean;
  supportsStdin: boolean;
}

export interface LearnPythonSolution {
  reference: string;
  alternative: string;
  explanation: string;
  commonMistakes: string[];
  expectedOutputNote?: string;
}

export interface LearnSqlTestFixture {
  setupSql: string;
  expectedColumns?: string[];
}

export interface LearnSqlExercise {
  id: string;
  lessonId: string;
  order: number;
  topic: string;
  moduleGroup: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  format: LearnExerciseFormat;
  prompt: string;
  outputFormat: string;
  constraints: string;
  tablesUsed: string[];
  requiresOrder: boolean;
  starter: string;
  arrangeLines?: string[];
  options?: string[];
  correctOptionIndex?: number;
  snippet?: string;
  expectedPrediction?: string;
  referenceSql: string;
  alternativeSql: string;
  secondaryFixture?: LearnSqlTestFixture;
  hints: [string, string, string];
  explanation: string;
  learningSummary: string;
  sqliteNote?: string;
  vizSupported?: boolean;
}

export interface ProgramCaseFailure {
  index: number;
  stdin: string;
  expectedOutput: string;
  actualOutput?: string;
  error?: string;
  errorType?: string;
  hidden?: boolean;
}

export interface ProgramEvalResult {
  ok: true;
  mode: 'run' | 'check';
  passedAll: boolean;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  stdout: string;
  stdoutTruncated: boolean;
  stderr?: string;
  actualByCase?: Array<{ stdin: string; actual: string; expected: string; passed: boolean; hidden: boolean }>;
  firstFailure: ProgramCaseFailure | null;
  varChecksFailed?: string[];
  executionMs: number;
}

export interface ProgramEvalError {
  ok: false;
  cancelled?: boolean;
  timedOut?: boolean;
  error: string;
  errorType?: string;
  line?: number;
  stdout?: string;
}

export interface BeginnerTraceStep {
  step: number;
  line: number;
  event: 'line' | 'call' | 'return' | 'exception';
  codeLine: string;
  vars: Array<{
    name: string;
    type: string;
    value: string;
    previousValue?: string;
    changed: boolean;
  }>;
  stdout: string;
  explanation: string;
  branch?: 'if' | 'elif' | 'else' | 'loop_iter' | 'loop_exit' | 'assign' | 'output' | 'func' | 'error';
  iteration?: number;
}

export interface ProgramTraceResult {
  ok: true;
  steps: BeginnerTraceStep[];
  truncated: boolean;
  stdout: string;
  executionMs: number;
}

export interface ProgramTraceError {
  ok: false;
  cancelled?: boolean;
  timedOut?: boolean;
  error: string;
  errorType?: string;
  line?: number;
}

export interface LearnProgressV1 {
  version: 1;
  openedLessons: string[];
  completedIds: string[];
  lastActiveLessonId: Record<LearnTech, string | null>;
  lastActiveExerciseId: Record<LearnTech, string | null>;
  hintUsage: Record<string, number>;
  revisionQueue: string[];
  drafts: Record<string, string>;
  customStdin: Record<string, string>;
  knowledgeChecksPassed: string[];
  lastPrimaryNav: AppPrimaryNav | null;
  dismissedWelcomeChoice: boolean;
}
