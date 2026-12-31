'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, KeyRound, Link2 } from 'lucide-react';
import type { DatabaseDefinition, SqlQuestion, SqlTableSchema } from '@/data/sqlPracticeData';
import { isVirtualAliasColumn } from '@/lib/sqlUtils';

interface InterviewSchemaPaneProps {
  question: SqlQuestion;
  activeDb: DatabaseDefinition;
  onPreviewTable?: (tableName: string) => void;
}

/**
 * Minimal schema explorer strictly without Hints, Solutions, or Coach metadata.
 * Reused inside Active Interview Workspace and Interview Replay.
 */
export default function InterviewSchemaPane({
  question,
  activeDb,
  onPreviewTable,
}: InterviewSchemaPaneProps) {
  const [schemaScope, setSchemaScope] = useState<'relevant' | 'all'>('relevant');
  const [tableOverrides, setTableOverrides] = useState<Record<string, boolean>>({});
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});
  const [expandedAliases, setExpandedAliases] = useState<Record<string, boolean>>({});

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

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3
          className="text-[13px] font-semibold tracking-[-0.01em]"
          style={{ color: 'var(--text-primary)' }}
        >
          Database schema
        </h3>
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
                borderColor: 'var(--border)',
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
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono text-[12.5px] font-medium cursor-pointer"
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
                {onPreviewTable && (
                  <button
                    type="button"
                    onClick={() => onPreviewTable(table.tableName)}
                    title={`Preview ${table.tableName} rows`}
                    className="ide-icon-btn inline-flex shrink-0 items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11px] cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                )}
              </div>

              {isExpanded && (
                <div className="divide-y px-2.5 py-1 font-mono text-[12px]" style={{ borderColor: 'var(--border-subtle)' }}>
                  {visibleRealCols.map((col) => (
                    <div
                      key={col.name}
                      className="flex items-center justify-between gap-2 py-1"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5 truncate" style={{ color: 'var(--text-primary)' }}>
                        {col.isPk && (
                          <KeyRound className="h-3 w-3 shrink-0" style={{ color: 'var(--sql-number)' }} aria-label="Primary key" />
                        )}
                        {!col.isPk && col.isFk && (
                          <Link2 className="h-3 w-3 shrink-0" style={{ color: 'var(--sql-function)' }} aria-label="Foreign key" />
                        )}
                        <span className="truncate">{col.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {col.type}
                      </span>
                    </div>
                  ))}
                  {hiddenRealCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCols((prev) => ({
                          ...prev,
                          [table.tableName]: !prev[table.tableName],
                        }))
                      }
                      className="w-full py-1 text-left font-sans text-[11px] hover:underline cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {showAllReal ? 'Show fewer columns' : `Show ${hiddenRealCount} more column${hiddenRealCount === 1 ? '' : 's'}`}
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
                      className="w-full py-1 text-left font-sans text-[11px] hover:underline cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {showAliases
                        ? 'Hide virtual aliases'
                        : `${aliasCols.length} virtual alias${aliasCols.length === 1 ? '' : 'es'}`}
                    </button>
                  )}
                  {showAliases &&
                    aliasCols.map((col) => (
                      <div key={col.name} className="flex items-center justify-between gap-2 py-1 opacity-75">
                        <span className="truncate italic" style={{ color: 'var(--text-secondary)' }}>
                          {col.name}
                        </span>
                        <span className="shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          alias
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
