export type PandasCellKind = 'pdNA' | 'NaT' | 'none' | 'bool' | 'nan' | 'inf' | 'num' | 'date' | 'empty' | 'str';

export interface PandasCell {
  k: PandasCellKind;
  v: string;
}

export interface PandasColumnStats {
  name: string;
  dtype: string;
  nonNull: number;
  nullCount: number;
  unique: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  top?: Array<{ value: string; count: number }>;
}

export interface PandasPreview {
  kind: 'dataframe' | 'series' | 'scalar';
  label: string;
  shape?: [number, number];
  columns?: PandasColumnStats[];
  indexName?: string;
  index?: string[];
  rows?: PandasCell[][];
  truncatedRows?: boolean;
  truncatedCols?: boolean;
  value?: PandasCell;
  repr?: string;
  pyType?: string;
}

export interface PandasDiffInfo {
  compatible: boolean;
  summary: string;
  missingCols: string[];
  extraCols: string[];
  colOrderMismatch: boolean;
  missingRows: number;
  extraRows: number;
}

export interface PandasDatasetSpec {
  __df__: true;
  columns: string[];
  rows: unknown[][];
  dtypes?: Record<string, 'datetime' | 'Int64' | 'float64' | 'bool' | 'string'>;
}

export interface PandasCompareOptions {
  checkOrder?: boolean;
  checkIndex?: boolean;
  checkDtype?: boolean;
  checkColOrder?: boolean;
  atol?: number;
}

export interface PandasCrossLangRef {
  module: 'sql' | 'python';
  id: string;
  label: string;
  note: string;
}

export interface PandasQuestion {
  id: string;
  title: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  task: string;
  function: string;
  params: string[];
  starter: string;
  datasets: string[];
  altDatasets: Record<string, PandasDatasetSpec>;
  primaryInputs: Record<string, PandasDatasetSpec>;
  returnContract: string;
  constraints: string;
  compareOptions: PandasCompareOptions;
  hints: [string, string, string];
  vizPresetId?: string;
  crossLang?: PandasCrossLangRef[];
}

export interface PandasSolutionEntry {
  reference: string;
  alternative: string;
  explanation: string;
  complexity: string;
  commonMistakes: string[];
}

export interface PandasEvalResult {
  ok: true;
  mode: 'run' | 'check';
  passedAll: boolean;
  primaryMatched: boolean;
  primaryError: string | null;
  altPassed: number;
  altTotal: number;
  altError: string | null;
  actualPreview: PandasPreview;
  expectedPreview: PandasPreview | null;
  diff: PandasDiffInfo | null;
  stdout: string;
  stdoutTruncated: boolean;
  executionMs: number;
}

export interface PandasEvalError {
  ok: false;
  error: string;
  timedOut?: boolean;
  cancelled?: boolean;
  stdout?: string;
}

export interface PandasVizStageSpec {
  title: string;
  explanation: string;
  kind: 'expr' | 'exec';
  expr?: string;
  code?: string;
  target?: string;
  highlightCols?: string[];
}

export interface PandasVizPreset {
  id: string;
  label: string;
  concept: string;
  inputs: Record<string, PandasDatasetSpec>;
  stages: PandasVizStageSpec[];
}
