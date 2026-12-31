'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  History,
  Maximize2,
  Minimize2,
  PlayCircle,
} from 'lucide-react';
import { explainSqliteError, type VerificationDiff } from '@/lib/sqlUtils';

export interface QueryResult {
  columns: string[];
  values: (string | number | null)[][];
  executionTimeMs?: number;
  error?: string;
}

interface FocusResultsPanelProps {
  result: QueryResult | null;
  expectedResult: QueryResult | null;
  verification: VerificationDiff;
  isPreviouslySolved: boolean;
  isStale: boolean;
  isPreview: boolean;
  isLoading: boolean;
  isExpanded: boolean;
  isMobileView?: boolean;
  onToggleExpand: () => void;
  onOpenVisualize?: () => void;
  onUnderstandMistake?: () => void;
  visualizeBtnRef?: React.RefObject<HTMLButtonElement | null>;
  onNextQuestion: () => void;
  nextLabel: string;
}

type ExpectedViewMode = 'columns' | 'diff' | 'table';

function DataTable({
  data,
  emptyText,
}: {
  data: QueryResult;
  emptyText: string;
}) {
  return (
    <table className="w-full border-collapse text-left font-mono text-[13px]">
      <thead
        className="sticky top-0 z-10"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          color: 'var(--text-secondary)',
        }}
      >
        <tr>
          <th
            className="w-[42px] border-b border-r px-2.5 py-2 text-center text-[11px] font-normal"
            style={{ borderColor: 'var(--border)' }}
          >
            #
          </th>
          {data.columns.map((col, idx) => (
            <th
              key={`${col}-${idx}`}
              className="whitespace-nowrap border-b border-r px-3 py-2 text-[12px] font-medium last:border-r-0"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {col}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.values.length === 0 ? (
          <tr>
            <td
              colSpan={Math.max(1, data.columns.length + 1)}
              className="px-4 py-6 text-center font-sans text-[13px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {emptyText}
            </td>
          </tr>
        ) : (
          data.values.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="sql-table-row transition-colors"
              style={{
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <td
                className="border-r px-2.5 py-2 text-center text-[12px] tabular-nums"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {rIdx + 1}
              </td>
              {row.map((val, cIdx) => {
                const isNum = typeof val === 'number';
                return (
                  <td
                    key={cIdx}
                    className={`max-w-[280px] truncate border-r px-3 py-2 last:border-r-0 ${
                      isNum ? 'tabular-nums' : ''
                    }`}
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: val === null ? 'var(--text-muted)' : 'var(--text-primary)',
                    }}
                  >
                    {val === null ? (
                      <span className="italic">NULL</span>
                    ) : isNum ? (
                      Number.isInteger(val) ? val.toLocaleString('en-US') : String(val)
                    ) : (
                      String(val)
                    )}
                  </td>
                );
              })}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

export default function FocusResultsPanel({
  result,
  expectedResult,
  verification,
  isPreviouslySolved,
  isStale,
  isPreview,
  isLoading,
  isExpanded,
  isMobileView = false,
  onToggleExpand,
  onOpenVisualize,
  onUnderstandMistake,
  visualizeBtnRef,
  onNextQuestion,
  nextLabel,
}: FocusResultsPanelProps) {
  const [panelState, setPanelState] = useState<{
    forResult: QueryResult | null;
    tab: 'results' | 'expected';
    expectedView: ExpectedViewMode;
  }>({ forResult: result, tab: 'results', expectedView: 'table' });

  const hasIncompatibleCols =
    verification.state === 'mismatch' && verification.columnCompatible === false && Boolean(verification.columnMismatch);
  const hasCompatibleRowDiff =
    verification.state === 'mismatch' &&
    verification.columnCompatible !== false &&
    Boolean(verification.rowDiff?.length);

  // Automatically snap back to Results tab whenever a new result arrives
  const tab = panelState.forResult === result ? panelState.tab : 'results';
  const expectedView: ExpectedViewMode =
    panelState.forResult === result
      ? panelState.expectedView
      : hasIncompatibleCols
        ? 'columns'
        : hasCompatibleRowDiff
          ? 'diff'
          : 'table';

  const setTab = (next: 'results' | 'expected' | ((prev: 'results' | 'expected') => 'results' | 'expected')) => {
    const resolved = typeof next === 'function' ? next(tab) : next;
    setPanelState({ forResult: result, tab: resolved, expectedView });
  };
  const setExpectedView = (next: ExpectedViewMode) => {
    setPanelState({ forResult: result, tab, expectedView: next });
  };
  const openExpectedCompare = () => {
    setPanelState({
      forResult: result,
      tab: 'expected',
      expectedView: hasIncompatibleCols ? 'columns' : hasCompatibleRowDiff ? 'diff' : 'table',
    });
  };

  const [copied, setCopied] = useState(false);

  const activeData = tab === 'expected' ? expectedResult : result;
  const isExpected = tab === 'expected';
  const showColumnCompare =
    isExpected && expectedView === 'columns' && hasIncompatibleCols && Boolean(result) && Boolean(expectedResult);
  const showDiffView =
    isExpected && expectedView === 'diff' && hasCompatibleRowDiff && Boolean(verification.rowDiff?.length);
  const showStaleBanner = isStale && !isPreview && Boolean(result);

  // Accurate header count for the active view
  const renderCountLabel = () => {
    if (showColumnCompare && result && expectedResult) {
      return `${result.values.length} actual · ${expectedResult.values.length} expected`;
    }
    if (showDiffView && verification.rowDiff) {
      const m = verification.missingRows ?? 0;
      const e = verification.extraRows ?? 0;
      if (verification.orderingIssue) return `${verification.rowDiff.length} rows · order`;
      return `${m} missing · ${e} extra`;
    }
    if (!isExpected && result && !result.error) {
      return `${result.values.length} row${result.values.length === 1 ? '' : 's'}${
        result.executionTimeMs !== undefined ? ` · ${result.executionTimeMs} ms` : ''
      }`;
    }
    if (isExpected && expectedResult) {
      return `${expectedResult.values.length} row${expectedResult.values.length === 1 ? '' : 's'}`;
    }
    return null;
  };

  const handleCopyResults = () => {
    if (!activeData || activeData.columns.length === 0) return;
    const header = activeData.columns.join('\t');
    const body = activeData.values
      .map((r) => r.map((v) => (v === null ? 'NULL' : String(v))).join('\t'))
      .join('\n');
    navigator.clipboard.writeText(`${header}\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const countLabel = renderCountLabel();

  return (
    <section
      aria-label="Query results"
      className="flex h-full min-h-0 flex-col md:border-t"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Results Header Bar */}
      <div
        className="flex h-[42px] md:h-[40px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
        }}
      >
        {isMobileView ? (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="truncate text-[13px] font-medium"
              style={{ color: 'var(--text-primary)' }}
            >
              {isExpected ? 'Expected output' : isPreview ? 'Table preview' : 'Output'}
            </span>
            <button
              type="button"
              onClick={() => setTab((t) => (t === 'expected' ? 'results' : 'expected'))}
              className="shrink-0 rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: isExpected ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: isExpected ? 'var(--accent-border)' : 'var(--border)',
                color: isExpected ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              {isExpected ? 'Back to output' : 'Expected'}
            </button>
            {onOpenVisualize && (
              <button
                ref={visualizeBtnRef}
                type="button"
                onClick={onOpenVisualize}
                aria-label="Visualize"
                className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <PlayCircle className="h-3 w-3" aria-hidden="true" />
                <span>Visualize</span>
              </button>
            )}
          </div>
        ) : (
          <div role="tablist" aria-label="Results view tabs" className="flex h-full items-center gap-4">
            {(['results', 'expected'] as const).map((t) => {
              const active = tab === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t)}
                  className="relative flex h-full items-center text-[13px] font-medium transition-colors duration-100 cursor-pointer"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {t === 'results' ? (isPreview ? 'Preview' : 'Results') : 'Expected output'}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px]"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-2 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {countLabel && <span className="tabular-nums whitespace-nowrap">{countLabel}</span>}

          {!isExpected && showStaleBanner && (
            <span
              className="rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              Stale
            </span>
          )}

          {activeData && activeData.columns.length > 0 && !activeData.error && !showColumnCompare && (
            <button
              type="button"
              onClick={handleCopyResults}
              title="Copy table as TSV"
              aria-label="Copy results"
              className="ide-icon-btn grid h-[28px] w-[28px] place-items-center rounded-[4px] cursor-pointer"
              style={{ color: copied ? 'var(--accent)' : 'var(--text-secondary)' }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          )}

          {!isMobileView && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={isExpanded ? 'Restore results height' : 'Expand results panel'}
              title={isExpanded ? 'Restore height' : 'Expand results'}
              className="ide-icon-btn grid h-[26px] w-[26px] place-items-center rounded-[4px] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Sub-toolbar for Expected Comparison Modes */}
      {isExpected && (hasIncompatibleCols || hasCompatibleRowDiff) && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1.5 text-[12px]"
          style={{
            backgroundColor: 'var(--bg-sidebar)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-1.5">
            {hasIncompatibleCols && (
              <button
                type="button"
                onClick={() => setExpectedView('columns')}
                className="rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: expectedView === 'columns' ? 'var(--bg-elevated)' : 'transparent',
                  borderColor: expectedView === 'columns' ? 'var(--border)' : 'transparent',
                  color: expectedView === 'columns' ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                Compare columns
              </button>
            )}
            {hasCompatibleRowDiff && (
              <button
                type="button"
                onClick={() => setExpectedView('diff')}
                className="rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: expectedView === 'diff' ? 'var(--bg-elevated)' : 'transparent',
                  borderColor: expectedView === 'diff' ? 'var(--border)' : 'transparent',
                  color: expectedView === 'diff' ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                Row diff
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpectedView('table')}
              className="rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: expectedView === 'table' ? 'var(--bg-elevated)' : 'transparent',
                borderColor: expectedView === 'table' ? 'var(--border)' : 'transparent',
                color: expectedView === 'table' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Expected table
            </button>
          </div>

          {showDiffView && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                <span style={{ color: 'var(--error)' }}>−</span> missing
              </span>
              <span>
                <span style={{ color: 'var(--warn)' }}>+</span> extra
              </span>
              {verification.orderingIssue && (
                <span>
                  <span style={{ color: 'var(--warn)' }}>↕</span> order
                </span>
              )}
            </div>
          )}
          {showColumnCompare && (
            <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Separate tables · incompatible headers
            </span>
          )}
        </div>
      )}

      {/* Neutral Stale Notice — REPLACES prior success/error/mismatch banners until re-run! */}
      {!isExpected && showStaleBanner && (
        <div
          role="status"
          className="focus-fade flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-[13px]"
          style={{
            backgroundColor: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="inline-flex items-center gap-2">
            <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
            <span>Query modified — showing previous results. Run or Check to validate changes.</span>
          </span>
          {isPreviouslySolved && (
            <span
              className="inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }}
            >
              <Check className="h-2.5 w-2.5" aria-hidden="true" />
              Previously solved
            </span>
          )}
        </div>
      )}

      {/* Fresh Verification / Error Banners (shown only when NOT stale!) */}
      {!isExpected && !showStaleBanner && verification.state === 'correct' && (
        <div
          role="status"
          className="focus-fade flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-[13px]"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            color: 'var(--accent)',
          }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{verification.message ?? 'Correct answer · All expected rows matched.'}</span>
          </span>
          <button
            type="button"
            onClick={onNextQuestion}
            className="inline-flex items-center gap-1 rounded-[5px] border px-2.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer"
            style={{
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
          >
            <span>{nextLabel}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {!isExpected && !showStaleBanner && verification.state === 'mismatch' && (
        <div
          role="status"
          className="focus-fade flex shrink-0 flex-wrap items-start justify-between gap-2 border-b px-3.5 py-2 text-[13px]"
          style={{
            backgroundColor: 'var(--warn-soft)',
            borderColor: 'var(--warn-border)',
            color: 'var(--warn)',
          }}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{verification.message}</span>
              {isPreviouslySolved && (
                <span
                  className="inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  Previously solved
                </span>
              )}
            </div>
            {verification.columnMismatch && (
              <p className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Expected: [{verification.columnMismatch.expected.join(', ')}] · Received: [
                {verification.columnMismatch.actual.join(', ')}]
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {onUnderstandMistake && (
              <button
                type="button"
                onClick={onUnderstandMistake}
                className="rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--warn-border)',
                  color: 'var(--warn)',
                  backgroundColor: 'var(--bg-header)',
                }}
              >
                Understand mistake →
              </button>
            )}
            {expectedResult && (
              <button
                type="button"
                onClick={openExpectedCompare}
                className="shrink-0 rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                Compare expected
              </button>
            )}
          </div>
        </div>
      )}

      {!isExpected && !showStaleBanner && result?.error && (
        <div
          role="alert"
          className="shrink-0 border-b px-3.5 py-2.5 text-[13px]"
          style={{
            backgroundColor: 'var(--error-soft)',
            borderColor: 'var(--error-border)',
            color: 'var(--error)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[12px] break-words">{result.error}</p>
              {isPreviouslySolved && (
                <span
                  className="inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  Previously solved
                </span>
              )}
            </div>
            {onUnderstandMistake && (
              <button
                type="button"
                onClick={onUnderstandMistake}
                className="shrink-0 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--error-border)',
                  color: 'var(--error)',
                  backgroundColor: 'var(--bg-header)',
                }}
              >
                Understand mistake →
              </button>
            )}
          </div>
          {explainSqliteError(result.error) && (
            <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {explainSqliteError(result.error)}
            </p>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <div
        role="region"
        tabIndex={0}
        aria-label="Results table output"
        className="min-h-0 flex-1 overflow-auto focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] focus-visible:ring-inset"
      >
        {isLoading ? (
          <div className="px-4 py-6 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Running query…
          </div>
        ) : showColumnCompare && verification.columnMismatch && result && expectedResult ? (
          <div className="space-y-3 p-3.5">
            {/* Concise Column Structure Breakdown */}
            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[6px] border px-3 py-2 text-[12px]"
              style={{
                backgroundColor: 'var(--bg-sidebar)',
                borderColor: 'var(--border)',
              }}
            >
              {verification.columnMismatch.reordered && (
                <span className="font-medium" style={{ color: 'var(--warn)' }}>
                  Columns reordered
                </span>
              )}
              {verification.columnMismatch.missing && (
                <span>
                  <span style={{ color: 'var(--text-muted)' }}>Missing: </span>
                  <span className="font-mono font-medium" style={{ color: 'var(--error)' }}>
                    {verification.columnMismatch.missing.join(', ')}
                  </span>
                </span>
              )}
              {verification.columnMismatch.extra && (
                <span>
                  <span style={{ color: 'var(--text-muted)' }}>Extra: </span>
                  <span className="font-mono font-medium" style={{ color: 'var(--warn)' }}>
                    {verification.columnMismatch.extra.join(', ')}
                  </span>
                </span>
              )}
              {verification.columnMismatch.renamed && !verification.columnMismatch.reordered && (
                <span>
                  <span style={{ color: 'var(--text-muted)' }}>Mismatch positions: </span>
                  <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                    {verification.columnMismatch.renamed
                      .map((p) => `${p.actual} → ${p.expected}`)
                      .join(' · ')}
                  </span>
                </span>
              )}
            </div>

            {/* Separate Actual & Expected Tables — NEVER display actual values under expected headers */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div
                className="overflow-hidden rounded-[6px] border"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="flex items-center justify-between border-b px-3 py-1.5 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Your output
                  </span>
                  <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {result.values.length} row{result.values.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <DataTable data={result} emptyText="0 rows returned." />
                </div>
              </div>

              <div
                className="overflow-hidden rounded-[6px] border"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="flex items-center justify-between border-b px-3 py-1.5 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <span className="font-medium" style={{ color: 'var(--accent)' }}>
                    Expected output
                  </span>
                  <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {expectedResult.values.length} row{expectedResult.values.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <DataTable data={expectedResult} emptyText="Expected output contains 0 rows." />
                </div>
              </div>
            </div>
          </div>
        ) : showDiffView && verification.rowDiff && expectedResult ? (
          <table className="w-full border-collapse text-left font-mono text-[13px]">
            <thead
              className="sticky top-0 z-10"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <tr>
                <th
                  className="w-[46px] border-b border-r px-3 py-2 text-center text-[11px] font-normal"
                  style={{ borderColor: 'var(--border)' }}
                >
                  Diff
                </th>
                {expectedResult.columns.map((col, idx) => (
                  <th
                    key={`${col}-${idx}`}
                    className="whitespace-nowrap border-b border-r px-3 py-2 text-[12px] font-medium last:border-r-0"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {verification.rowDiff.map((entry, idx) => {
                const bg =
                  entry.status === 'missing'
                    ? 'var(--error-soft)'
                    : entry.status === 'extra' || entry.status === 'order'
                      ? 'var(--warn-soft)'
                      : 'transparent';
                const marker =
                  entry.status === 'missing'
                    ? '−'
                    : entry.status === 'extra'
                      ? '+'
                      : entry.status === 'order'
                        ? '↕'
                        : '✓';
                const markerColor =
                  entry.status === 'missing'
                    ? 'var(--error)'
                    : entry.status === 'extra' || entry.status === 'order'
                      ? 'var(--warn)'
                      : 'var(--accent)';
                return (
                  <tr
                    key={idx}
                    style={{
                      backgroundColor: bg,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <td
                      className="border-r px-3 py-2 text-center text-[12px] font-semibold"
                      style={{ borderColor: 'var(--border-subtle)', color: markerColor }}
                      title={
                        entry.status === 'missing'
                          ? 'Missing expected row'
                          : entry.status === 'extra'
                            ? 'Extra row not in expected output'
                            : entry.status === 'order'
                              ? 'Row present but out of order'
                              : 'Matching row'
                      }
                    >
                      {marker}
                    </td>
                    {entry.values.map((val, cIdx) => {
                      const isNum = typeof val === 'number';
                      return (
                        <td
                          key={cIdx}
                          className={`max-w-[320px] truncate border-r px-3 py-2 last:border-r-0 ${
                            isNum ? 'tabular-nums' : ''
                          }`}
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: val === null ? 'var(--text-muted)' : 'var(--text-primary)',
                          }}
                        >
                          {val === null ? (
                            <span className="italic">NULL</span>
                          ) : isNum ? (
                            Number.isInteger(val) ? val.toLocaleString('en-US') : String(val)
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : activeData && !activeData.error && activeData.columns.length > 0 ? (
          <DataTable
            data={activeData}
            emptyText={isExpected ? 'Expected output contains 0 rows.' : '0 rows returned.'}
          />
        ) : !isExpected && !result ? (
          <div className="flex h-full min-h-[120px] items-center justify-center px-6 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Run a query to see your results.
          </div>
        ) : isExpected ? (
          <div className="flex h-full min-h-[120px] items-center justify-center px-6 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Expected output loads once SQLite finishes initializing.
          </div>
        ) : null}
      </div>
    </section>
  );
}
