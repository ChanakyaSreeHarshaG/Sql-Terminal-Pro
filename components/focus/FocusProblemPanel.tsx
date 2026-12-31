'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  KeyRound,
  Lightbulb,
  Link2,
} from 'lucide-react';
import type { DatabaseDefinition, SqlQuestion, SqlTableSchema } from '@/data/sqlPracticeData';
import { buildProgressiveHints, isVirtualAliasColumn } from '@/lib/sqlUtils';
import { SqlCodeView } from './SqlCodeView';

type LeftTab = 'problem' | 'hints' | 'solution';

interface FocusProblemPanelProps {
  question: SqlQuestion;
  questionNumber: number;
  totalQuestions: number;
  isSolved: boolean;
  activeDb: DatabaseDefinition;
  hasUserDraft: boolean;
  isMobileView?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPreviewTable: (tableName: string) => void;
  onLoadSolution: (sql: string) => void;
}

export function FocusProblemSkeleton() {
  return (
    <aside
      aria-label="Loading problem"
      className="flex h-full min-h-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
      }}
    >
      <div
        className="flex h-[42px] shrink-0 items-center gap-4 border-b px-4"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="h-3 w-14 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        <div className="h-3 w-10 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        <div className="h-3 w-14 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
      </div>
      <div className="space-y-4 px-5 py-5">
        <div className="h-3 w-36 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        <div className="space-y-2">
          <div className="h-6 w-4/5 rounded-[4px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
          <div className="h-6 w-3/5 rounded-[4px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        </div>
        <div className="space-y-2 pt-1">
          <div className="h-3.5 w-full rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
          <div className="h-3.5 w-11/12 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
          <div className="h-3.5 w-2/3 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        </div>
        <hr className="my-5 border-0 border-t" style={{ borderColor: 'var(--border)' }} />
        <div className="h-3 w-28 rounded-[3px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        <div className="h-24 w-full rounded-[6px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
        <div className="h-20 w-full rounded-[6px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
      </div>
    </aside>
  );
}

