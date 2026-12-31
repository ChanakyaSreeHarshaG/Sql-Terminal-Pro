'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { BeginnerTraceStep } from '@/lib/learn/types';

interface PythonBeginnerVizModalProps {
  open: boolean;
  code: string;
  stdin: string;
  steps: BeginnerTraceStep[];
  truncated: boolean;
  error?: string | null;
  onClose: () => void;
}

export default function PythonBeginnerVizModal({
  open,
  code,
  stdin,
  steps,
  truncated,
  error,
  onClose,
}: PythonBeginnerVizModalProps) {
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
    }, 950);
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

  if (!open) return null;

  const lines = code.split('\n');
  const step = steps[idx] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Python beginner execution visualizer"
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
              Step-by-Step Python Visualizer
            </h2>
            <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              Real CPython execution trace {truncated ? '· capped at 250 steps' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close visualizer"
            className="ide-icon-btn rounded-[5px] p-1.5 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error ? (
          <div className="p-6 text-[13px]" style={{ color: 'var(--danger)' }}>
            Could not visualize: {error}
          </div>
        ) : steps.length === 0 ? (
          <div className="p-6 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            No executable steps were captured for this program.
          </div>
        ) : (
          <>
            <div className="grid flex-1 grid-cols-1 gap-0 overflow-y-auto md:grid-cols-2">
              {/* Code pane */}
              <div
                className="border-b p-4 font-mono text-[12.5px] leading-[1.7] md:border-b-0 md:border-r"
                style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}
              >
                {lines.map((ln, i) => {
                  const lineNo = i + 1;
                  const active = step?.line === lineNo;
                  return (
                    <div
                      key={i}
                      className="flex rounded-[3px] px-1.5"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      <span
                        className="mr-3 w-5 shrink-0 select-none text-right text-[11px]"
                        style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                      >
                        {lineNo}
                      </span>
                      <span className="whitespace-pre-wrap break-words">{ln || ' '}</span>
                    </div>
                  );
                })}
                {stdin.trim() && (
                  <div className="mt-4 rounded-[5px] border p-2 text-[11.5px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}>
                    <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                      Standard input
                    </div>
                    <pre className="whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>{stdin}</pre>
                  </div>
                )}
              </div>

              {/* Explanation + Variables + Output */}
              <div className="flex flex-col gap-3 p-4">
                <div
                  className="rounded-[6px] border p-3"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
                >
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                    <span>
                      Step {idx + 1} of {steps.length}
                      {step?.iteration ? ` · Iteration ${step.iteration}` : ''}
                    </span>
                    <span className="uppercase" style={{ color: 'var(--text-muted)' }}>
                      Line {step?.line}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    {step?.explanation}
                  </p>
                </div>

                <div>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Variables
                  </h3>
                  {step && step.vars.length > 0 ? (
                    <div className="overflow-hidden rounded-[6px] border" style={{ borderColor: 'var(--border)' }}>
                      <table className="w-full text-left font-mono text-[12px]">
                        <thead>
                          <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                            <th className="px-2.5 py-1.5 font-medium">Name</th>
                            <th className="px-2.5 py-1.5 font-medium">Type</th>
                            <th className="px-2.5 py-1.5 font-medium">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {step.vars.map((v) => (
                            <tr
                              key={v.name}
                              className="border-t"
                              style={{
                                borderColor: 'var(--border)',
                                backgroundColor: v.changed ? 'var(--accent-soft)' : 'transparent',
                              }}
                            >
                              <td className="px-2.5 py-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>{v.name}</td>
                              <td className="px-2.5 py-1.5" style={{ color: 'var(--text-muted)' }}>{v.type}</td>
                              <td className="px-2.5 py-1.5 break-all" style={{ color: v.changed ? 'var(--accent)' : 'var(--text-secondary)' }}>
                                {v.previousValue && v.changed && (
                                  <span className="mr-1.5 line-through opacity-60">{v.previousValue}</span>
                                )}
                                {v.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      No variables created yet.
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Console Output
                  </h3>
                  <pre
                    className="min-h-[56px] whitespace-pre-wrap rounded-[6px] border p-2.5 font-mono text-[12px]"
                    style={{
                      backgroundColor: 'var(--bg-editor)',
                      borderColor: 'var(--border)',
                      color: step?.stdout ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {step?.stdout || '(no output yet)'}
                  </pre>
                </div>
              </div>
            </div>

            {/* Playback bar */}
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
              <input
                type="range"
                min={0}
                max={Math.max(0, steps.length - 1)}
                value={idx}
                aria-label="Execution step scrubber"
                onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }}
                className="w-40 accent-[var(--accent)] sm:w-56"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
