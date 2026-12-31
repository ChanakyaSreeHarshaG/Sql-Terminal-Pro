export interface PythonTestCase {
  args: unknown[];
  expected: unknown;
}

export type PythonComparePolicy =
  | 'strict'
  | 'numeric'
  | 'float_tol'
  | 'ordered'
  | 'unordered'
  | 'dict_strict';

export interface PythonQuestion {
  id: string;
  title: string;
  track: string;
  topic: string;
  level?: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  format?: 'code' | 'predict' | 'debug';
  learningObjective?: string;
  contract?: string;
  inputContract?: string;
  outputContract?: string;
  constraints?: string;
  comparePolicy?: PythonComparePolicy;
  usesVirtualFs?: boolean;
  vizSupported?: boolean;
  relatedConcepts?: string[];
  snippet?: string;
  task: string;
  function: string;
  starter: string;
  examples: PythonTestCase[];
  hints: [string, string, string] | string[];
}

export interface PythonInitMetrics {
  workerSpawnMs: number;
  scriptLoadMs: number;
  pyodideInitMs: number;
  harnessInitMs: number;
  totalInitMs: number;
  wasmReused: boolean;
}

export interface PandasVersions {
  python: string;
  pyodide: string;
  pandas: string;
  numpy: string;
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

export interface PythonTraceVar {
  name: string;
  type: string;
  repr: string;
  previousValue?: string;
  objId?: string;
  isAlias?: boolean;
  aliasPartners?: string[];
  mutatedInPlace?: boolean;
  items?: string[];
  truncatedCount?: number;
  entries?: { k: string; v: string }[];
  changed: boolean;
}

export interface PythonTraceFrame {
  fn: string;
  line: number;
}

export interface PythonTraceStep {
  step: number;
  event: 'call' | 'line' | 'return' | 'exception';
  completed?: boolean;
  line: number;
  fn: string;
  vars: PythonTraceVar[];
  stack: PythonTraceFrame[];
  stdout: string;
  returnValue?: string;
  error?: string;
  note: string;
}

export interface PythonTraceResult {
  ok: true;
  steps: PythonTraceStep[];
  truncated: boolean;
  totalCaptured: number;
  executionMs: number;
}

export interface PythonTraceError {
  ok: false;
  cancelled?: boolean;
  timedOut?: boolean;
  error: string;
}