export default function FocusProblemPanel({
  question,
  questionNumber,
  totalQuestions,
  isSolved,
  activeDb,
  hasUserDraft,
  isMobileView = false,
  onPrev,
  onNext,
  onPreviewTable,
  onLoadSolution,
}: FocusProblemPanelProps) {
  const [tab, setTab] = useState<LeftTab>('problem');
  const [revealedHints, setRevealedHints] = useState(1);
  const [solutionRevealed, setSolutionRevealed] = useState(false);
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // Schema state
  const [schemaScope, setSchemaScope] = useState<'relevant' | 'all'>('relevant');
  const [tableOverrides, setTableOverrides] = useState<Record<string, boolean>>({});
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});
  const [expandedAliases, setExpandedAliases] = useState<Record<string, boolean>>({});

  // Identify tables relevant to the current question
  const relevantTableNames = useMemo(() => {
    const corpus = `${question.solutionSql} ${question.description} ${question.title}`.toLowerCase();
    return activeDb.tables
      .filter((t) => new RegExp(`\\b${t.tableName.toLowerCase()}\\b`, 'i').test(corpus))
      .map((t) => t.tableName);
  }, [question, activeDb.tables]);

  // Default expanded tables: relevant tables (up to 3), or first table fallback
  const defaultExpandedSet = useMemo(() => {
    if (relevantTableNames.length > 0) return new Set(relevantTableNames.slice(0, 3));
    return new Set(activeDb.tables[0] ? [activeDb.tables[0].tableName] : []);
  }, [relevantTableNames, activeDb.tables]);

  // Prioritize relevant question tables first, even when viewing full database schema
  const displayedTables: SqlTableSchema[] = useMemo(() => {
    const relevantSet = new Set(relevantTableNames);
    if (schemaScope === 'all' || relevantTableNames.length === 0) {
      return [...activeDb.tables].sort((a, b) => {
        const aRel = relevantSet.has(a.tableName) ? 0 : 1;
        const bRel = relevantSet.has(b.tableName) ? 0 : 1;
        return aRel - bRel;
      });
    }
    return activeDb.tables.filter((t) => relevantSet.has(t.tableName));
  }, [activeDb.tables, schemaScope, relevantTableNames]);

  const hints = useMemo(() => buildProgressiveHints(question), [question]);

  const diffColor =
    question.difficulty === 'Easy'
      ? 'var(--diff-easy)'
      : question.difficulty === 'Medium'
        ? 'var(--diff-medium)'
        : 'var(--diff-hard)';

  const cleanCategory = question.category.replace(/^Pattern \d+:\s*/, '');

  const handleCopySolution = () => {
    navigator.clipboard.writeText(question.solutionSql);
    setCopiedSolution(true);
    setTimeout(() => setCopiedSolution(false), 1800);
  };

  const handleLoadSolutionClick = () => {
    if (hasUserDraft && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    onLoadSolution(question.solutionSql);
    setConfirmOverwrite(false);
  };

  return (
    <aside
      aria-label="Problem and database schema"
      className="flex h-full min-h-0 flex-col md:border-r"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Desktop/Tablet Tab Bar (Hidden on mobile to avoid redundant tab rows!) */}
      {!isMobileView && (
        <div
          className="flex h-[42px] shrink-0 items-center justify-between border-b px-3 sm:px-4"
          style={{
            backgroundColor: 'var(--bg-header)',
            borderColor: 'var(--border)',
          }}
        >
          <div role="tablist" aria-label="Problem view tabs" className="flex h-full items-center gap-4">
            {(['problem', 'hints', 'solution'] as const).map((t) => {
              const active = tab === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t)}
                  className="relative flex h-full items-center text-[13px] font-medium capitalize transition-colors duration-100 cursor-pointer"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {t}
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

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onPrev}
              disabled={questionNumber <= 1}
              aria-label="Previous question"
              title="Previous question"
              className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={questionNumber >= totalQuestions}
              aria-label="Next question"
              title="Next question"
              className="ide-icon-btn grid h-[30px] w-[30px] place-items-center rounded-[5px] disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {tab === 'problem' && (
          <div key={question.id} className="focus-fade flex flex-1 flex-col px-4 py-4 sm:px-5 sm:py-5">
            {/* Compact metadata line + mobile prev/next */}
            <div className="flex items-center justify-between gap-2">
              <p
                className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>{String(questionNumber).padStart(2, '0')}</span>
                <span>/</span>
                <span>{cleanCategory}</span>
                <span aria-hidden="true">·</span>
                <span style={{ color: diffColor, fontWeight: 500 }}>{question.difficulty}</span>
                {isSolved && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className="inline-flex items-center gap-1"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Solved
                    </span>
                  </>
                )}
              </p>

              {isMobileView && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={questionNumber <= 1}
                    aria-label="Previous question"
                    className="ide-icon-btn grid h-9 w-9 place-items-center rounded-[5px] disabled:opacity-30 cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    disabled={questionNumber >= totalQuestions}
                    aria-label="Next question"
                    className="ide-icon-btn grid h-9 w-9 place-items-center rounded-[5px] disabled:opacity-30 cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* Question Heading */}
            <h1
              className="mt-2 text-[22px] leading-[1.22] font-semibold tracking-[-0.02em] sm:text-[24px]"
              style={{ color: 'var(--text-primary)' }}
            >
              {question.title}
            </h1>

            {/* Description */}
            <p
              className="mt-2.5 text-[14px] leading-[1.6] sm:text-[15px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {question.description}
            </p>

            {question.expectedColumns && question.expectedColumns.length > 0 && (
              <div className="mt-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <span className="mr-1.5">Required columns:</span>
                <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                  {question.expectedColumns.join(', ')}
                </span>
              </div>
            )}

            {/* Mobile secondary actions: compact Hints & Solution buttons inside Problem view */}
            {isMobileView && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('hints')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Lightbulb className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
                  <span>Hints</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('solution')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Code2 className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
                  <span>Solution</span>
                </button>
              </div>
            )}

            {/* Divider */}
            <hr
              className="my-4 border-0 border-t"
              style={{ borderColor: 'var(--border)' }}
            />

            {/* Database Schema Section */}
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-[13px] font-semibold tracking-[-0.01em]"
                style={{ color: 'var(--text-primary)' }}
              >
                Database schema
              </h2>
              <button
                type="button"
                onClick={() => setSchemaScope((s) => (s === 'relevant' ? 'all' : 'relevant'))}
                className="ide-icon-btn inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[12px] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>
                  {schemaScope === 'relevant'
                    ? `All ${activeDb.tables.length} tables`
                    : `Relevant (${relevantTableNames.length})`}
                </span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2.5 space-y-1.5">
              {displayedTables.map((table) => {
                const isRelevant = relevantTableNames.includes(table.tableName);
                const isExpanded =
                  tableOverrides[table.tableName] ?? defaultExpandedSet.has(table.tableName);
                const realCols = table.columns.filter((c) => !isVirtualAliasColumn(c));
                const aliasCols = table.columns.filter((c) => isVirtualAliasColumn(c));

                const showAllReal = Boolean(expandedCols[table.tableName]);
                const showAliases = Boolean(expandedAliases[table.tableName]);
                const visibleRealCols = showAllReal ? realCols : realCols.slice(0, 5);
                const hiddenRealCount = Math.max(0, realCols.length - 5);

                return (
                  <div
                    key={table.tableName}
                    className="overflow-hidden rounded-[6px] border"
                    style={{
                      backgroundColor: 'var(--bg-header)',
                      borderColor:
                        schemaScope === 'all' && isRelevant
                          ? 'var(--accent-border)'
                          : 'var(--border)',
                    }}
                  >
                    <div
                      className="flex h-[34px] items-center justify-between gap-2 px-2.5"
                      style={{
                        borderBottom: isExpanded ? '1px solid var(--border-subtle)' : undefined,
                      }}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setTableOverrides((prev) => ({
                            ...prev,
                            [table.tableName]: !(
                              prev[table.tableName] ?? defaultExpandedSet.has(table.tableName)
                            ),
                          }))
                        }
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono text-[13px] font-medium cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {isExpanded ? (
                          <ChevronDown
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          />
                        ) : (
                          <ChevronRight
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          />
                        )}
                        <span className="truncate">{table.tableName}</span>
                        <span
                          className="shrink-0 text-[11px] font-normal tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                          title={
                            aliasCols.length > 0
                              ? `${realCols.length} columns + ${aliasCols.length} virtual alias${aliasCols.length === 1 ? '' : 'es'}`
                              : `${realCols.length} columns`
                          }
                        >
                          {realCols.length}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPreviewTable(table.tableName)}
                        className="ide-icon-btn inline-flex h-[24px] items-center gap-1 rounded-[4px] px-1.5 text-[11px] cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                        title={`Preview rows from ${table.tableName}`}
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>Preview</span>
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="px-2.5 py-1.5 font-mono text-[12px]">
                        {visibleRealCols.map((col) => (
                          <div
                            key={col.name}
                            className="flex items-center justify-between gap-3 py-[3px]"
                          >
                            <span
                              className="flex min-w-0 items-center gap-1.5 truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {col.isPk && (
                                <span title="Primary key" className="shrink-0" style={{ color: 'var(--sql-number)' }}>
                                  <KeyRound className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                              {!col.isPk && col.isFk && (
                                <span
                                  title={`Foreign key → ${col.references ?? ''}`}
                                  className="shrink-0"
                                  style={{ color: 'var(--sql-keyword)' }}
                                >
                                  <Link2 className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                              <span className="truncate">{col.name}</span>
                            </span>
                            <span
                              className="shrink-0 text-[11px] uppercase"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {col.type}
                            </span>
                          </div>
                        ))}

                        {showAliases &&
                          aliasCols.map((col) => (
                            <div
                              key={col.name}
                              className="flex items-center justify-between gap-3 py-[3px]"
                              style={{ opacity: 0.82 }}
                            >
                              <span
                                className="flex min-w-0 items-center gap-1.5 truncate"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                <span className="truncate">{col.name}</span>
                              </span>
                              <span
                                className="shrink-0 text-[10px] uppercase"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                alias
                              </span>
                            </div>
                          ))}

                        {(hiddenRealCount > 0 || aliasCols.length > 0) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5">
                            {hiddenRealCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCols((prev) => ({
                                    ...prev,
                                    [table.tableName]: !prev[table.tableName],
                                  }))
                                }
                                className="py-0.5 font-sans text-[11px] hover:underline cursor-pointer"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {showAllReal
                                  ? 'Show fewer'
                                  : `+${hiddenRealCount} more column${hiddenRealCount === 1 ? '' : 's'}`}
                              </button>
                            )}
                            {aliasCols.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAliases((prev) => ({
                                    ...prev,
                                    [table.tableName]: !prev[table.tableName],
                                  }))
                                }
                                className="py-0.5 font-sans text-[11px] hover:underline cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {showAliases
                                  ? 'Hide aliases'
                                  : `${aliasCols.length} alias${aliasCols.length === 1 ? '' : 'es'}`}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Subtle database footer label */}
            <p
              className="mt-auto pt-4 text-[12px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {activeDb.id === 'hospital' ? 'Hospital database' : 'Enterprise database'} ·{' '}
              {activeDb.tables.length} tables
            </p>
          </div>
        )}

        {tab === 'hints' && (
          <div className="focus-fade space-y-3 px-4 py-4 sm:px-5 sm:py-5">
            {isMobileView && (
              <button
                type="button"
                onClick={() => setTab('problem')}
                className="inline-flex h-8 items-center gap-1 rounded-[5px] text-[12px] font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to problem</span>
              </button>
            )}

            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Reveal hints step by step when you need a nudge.
            </p>

            {hints.map((h, idx) => {
              const shown = idx < revealedHints;
              return (
                <div
                  key={h.label}
                  className="rounded-[6px] border p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <p
                    className="font-mono text-[12px] font-medium"
                    style={{ color: shown ? 'var(--accent)' : 'var(--text-muted)' }}
                  >
                    {h.label}
                  </p>
                  {shown ? (
                    <p
                      className="mt-2 text-[14px] leading-[1.6]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {h.text}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRevealedHints(idx + 1)}
                      className="mt-2 rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                      style={{
                        borderColor: 'var(--border)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Reveal hint {idx + 1}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'solution' && (
          <div className="focus-fade space-y-4 px-4 py-4 sm:px-5 sm:py-5">
            {isMobileView && (
              <button
                type="button"
                onClick={() => setTab('problem')}
                className="inline-flex h-8 items-center gap-1 rounded-[5px] text-[12px] font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to problem</span>
              </button>
            )}

            {!solutionRevealed ? (
              <div
                className="rounded-[6px] border p-4"
                style={{
                  backgroundColor: 'var(--bg-header)',
                  borderColor: 'var(--border)',
                }}
              >
                <p className="text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                  Try solving the query before inspecting the reference solution.
                </p>
                <button
                  type="button"
                  onClick={() => setSolutionRevealed(true)}
                  className="mt-3 rounded-[5px] border px-3 py-1.5 text-[13px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Reveal solution
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="font-mono text-[12px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Reference SQL
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySolution}
                      className="inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                      style={{
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {copiedSolution ? (
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedSolution ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadSolutionClick}
                      className="rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {confirmOverwrite ? 'Confirm replace' : 'Load into editor'}
                    </button>
                  </div>
                </div>

                {confirmOverwrite && (
                  <p className="text-[12px]" style={{ color: 'var(--warn)' }}>
                    Your editor has a draft query. Click &ldquo;Confirm replace&rdquo; to overwrite it, or copy above.
                  </p>
                )}

                <SqlCodeView code={question.solutionSql} />

                <div
                  className="rounded-[6px] border p-3 text-[13px] leading-[1.55]"
                  style={{
                    backgroundColor: 'var(--bg-header)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong style={{ color: 'var(--text-primary)' }}>Approach: </strong>
                  {question.hint}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
