'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Maximize2,
  Minimize2,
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
  isLoading: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onNextQuestion: () => void;
  nextLabel: string;
}

export default function FocusResultsPanel({
  result,
  expectedResult,
  verification,
  isLoading,
  isExpanded,
  onToggleExpand,
  onNextQuestion,
  nextLabel,
}: FocusResultsPanelProps) {
  const [tab, setTab] = useState<'results' | 'expected'>('results');
  const [copied, setCopied] = useState(false);

  // Return to Results tab whenever a new query runs
  useEffect(() => {
    setTab('results');
  }, [result, isLoading]);

  const activeData = tab === 'expected' ? expectedResult : result;
  const isExpected = tab === 'expected';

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

  return (
    <section
      aria-label="Query results"
      className="flex h-full min-h-0 flex-col border-t"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Results Tab Bar */}
      <div
        className="flex h-[40px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
        }}
      >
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
                {t === 'results' ? 'Results' : 'Expected output'}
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

        <div className="flex items-center gap-2.5 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {!isExpected && result && !result.error && (
            <span className="tabular-nums whitespace-nowrap">
              {result.values.length} row{result.values.length === 1 ? '' : 's'}
              {result.executionTimeMs !== undefined ? ` · ${result.executionTimeMs} ms` : ''}
            </span>
          )}
          {isExpected && expectedResult && (
            <span className="tabular-nums whitespace-nowrap">
              {expectedResult.values.length} row{expectedResult.values.length === 1 ? '' : 's'}
            </span>
          )}

          {activeData && activeData.columns.length > 0 && !activeData.error && (
            <button
              type="button"
              onClick={handleCopyResults}
              title="Copy table as TSV"
              aria-label="Copy results"
              className="grid h-[26px] w-[26px] place-items-center rounded-[4px] transition-colors cursor-pointer"
              style={{ color: copied ? 'var(--accent)' : 'var(--text-secondary)' }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={isExpanded ? 'Restore results height' : 'Expand results panel'}
            title={isExpanded ? 'Restore height' : 'Expand results'}
            className="hidden md:grid h-[26px] w-[26px] place-items-center rounded-[4px] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Restrained Verification / Error Banner */}
      {!isExpected && verification.state === 'correct' && (
        <div
          role="status"
          className="focus-fade flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-[13px]"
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

      {!isExpected && verification.state === 'mismatch' && (
        <div
          role="status"
          className="focus-fade flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-[13px]"
          style={{
            backgroundColor: 'var(--warn-soft)',
            borderColor: 'var(--border)',
            color: 'var(--warn)',
          }}
        >
          <div className="min-w-0 flex-1">
            <span className="font-medium">{verification.message}</span>
            {verification.columnMismatch && (
              <p className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Expected: [{verification.columnMismatch.expected.join(', ')}] · Got: [
                {verification.columnMismatch.actual.join(', ')}]
              </p>
            )}
          </div>
          {expectedResult && (
            <button
              type="button"
              onClick={() => setTab('expected')}
              className="rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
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
      )}

      {!isExpected && result?.error && (
        <div
          role="alert"
          className="shrink-0 border-b px-4 py-2.5 text-[13px]"
          style={{
            backgroundColor: 'var(--error-soft)',
            borderColor: 'var(--error-border)',
            color: 'var(--error)',
          }}
        >
          <p className="font-mono text-[12px] break-words">{result.error}</p>
          {explainSqliteError(result.error) && (
            <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {explainSqliteError(result.error)}
            </p>
          )}
        </div>
      )}

      {/* Spreadsheet Grid Body */}
      <div className="min-h-0 flex-1 overflow-auto">
        {isLoading ? (
          <div className="px-4 py-6 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Running query…
          </div>
        ) : activeData && !activeData.error && activeData.columns.length > 0 ? (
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
                  #
                </th>
                {activeData.columns.map((col, idx) => (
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
              {activeData.values.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeData.columns.length + 1}
                    className="px-4 py-8 text-center font-sans text-[13px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {isExpected ? 'Expected output contains 0 rows.' : '0 rows returned.'}
                  </td>
                </tr>
              ) : (
                activeData.values.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="transition-colors"
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <td
                      className="border-r px-3 py-2 text-center text-[12px] tabular-nums"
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
                ))
              )}
            </tbody>
          </table>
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
