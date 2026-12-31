'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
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
  PlayCircle,
} from 'lucide-react';
import type { DatabaseDefinition, SqlQuestion, SqlTableSchema } from '@/data/sqlPracticeData';
import { isVirtualAliasColumn } from '@/lib/sqlUtils';
import { getProgressiveHintsForQuestion } from '@/lib/sqlCoach/hints';
import { getRelatedConcepts } from '@/lib/sqlCoach/concepts';
import { getAlternativesForQuestion } from '@/lib/sqlCoach/alternatives';
import type { SqlDiagnosis } from '@/lib/sqlCoach/diagnostics';
import { SqlCodeView } from './SqlCodeView';

export type ProblemLeftTab = 'problem' | 'hints' | 'solution';

interface FocusProblemPanelProps {
  question: SqlQuestion;
  questionNumber: number;
  totalQuestions: number;
  isSolved: boolean;
  activeDb: DatabaseDefinition;
  hasUserDraft: boolean;
  isMobileView?: boolean;
  /** Controlled optional tab trigger (e.g. from "Understand mistake →") */
  requestedTab?: { tab: ProblemLeftTab; nonce: number } | null;
  /** Current diagnostic feedback for the latest Check / Run attempt */
  diagnoses?: SqlDiagnosis[];
  /** Whether the editor has been edited since the diagnosed attempt */
  isDiagnosisStale?: boolean;
  /** Track hint/solution usage for Phase 4 analytics without marking solved */
  onHintRevealed?: (level: 1 | 2 | 3) => void;
  onSolutionViewed?: () => void;
  onOpenGuidedExample?: (exampleId: string) => void;
  onFocusEditorLine?: (line: number) => void;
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
  requestedTab,
  diagnoses = [],
  isDiagnosisStale = false,
  onHintRevealed,
  onSolutionViewed,
  onOpenGuidedExample,
  onFocusEditorLine,
  onPrev,
  onNext,
  onPreviewTable,
  onLoadSolution,
}: FocusProblemPanelProps) {
  const [localTab, setLocalTab] = useState<{ tab: ProblemLeftTab; seenNonce: number }>({
    tab: requestedTab?.tab ?? 'problem',
    seenNonce: requestedTab?.nonce ?? 0,
  });

  // React 19 safe derived override when parent explicitly requests a tab (e.g. "Understand mistake →")
  const tab: ProblemLeftTab =
    requestedTab && requestedTab.nonce !== localTab.seenNonce
      ? requestedTab.tab
      : localTab.tab;

  const setTab = (next: ProblemLeftTab) => {
    setLocalTab({ tab: next, seenNonce: requestedTab?.nonce ?? 0 });
  };

  const [revealedHints, setRevealedHints] = useState(1);
  const [solutionRevealed, setSolutionRevealed] = useState(false);
  const [activeSolutionKey, setActiveSolutionKey] = useState<string>('reference');
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [expandedConceptId, setExpandedConceptId] = useState<string | null>(null);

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

  const defaultExpandedSet = useMemo(() => {
    if (relevantTableNames.length > 0) return new Set(relevantTableNames.slice(0, 3));
    return new Set(activeDb.tables[0] ? [activeDb.tables[0].tableName] : []);
  }, [relevantTableNames, activeDb.tables]);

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

  const progressiveHints = useMemo(() => getProgressiveHintsForQuestion(question), [question]);
  const relatedConcepts = useMemo(
    () => getRelatedConcepts(question.category, question.solutionSql),
    [question.category, question.solutionSql]
  );
  const alternatives = useMemo(() => getAlternativesForQuestion(question.id), [question.id]);

  const activeAlt = alternatives.find((a) => a.id === activeSolutionKey) ?? null;
  const activeSolutionSql = activeAlt ? activeAlt.sql : question.solutionSql;

  const diffColor =
    question.difficulty === 'Easy'
      ? 'var(--diff-easy)'
      : question.difficulty === 'Medium'
        ? 'var(--diff-medium)'
        : 'var(--diff-hard)';

  const cleanCategory = question.category.replace(/^Pattern \d+:\s*/, '');

  const handleCopySolution = () => {
    navigator.clipboard.writeText(activeSolutionSql);
    setCopiedSolution(true);
    setTimeout(() => setCopiedSolution(false), 1800);
  };

  const handleLoadSolutionClick = () => {
    if (hasUserDraft && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    onLoadSolution(activeSolutionSql);
    setConfirmOverwrite(false);
  };

  const handleRevealHint = (level: 1 | 2 | 3) => {
    setRevealedHints((prev) => Math.max(prev, level));
    onHintRevealed?.(level);
  };

  const handleRevealSolution = () => {
    setSolutionRevealed(true);
    onSolutionViewed?.();
  };

  const hintCards: { level: 1 | 2 | 3; label: string; text: string; isCode?: boolean }[] = [
    { level: 1, label: 'Level 1 · Think', text: progressiveHints.think },
    { level: 2, label: 'Level 2 · Approach', text: progressiveHints.approach },
    { level: 3, label: 'Level 3 · Structure', text: progressiveHints.structure, isCode: true },
  ];

  const hasFreshDiagnoses = diagnoses.length > 0 && !isDiagnosisStale;

  return (
    <aside
      aria-label="Problem and database schema"
      className="flex h-full min-h-0 flex-col md:border-r"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Desktop/Tablet Tab Bar (Hidden on mobile to avoid redundant tab rows) */}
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
                  className="relative flex h-full items-center gap-1.5 text-[13px] font-medium capitalize transition-colors duration-100 cursor-pointer"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span>{t}</span>
                  {t === 'hints' && hasFreshDiagnoses && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'var(--warn)' }}
                    />
                  )}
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

            <h1
              className="mt-2 text-[22px] leading-[1.22] font-semibold tracking-[-0.02em] sm:text-[24px]"
              style={{ color: 'var(--text-primary)' }}
            >
              {question.title}
            </h1>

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
                    borderColor: hasFreshDiagnoses ? 'var(--warn-border)' : 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Lightbulb className="h-3.5 w-3.5" style={{ color: hasFreshDiagnoses ? 'var(--warn)' : 'var(--text-secondary)' }} aria-hidden="true" />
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

            <hr className="my-4 border-0 border-t" style={{ borderColor: 'var(--border)' }} />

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
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                        )}
                        <span className="truncate">{table.tableName}</span>
                        <span className="shrink-0 text-[11px] font-normal tabular-nums" style={{ color: 'var(--text-muted)' }}>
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
                          <div key={col.name} className="flex items-center justify-between gap-3 py-[3px]">
                            <span className="flex min-w-0 items-center gap-1.5 truncate" style={{ color: 'var(--text-primary)' }}>
                              {col.isPk && (
                                <span title="Primary key" className="shrink-0" style={{ color: 'var(--sql-number)' }}>
                                  <KeyRound className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                              {!col.isPk && col.isFk && (
                                <span title={`Foreign key → ${col.references ?? ''}`} className="shrink-0" style={{ color: 'var(--sql-keyword)' }}>
                                  <Link2 className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                              <span className="truncate">{col.name}</span>
                            </span>
                            <span className="shrink-0 text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>
                              {col.type}
                            </span>
                          </div>
                        ))}

                        {showAliases &&
                          aliasCols.map((col) => (
                            <div key={col.name} className="flex items-center justify-between gap-3 py-[3px]" style={{ opacity: 0.82 }}>
                              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>{col.name}</span>
                              <span className="shrink-0 text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>alias</span>
                            </div>
                          ))}

                        {(hiddenRealCount > 0 || aliasCols.length > 0) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5">
                            {hiddenRealCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCols((prev) => ({ ...prev, [table.tableName]: !prev[table.tableName] }))
                                }
                                className="py-0.5 font-sans text-[11px] hover:underline cursor-pointer"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {showAllReal ? 'Show fewer' : `+${hiddenRealCount} more column${hiddenRealCount === 1 ? '' : 's'}`}
                              </button>
                            )}
                            {aliasCols.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAliases((prev) => ({ ...prev, [table.tableName]: !prev[table.tableName] }))
                                }
                                className="py-0.5 font-sans text-[11px] hover:underline cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {showAliases ? 'Hide aliases' : `${aliasCols.length} alias${aliasCols.length === 1 ? '' : 'es'}`}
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

            <p className="mt-auto pt-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {activeDb.id === 'hospital' ? 'Hospital database' : 'Enterprise database'} · {activeDb.tables.length} tables
            </p>
          </div>
        )}

        {tab === 'hints' && (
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

            {/* Attempt Feedback — Rule-based local SQL Coach */}
            {hasFreshDiagnoses && (
              <section aria-label="Understand your result" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[11px] font-medium tracking-wider uppercase" style={{ color: 'var(--warn)' }}>
                    Understand your result
                  </p>
                  <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Rule-based analysis
                  </span>
                </div>

                {diagnoses.slice(0, 2).map((d) => {
                  const isConfirmed = d.confidence === 'confirmed';
                  return (
                    <div
                      key={d.id}
                      className="rounded-[6px] border p-3.5 space-y-2"
                      style={{
                        backgroundColor: isConfirmed ? 'var(--error-soft)' : 'var(--warn-soft)',
                        borderColor: isConfirmed ? 'var(--error-border)' : 'var(--warn-border)',
                      }}
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          style={{ color: isConfirmed ? 'var(--error)' : 'var(--warn)' }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-mono uppercase tracking-wide" style={{ color: isConfirmed ? 'var(--error)' : 'var(--warn)' }}>
                            {d.confidence === 'confirmed' ? 'Confirmed issue' : d.confidence === 'likely' ? 'Possible issue' : 'Suggestion'}
                          </p>
                          <p className="mt-0.5 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {d.title}
                          </p>
                        </div>
                      </div>

                      {d.actualRowCount !== undefined && d.expectedRowCount !== undefined && (
                        <div className="flex items-center gap-4 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          <span>Your result: <strong style={{ color: 'var(--text-primary)' }}>{d.actualRowCount}</strong></span>
                          <span>Expected: <strong style={{ color: 'var(--text-primary)' }}>{d.expectedRowCount}</strong></span>
                        </div>
                      )}

                      <p className="text-[12px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>Why this matters: </strong>
                        {d.whyItMatters}
                      </p>
                      <p className="text-[12px] leading-[1.55]" style={{ color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>Try this: </strong>
                        {d.tryThis}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {d.errorLine && onFocusEditorLine && (
                          <button
                            type="button"
                            onClick={() => onFocusEditorLine(d.errorLine!)}
                            className="rounded-[4px] border px-2 py-1 font-mono text-[11px] cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-header)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            Focus line {d.errorLine}
                          </button>
                        )}
                        {revealedHints < 3 && (
                          <button
                            type="button"
                            onClick={() => handleRevealHint(Math.min(3, revealedHints + 1) as 1 | 2 | 3)}
                            className="rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-header)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            Reveal next hint
                          </button>
                        )}
                        {d.visualizeExampleId && onOpenGuidedExample && (
                          <button
                            type="button"
                            onClick={() => onOpenGuidedExample(d.visualizeExampleId!)}
                            className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-border)',
                              color: 'var(--accent)',
                            }}
                          >
                            <PlayCircle className="h-3 w-3" aria-hidden="true" />
                            <span>Visualize example</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* 3-Level Progressive Guided Hints */}
            <section aria-label="Guided hints" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-medium tracking-wider uppercase" style={{ color: 'var(--text-secondary)' }}>
                  Guided hints
                </p>
                <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Does not mark solved
                </span>
              </div>

              {hintCards.map((h) => {
                const shown = h.level <= revealedHints;
                return (
                  <div
                    key={h.level}
                    className="rounded-[6px] border p-3.5"
                    style={{
                      backgroundColor: 'var(--bg-header)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <p
                      className="font-mono text-[11px] font-medium uppercase tracking-wide"
                      style={{ color: shown ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      {h.label}
                    </p>
                    {shown ? (
                      h.isCode ? (
                        <div className="mt-2.5">
                          <SqlCodeView code={h.text} />
                          <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            Fill in the ___ blanks with the appropriate columns and conditions.
                          </p>
                        </div>
                      ) : (
                        <p className="mt-2 text-[13px] leading-[1.6]" style={{ color: 'var(--text-primary)' }}>
                          {h.text}
                        </p>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRevealHint(h.level)}
                        className="mt-2 rounded-[5px] border px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                        style={{
                          borderColor: 'var(--border)',
                          color: 'var(--text-secondary)',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      >
                        Reveal level {h.level}
                      </button>
                    )}
                  </div>
                );
              })}

              {revealedHints >= 3 && (
                <button
                  type="button"
                  onClick={() => setTab('solution')}
                  className="text-[12px] font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Open Solution tab →
                </button>
              )}
            </section>

            {/* Related Concepts (collapsed by default) */}
            {relatedConcepts.length > 0 && (
              <section aria-label="Related concepts" className="space-y-2 pt-1">
                <p className="font-mono text-[11px] font-medium tracking-wider uppercase" style={{ color: 'var(--text-secondary)' }}>
                  Related concepts
                </p>
                {relatedConcepts.map((c) => {
                  const open = expandedConceptId === c.id;
                  return (
                    <div
                      key={c.id}
                      className="overflow-hidden rounded-[6px] border"
                      style={{
                        backgroundColor: 'var(--bg-header)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpandedConceptId(open ? null : c.id)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] font-medium cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <span className="flex items-center gap-2">
                          <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                          <span>{c.title}</span>
                        </span>
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                        )}
                      </button>
                      {open && (
                        <div className="space-y-2 border-t px-3 py-2.5 text-[12px] leading-[1.55]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                          <p>{c.definition}</p>
                          <p>
                            <strong style={{ color: 'var(--text-primary)' }}>When to use: </strong>
                            {c.whenToUse}
                          </p>
                          <SqlCodeView code={c.example} />
                          <p>
                            <strong style={{ color: 'var(--warn)' }}>Common mistake: </strong>
                            {c.commonMistake}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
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
                  Try solving the query before inspecting the reference solution. Viewing the solution does not mark the question solved.
                </p>
                <button
                  type="button"
                  onClick={handleRevealSolution}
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
                {/* Approach switcher when verified alternatives exist */}
                {alternatives.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSolutionKey('reference');
                        setConfirmOverwrite(false);
                      }}
                      className="rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: activeSolutionKey === 'reference' ? 'var(--accent-soft)' : 'transparent',
                        borderColor: activeSolutionKey === 'reference' ? 'var(--accent-border)' : 'var(--border)',
                        color: activeSolutionKey === 'reference' ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      Reference SQL
                    </button>
                    {alternatives.map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => {
                          setActiveSolutionKey(alt.id);
                          setConfirmOverwrite(false);
                        }}
                        className="rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: activeSolutionKey === alt.id ? 'var(--accent-soft)' : 'transparent',
                          borderColor: activeSolutionKey === alt.id ? 'var(--accent-border)' : 'var(--border)',
                          color: activeSolutionKey === alt.id ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {alt.approachName}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {activeAlt ? activeAlt.approachName : 'Reference SQL'}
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

                <SqlCodeView code={activeSolutionSql} />

                {activeAlt ? (
                  <div
                    className="space-y-2 rounded-[6px] border p-3 text-[12px] leading-[1.55]"
                    style={{
                      backgroundColor: 'var(--bg-header)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <p>
                      <strong style={{ color: 'var(--text-primary)' }}>How it works: </strong>
                      {activeAlt.explanation}
                    </p>
                    <p>
                      <strong style={{ color: 'var(--text-primary)' }}>Key difference: </strong>
                      {activeAlt.differences}
                    </p>
                    <p>
                      <strong style={{ color: 'var(--warn)' }}>Edge cases: </strong>
                      {activeAlt.edgeCases}
                    </p>
                  </div>
                ) : (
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
                )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
