/**
 * Shared Universal Visualization Engine V2 model (SQL + Python + Pandas).
 * Keeps language-specific execution engines independent while unifying
 * playback controls, provenance labels, fallback taxonomy, and stale tracking.
 */

export type VizLanguage = 'sql' | 'python' | 'pandas';

export type VizPlaybackSpeed = 0.25 | 0.5 | 1 | 1.5 | 2;

export const VIZ_PLAYBACK_SPEEDS: readonly VizPlaybackSpeed[] = [0.25, 0.5, 1, 1.5, 2] as const;

export type VizProvenanceLabel =
  | 'Your code'
  | 'Guided example'
  | 'Partial walkthrough'
  | 'Logical SQL walkthrough'
  | 'Actual Python execution'
  | 'Actual Pandas execution';

export type VizFallbackKind =
  | 'invalid_code'
  | 'runtime_error'
  | 'unsupported_operation'
  | 'partially_supported'
  | 'timeout'
  | 'size_limit'
  | 'verification_mismatch'
  | 'runtime_init_failure';

export interface VizSourceRange {
  startLine: number;
  endLine: number;
  startCol?: number;
  endCol?: number;
}

export interface UnifiedVizStep<TState = unknown> {
  id: string;
  stepNumber: number;
  language: VizLanguage;
  exerciseId?: string;
  sourceSnapshot: string;
  activeRange: VizSourceRange;
  operation: string;
  explanation: string;
  previousState?: TState;
  currentState: TState;
  changesSummary?: string[];
  inputData?: unknown;
  outputData?: unknown;
  metadata?: Record<string, string | number | boolean | null>;
  warnings?: string[];
  truncated?: boolean;
  verified: boolean;
}

export interface VizProvenanceBadge {
  label: VizProvenanceLabel;
  tone: 'accent' | 'info' | 'warn' | 'neutral';
  description: string;
}

export interface VizExecutionIdentity {
  tech: VizLanguage;
  exerciseId: string;
  sourceSnapshot: string;
  inputSnapshot?: string;
  datasetId?: string;
  executionId: string;
}

export interface VizFallbackInfo {
  kind: VizFallbackKind;
  title: string;
  message: string;
  unsupportedConstructs?: string[];
  suggestedExampleId?: string;
  partialStepsAvailable?: boolean;
}

export function describeFallbackKind(kind: VizFallbackKind): { label: string; color: string } {
  switch (kind) {
    case 'invalid_code':
      return { label: 'Syntax / invalid code', color: 'var(--error)' };
    case 'runtime_error':
      return { label: 'Runtime error', color: 'var(--error)' };
    case 'timeout':
      return { label: 'Execution timeout', color: 'var(--warn)' };
    case 'size_limit':
      return { label: 'Visualization size limit', color: 'var(--warn)' };
    case 'partially_supported':
      return { label: 'Partial walkthrough', color: 'var(--warn)' };
    case 'verification_mismatch':
      return { label: 'Verification mismatch', color: 'var(--error)' };
    case 'runtime_init_failure':
      return { label: 'Runtime unavailable', color: 'var(--error)' };
    default:
      return { label: 'Unsupported construct', color: 'var(--text-secondary)' };
  }
}
