'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Info,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { PandasCell, PandasColumnStats, PandasPreview } from '@/lib/pandas/types';

interface DataFrameViewerProps {
  preview: PandasPreview | null;
  emptyText?: string;
  highlightCols?: string[];
  compact?: boolean;
}

const MISSING_STYLE: Record<string, { bg: string; color: string; italic?: boolean }> = {
  nan: { bg: 'var(--warn-soft)', color: 'var(--warn)', italic: true },
  pdNA: { bg: 'var(--warn-soft)', color: 'var(--warn)', italic: true },
  NaT: { bg: 'var(--warn-soft)', color: 'var(--warn)', italic: true },
  none: { bg: 'var(--bg-elevated)', color: 'var(--text-muted)', italic: true },
  empty: { bg: 'var(--bg-elevated)', color: 'var(--text-muted)', italic: true },
};

function CellDisplay({ cell, onCopy }: { cell: PandasCell; onCopy: (v: string) => void }) {
  const miss = MISSING_STYLE[cell.k];
  const color = miss
    ? miss.color
    : cell.k === 'num'
      ? 'var(--sql-number)'
      : cell.k === 'bool'
        ? 'var(--sql-keyword)'
        : cell.k === 'date'
          ? 'var(--sql-function)'
          : 'var(--text-primary)';

  return (
    <td
      onClick={() => onCopy(cell.v)}
      title={`Click to copy (${cell.k}): ${cell.v}`}
      className="max-w-[260px] truncate border-b border-r px-2.5 py-1.5 font-mono text-[12px] last:border-r-0 cursor-pointer"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: miss ? miss.bg : 'transparent',
        color,
        fontStyle: miss?.italic ? 'italic' : 'normal',
      }}
    >
      {cell.v}
    </td>
  );
}

