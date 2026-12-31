/**
 * SOZO Question Validator — Versioned Comparison Policy & Quality Status Schema (v1).
 *
 * Shared across Practice Check, Interview Scoring, and the internal QA engine so
 * every question's evaluation rules are explicit, typed, and hash-verifiable.
 */
export const POLICY_SCHEMA_VERSION = 1;

export type QuestionTech = 'sql' | 'python' | 'pandas';
export type EvaluationMode = 'flexible' | 'restricted';
export type QualityStatus = 'VERIFIED' | 'NEEDS_REVIEW' | 'FAILED' | 'PENDING';

export type PythonCompareMode =
  | 'strict'
  | 'numeric'
  | 'float_tol'
  | 'ordered'
  | 'unordered'
  | 'dict_strict';

export interface SqlComparisonPolicy {
  version: 1;
  tech: 'sql';
  mode: EvaluationMode;
  requireColNames: boolean;
  requireColOrder: boolean;
  requireRowOrder: boolean;
  preserveDuplicates: boolean;
  floatAbsTol: number;
  nullEqualsNull: boolean;
  secondaryFixtureIds: string[];
  requiredConstructs?: string[];
  forbiddenConstructs?: string[];
}

export interface PythonComparisonPolicy {
  version: 1;
  tech: 'python';
  mode: EvaluationMode;
  compareMode: PythonCompareMode;
  floatAbsTol: number;
  floatRelTol: number;
  forbidInputMutation: boolean;
  allowStdlibOnly: boolean;
  requiredAstNodes?: string[];
  forbiddenAstCalls?: string[];
}

export interface PandasComparisonPolicy {
  version: 1;
  tech: 'pandas';
  mode: EvaluationMode;
  checkColOrder: boolean;
  checkRowOrder: boolean;
  checkIndex: boolean;
  checkDtype: boolean;
  checkSeriesName: boolean;
  floatAbsTol: number;
  forbidInputMutation: boolean;
  alternateDatasetCount: number;
}

export type ComparisonPolicy =
  | SqlComparisonPolicy
  | PythonComparisonPolicy
  | PandasComparisonPolicy;

export interface VerifiedManifestEntry {
  id: string;
  tech: QuestionTech;
  status: QualityStatus;
  contentHash: string;
  lastVerifiedCommit: string;
  lastVerifiedAt: string;
  interviewEligible: boolean;
  eligibilityStatus?: string;
  eligibilityReason?: string;
  eligibilityDetail?: string;
  contractVersion?: string;
  requireOrder?: boolean;
  distinctPolicy?: string;
}

export interface VerifiedManifest {
  schemaVersion: 1 | 2;
  generatedAt: string;
  commit: string;
  previousCommitNote?: string;
  totals: {
    total: number;
    verified: number;
    needsReview: number;
    failed: number;
    pending: number;
    interviewEligible: number;
    sql55OverridesAuthored?: number;
  };
  entries: Record<string, VerifiedManifestEntry>;
}
