export interface PythonTestCase {
  args: unknown[];
  expected: unknown;
}

export interface PythonQuestion {
  id: string;
  title: string;
  track: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  task: string;
  function: string;
  starter: string;
  examples: PythonTestCase[];
  hints: [string, string, string] | string[];
}

export interface PythonSolutionEntry {
  reference: string;
  alternative: string;
  explanation: string;
  complexity: string;
  commonMistakes: string[];
}

export type PythonRunMode = 'run' | 'check';

export interface PythonCaseFailure {
  index: number;
  args: unknown[];
  expected: unknown;
  actual?: unknown;
  error?: string;
  inputMutated?: boolean;
  stdout?: string;
}

export interface PythonEvalResult {
  ok: true;
  mode: PythonRunMode;
  passedAll: boolean;
  examplesPassed: number;
  examplesTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  firstExampleFailure: PythonCaseFailure | null;
  hiddenFailureSummary: string | null;
  stdout: string;
  stdoutTruncated: boolean;
  executionMs: number;
}

export interface PythonEvalError {
  ok: false;
  cancelled?: boolean;
  timedOut?: boolean;
  error: string;
  stdout?: string;
}