export default function DataFrameViewer({
  preview,
  emptyText = 'No DataFrame to display yet.',
  highlightCols = [],
  compact = false,
}: DataFrameViewerProps) {
  const [search, setSearch] = useState('');
  const [sortColIdx, setSortColIdx] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showIndex, setShowIndex] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [selectedCol, setSelectedCol] = useState<PandasColumnStats | null>(null);
  const [copiedNote, setCopiedNote] = useState<string | null>(null);

  const highlightSet = useMemo(() => new Set(highlightCols), [highlightCols]);

  const handleCopy = (val: string) => {
    try {
      void navigator.clipboard.writeText(val);
      setCopiedNote(val.slice(0, 24));
      window.setTimeout(() => setCopiedNote(null), 1200);
    } catch {}
  };

  const resetDisplay = () => {
    setSearch('');
    setSortColIdx(null);
    setSortDir('asc');
    setSelectedCol(null);
  };

  // Display-only filter & sort — NEVER alters validation DataFrames!
  const displayedRows = useMemo(() => {
    if (!preview || !preview.rows || !preview.index) return [];
    const indexed = preview.rows.map((cells, i) => ({ idxLabel: preview.index![i] ?? String(i), cells }));
    const q = search.trim().toLowerCase();
    const filtered = q
      ? indexed.filter((r) => r.cells.some((c) => c.v.toLowerCase().includes(q)))
      : indexed;
    if (sortColIdx === null) return filtered;
    return [...filtered].sort((a, b) => {
      const ca = a.cells[sortColIdx];
      const cb = b.cells[sortColIdx];
      const na = ca?.k === 'num' ? Number(ca.v) : Number.NaN;
      const nb = cb?.k === 'num' ? Number(cb.v) : Number.NaN;
      let cmp = 0;
      if (!Number.isNaN(na) && !Number.isNaN(nb)) cmp = na - nb;
      else cmp = String(ca?.v ?? '').localeCompare(String(cb?.v ?? ''));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [preview, search, sortColIdx, sortDir]);

  if (!preview) {
    return (
      <div className="p-4 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
        {emptyText}
      </div>
    );
  }

  if (preview.kind === 'scalar') {
    return (
      <div className="p-4 space-y-2">
        <p className="font-mono text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>
          {preview.label} · {preview.pyType}
        </p>
        <div
          className="inline-block rounded-[6px] border px-4 py-2.5 font-mono text-[15px] font-semibold"
          style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)', color: 'var(--accent)' }}
        >
          {preview.repr ?? preview.value?.v ?? ''}
        </div>
      </div>
    );
  }

  const cols = preview.columns ?? [];
  const shapeText = preview.shape ? `${preview.shape[0]} rows × ${preview.shape[1]} cols` : '';
  const hasDisplayTransform = Boolean(search.trim()) || sortColIdx !== null;

  const content = (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${expanded ? 'h-full w-full rounded-[8px] border' : ''}`}
      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
    >
      {/* Compact Viewer Toolbar */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-[11.5px]"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {preview.label}
          </span>
          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
            {shapeText}
          </span>
          {preview.truncatedRows && (
            <span className="rounded-[3px] border px-1.5 font-mono text-[10px]" style={{ borderColor: 'var(--warn-border)', color: 'var(--warn)' }}>
              Preview capped at 200 rows
            </span>
          )}
          {hasDisplayTransform && (
            <span className="rounded-[3px] border px-1.5 font-mono text-[10px]" style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}>
              Display view only
            </span>
          )}
          {copiedNote && (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px]" style={{ color: 'var(--accent)' }}>
              <Copy className="h-3 w-3" aria-hidden="true" />
              Copied
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!compact && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter view…"
                aria-label="Filter displayed DataFrame rows"
                className="h-[24px] w-[118px] sm:w-[140px] rounded-[4px] border pl-6 pr-1.5 text-[11.5px] focus:outline-none"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowIndex((v) => !v)}
            aria-pressed={showIndex}
            className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] cursor-pointer"
            style={{
              borderColor: showIndex ? 'var(--accent-border)' : 'var(--border)',
              color: showIndex ? 'var(--accent)' : 'var(--text-muted)',
              backgroundColor: 'var(--bg-app)',
            }}
          >
            idx
          </button>
          {hasDisplayTransform && (
            <button
              type="button"
              onClick={resetDisplay}
              aria-label="Reset DataFrame view"
              className="ide-icon-btn grid h-6 w-6 place-items-center rounded-[4px] border cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Exit fullscreen DataFrame' : 'Expand DataFrame fullscreen'}
            className="ide-icon-btn grid h-6 w-6 place-items-center rounded-[4px] border cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            {expanded ? <Minimize2 className="h-3 w-3" aria-hidden="true" /> : <Maximize2 className="h-3 w-3" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Scrollable Table + Optional Collapsible Column Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          role="region"
          aria-label={`${preview.label} data table`}
          tabIndex={0}
          className="min-w-0 flex-1 overflow-auto"
        >
          <table className="w-max min-w-full border-collapse text-left">
            <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-sidebar)' }}>
              <tr>
                {showIndex && (
                  <th
                    className="border-b border-r px-2.5 py-2 font-mono text-[10.5px] font-medium"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    {preview.indexName || '#'}
                  </th>
                )}
                {cols.map((col, ci) => {
                  const isSorted = sortColIdx === ci;
                  const isHl = highlightSet.has(col.name);
                  return (
                    <th
                      key={col.name}
                      className="border-b border-r px-2.5 py-1.5 last:border-r-0"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: isHl ? 'var(--accent-soft)' : 'var(--bg-sidebar)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (sortColIdx === ci) {
                              if (sortDir === 'asc') setSortDir('desc');
                              else setSortColIdx(null);
                            } else {
                              setSortColIdx(ci);
                              setSortDir('asc');
                            }
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[11.5px] font-semibold cursor-pointer"
                          style={{ color: isHl ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          <span>{col.name}</span>
                          {isSorted && (sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </button>
                        <button
                          type="button"
                          aria-label={`Inspect column ${col.name}`}
                          onClick={() => setSelectedCol((cur) => (cur?.name === col.name ? null : col))}
                          className="ide-icon-btn grid h-5 w-5 place-items-center rounded-[3px] cursor-pointer"
                          style={{ color: selectedCol?.name === col.name ? 'var(--accent)' : 'var(--text-muted)' }}
                        >
                          <Info className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="font-mono text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                        {col.dtype}
                      </p>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {displayedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={cols.length + (showIndex ? 1 : 0)}
                    className="px-4 py-6 text-center text-[12.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {search.trim() ? 'No rows match your view filter.' : 'Empty DataFrame (0 rows).'}
                  </td>
                </tr>
              ) : (
                displayedRows.map((row, ri) => (
                  <tr key={ri} className="sql-table-row">
                    {showIndex && (
                      <td
                        className="border-b border-r px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-gutter)', color: 'var(--text-muted)' }}
                      >
                        {row.idxLabel}
                      </td>
                    )}
                    {row.cells.map((cell, ci) => (
                      <CellDisplay key={ci} cell={cell} onCopy={handleCopy} />
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Collapsible Column Inspector */}
        {selectedCol && (
          <aside
            aria-label={`Column inspector: ${selectedCol.name}`}
            className="w-[210px] shrink-0 overflow-y-auto border-l p-3 text-[11.5px] space-y-2"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                {selectedCol.name}
              </p>
              <button
                type="button"
                aria-label="Close column inspector"
                onClick={() => setSelectedCol(null)}
                className="grid h-5 w-5 place-items-center rounded-[3px] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1 font-mono" style={{ color: 'var(--text-secondary)' }}>
              <p>dtype: <span style={{ color: 'var(--text-primary)' }}>{selectedCol.dtype}</span></p>
              <p>non-null: <span style={{ color: 'var(--text-primary)' }}>{selectedCol.nonNull}</span></p>
              <p>missing: <span style={{ color: selectedCol.nullCount > 0 ? 'var(--warn)' : 'var(--text-primary)' }}>{selectedCol.nullCount}</span></p>
              <p>unique: <span style={{ color: 'var(--text-primary)' }}>{selectedCol.unique}</span></p>
              {typeof selectedCol.min === 'number' && (
                <>
                  <hr className="my-1.5 border-0 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                  <p>min: <span style={{ color: 'var(--sql-number)' }}>{selectedCol.min}</span></p>
                  <p>max: <span style={{ color: 'var(--sql-number)' }}>{selectedCol.max}</span></p>
                  <p>mean: <span style={{ color: 'var(--sql-number)' }}>{selectedCol.mean}</span></p>
                  <p>median: <span style={{ color: 'var(--sql-number)' }}>{selectedCol.median}</span></p>
                </>
              )}
              {selectedCol.top && selectedCol.top.length > 0 && (
                <>
                  <hr className="my-1.5 border-0 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                  <p className="text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>Most frequent</p>
                  {selectedCol.top.map((t, i) => (
                    <p key={i} className="truncate flex justify-between gap-2">
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>{t.value}</span>
                      <span>{t.count}</span>
                    </p>
                  ))}
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );

  if (expanded) {
    return (
      <div
        className="fixed inset-0 z-[80] p-3 sm:p-6 flex"
        style={{ backgroundColor: 'rgba(0,0,0,0.68)' }}
      >
        {content}
      </div>
    );
  }
  return content;
}
