'use client';

import React from 'react';
import { AlertCircle, ArrowLeft, BookOpen, Flag, Table2 } from 'lucide-react';
import { describeFallbackKind, type VizFallbackInfo } from '@/lib/visualizer/types';

interface VizFallbackCardProps {
  info: VizFallbackInfo;
  onViewResults?: () => void;
  onOpenExample?: () => void;
  onReturnToEditor?: () => void;
  onReportIssue?: () => void;
}

/**
 * Contextual, honest fallback card for unsupported/error/partial visualization states.
 * Never silently replaces learner code with a guided example.
 */
export default function VizFallbackCard({
  info,
  onViewResults,
  onOpenExample,
  onReturnToEditor,
  onReportIssue,
}: VizFallbackCardProps) {
  const meta = describeFallbackKind(info.kind);

  return (
    <div
      role="status"
      className="mx-auto my-4 max-w-[560px] space-y-3 rounded-[8px] border p-4 sm:p-5 text-[13px]"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0"
          style={{ color: meta.color }}
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{info.title}</span>
            <span
              className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase"
              style={{
                borderColor: 'var(--border)',
                color: meta.color,
                backgroundColor: 'var(--bg-app)',
              }}
            >
              {meta.label}
            </span>
          </div>
          <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {info.message}
          </p>
        </div>
      </div>

      {info.unsupportedConstructs && info.unsupportedConstructs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pl-6">
          {info.unsupportedConstructs.map((c) => (
            <span
              key={c}
              className="rounded-[4px] border px-2 py-0.5 font-mono text-[11px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {c}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pl-6 pt-1">
        {onViewResults && (
          <button
            type="button"
            onClick={onViewResults}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View actual results</span>
          </button>
        )}
        {onOpenExample && (
          <button
            type="button"
            onClick={onOpenExample}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
            style={{
              borderColor: 'var(--accent-border)',
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open guided example</span>
          </button>
        )}
        {onReturnToEditor && (
          <button
            type="button"
            onClick={onReturnToEditor}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Return to editor</span>
          </button>
        )}
        {onReportIssue && (
          <button
            type="button"
            onClick={onReportIssue}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-2.5 text-[12px] font-medium cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Report issue</span>
          </button>
        )}
      </div>
    </div>
  );
}
