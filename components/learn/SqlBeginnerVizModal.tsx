'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { BeginnerSqlVizResult } from '@/lib/learn/sqlBeginnerViz';

interface SqlBeginnerVizModalProps {
  open: boolean;
  result: BeginnerSqlVizResult | null;
  onClose: () => void;
}

export default function SqlBeginnerVizModal({ open, result, onClose }: SqlBeginnerVizModalProps) {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!open) {
      queueMicrotask(() => {
        setIdx(0);
        setPlaying(false);
      });
    }
  }, [open]);

  const steps = result && result.supported ? result.steps : [];

  useEffect(() => {
    if (!open || !playing || steps.length === 0) return;
    const t = window.setTimeout(() => {
      setIdx((cur) => {
        if (cur >= steps.length - 1) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, 1250);
    return () => window.clearTimeout(t);
  }, [open, playing, idx, steps.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setIdx((c) => Math.min(steps.length - 1, c + 1));
      else if (e.key === 'ArrowLeft') setIdx((c) => Math.max(0, c - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, steps.length]);

  if (!open || !result) return null;

  const step = steps[idx] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SQL beginner execution visualizer"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-[920px] flex-col overflow-hidden rounded-[8px] border"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Step-by-Step SQL Visualizer
            </h2>
            <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              Logical educational steps backed by live SQLite data
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SQL visualizer"
            className="ide-icon-btn rounded-[5px] p-1.5 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!result.supported ? (
          <div className="p-6 text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {result.reason}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div
                className="rounded-[6px] border p-3"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {step?.title}
                  </span>
                  <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                    Step {idx + 1} / {steps.length}
                  </span>
                </div>
                <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  {step?.explanation}
                </p>
                <code
                  className="mt-2 block overflow-x-auto rounded-[4px] border px-2.5 py-1.5 font-mono text-[11.5px]"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-editor)', color: 'var(--sql-keyword)' }}
                >
                  {step?.clause}
                </code>
              </div>

              {step && (
                <div className="overflow-x-auto rounded-[6px] border" style={{ borderColor: 'var(--border)' }}>
                  <table className="w-full min-w-[360px] text-left font-mono text-[12px]">
                    <thead>
                      <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                        {step.columns.map((c, ci) => (
                          <th key={`${c}-${ci}`} className="whitespace-nowrap px-3 py-2 font-medium">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {step.rows.map((r, ri) => {
                        const rowBg =
                          r.status === 'kept' || r.status === 'matched'
                            ? 'var(--accent-soft)'
                            : r.status === 'unmatched'
                              ? 'var(--warn-soft)'
                              : 'transparent';
                        return (
                          <tr
                            key={ri}
                            className="border-t"
                            style={{
                              borderColor: 'var(--border)',
                              backgroundColor: rowBg,
                              opacity: r.status === 'excluded' ? 0.38 : 1,
                              textDecoration: r.status === 'excluded' ? 'line-through' : 'none',
                            }}
                          >
                            {r.values.map((v, vi) => (
                              <td
                                key={vi}
                                className="whitespace-nowrap px-3 py-1.5"
                                style={{ color: v === null ? 'var(--text-muted)' : 'var(--text-primary)' }}
                              >
                                {v === null ? 'NULL' : String(v)}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {step?.note && (
                <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {step.note}
                </p>
              )}
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { setPlaying(false); setIdx(0); }}
                  aria-label="Restart"
                  className="ide-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-[5px] border cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => { setPlaying(false); setIdx((c) => Math.max(0, c - 1)); }}
                  disabled={idx === 0}
                  aria-label="Previous step"
                  className="ide-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-[5px] border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (idx >= steps.length - 1) setIdx(0);
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setPlaying(false); setIdx((c) => Math.min(steps.length - 1, c + 1)); }}
                  disabled={idx >= steps.length - 1}
                  aria-label="Next step"
                  className="ide-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-[5px] border cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Verified output: {result.finalRowCount} row(s)
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
