'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Flag, X } from 'lucide-react';

export const FEEDBACK_CATEGORIES = [
  'Question is unclear',
  'Expected answer appears incorrect',
  'My valid solution was rejected',
  'Test case appears incorrect',
  'Explanation is confusing',
  'Difficulty is inaccurate',
  'Typographical error',
  'Other',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export interface ReportProblemDialogProps {
  open: boolean;
  onClose: () => void;
  tech: 'sql' | 'python' | 'pandas';
  mode: 'learn' | 'practice';
  questionId: string;
  questionTitle: string;
  curriculumVersion?: string;
  /** Optional current draft — NEVER included unless user explicitly checks the box */
  currentCode?: string;
  /** Optional visible output — NEVER included unless user explicitly checks the box */
  visibleOutput?: string;
}

export interface LocalFeedbackPayload {
  schemaVersion: 1;
  createdAt: string;
  tech: 'sql' | 'python' | 'pandas';
  mode: 'learn' | 'practice';
  questionId: string;
  questionTitle: string;
  curriculumVersion: string;
  category: FeedbackCategory;
  description: string;
  expectedBehavior?: string;
  includedCode?: string;
  includedVisibleOutput?: string;
  note: string;
}

export default function ReportProblemDialog({
  open,
  onClose,
  tech,
  mode,
  questionId,
  questionTitle,
  curriculumVersion = 'batch-8.1',
  currentCode,
  visibleOutput,
}: ReportProblemDialogProps) {
  const [category, setCategory] = useState<FeedbackCategory>('Question is unclear');
  const [description, setDescription] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [includeCode, setIncludeCode] = useState(false);
  const [includeOutput, setIncludeOutput] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLSelectElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    queueMicrotask(() => {
      setIncludeCode(false);
      setIncludeOutput(false);
      setCopied(false);
      setDownloaded(false);
      firstInputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      // Keep keyboard focus trapped inside modal
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href]'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const buildPayload = (): LocalFeedbackPayload => {
    const payload: LocalFeedbackPayload = {
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      tech,
      mode,
      questionId,
      questionTitle,
      curriculumVersion,
      category,
      description: description.trim(),
      note: 'Generated locally by SOZO Data Lab. No data was transmitted over the network.',
    };
    if (expectedBehavior.trim()) {
      payload.expectedBehavior = expectedBehavior.trim();
    }
    if (includeCode && currentCode && currentCode.trim()) {
      payload.includedCode = currentCode.slice(0, 8000);
    }
    if (includeOutput && visibleOutput && visibleOutput.trim()) {
      payload.includedVisibleOutput = visibleOutput.slice(0, 4000);
    }
    return payload;
  };

  const buildTextSummary = (p: LocalFeedbackPayload): string => {
    const lines = [
      'SOZO Data Lab — Question Feedback Report (Local Only)',
      `Tech / Mode: ${p.tech.toUpperCase()} / ${p.mode}`,
      `Question: ${p.questionId} — ${p.questionTitle}`,
      `Curriculum: ${p.curriculumVersion}`,
      `Category: ${p.category}`,
      `Created: ${p.createdAt}`,
      '',
      'Details:',
      p.description || '(No additional details provided)',
    ];
    if (p.expectedBehavior) {
      lines.push('', 'Expected behavior:', p.expectedBehavior);
    }
    if (p.includedCode) {
      lines.push('', 'Included code (opt-in):', p.includedCode);
    }
    if (p.includedVisibleOutput) {
      lines.push('', 'Included visible output (opt-in):', p.includedVisibleOutput);
    }
    return lines.join('\n');
  };

  const handleDownloadJson = () => {
    const payload = buildPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sozo-feedback-${tech}-${questionId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDownloaded(true);
  };

  const handleCopySummary = async () => {
    const summary = buildTextSummary(buildPayload());
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.62)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-problem-title"
        className="flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[8px] border"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.42)',
        }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 id="report-problem-title" className="truncate text-[15px] font-semibold">
              Report a problem
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close report problem dialog"
            onClick={onClose}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-[4px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[13px]">
          <div
            className="rounded-[6px] border px-3 py-2 text-[12px]"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {tech.toUpperCase()} · {mode} · {questionId} · {curriculumVersion}
            </div>
            <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
              {questionTitle}
            </div>
          </div>

          <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Privacy notice: reports are generated <strong>strictly locally</strong> in your browser.
            Nothing is uploaded or sent to any server, and hidden tests or personal data are never included.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="feedback-category" className="block text-[12px] font-medium">
              Category
            </label>
            <select
              ref={firstInputRef}
              id="feedback-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              className="w-full rounded-[5px] border px-2.5 py-2 text-[13px] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feedback-description" className="block text-[12px] font-medium">
              What looks wrong?
            </label>
            <textarea
              id="feedback-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what was unclear, unexpected, or incorrect…"
              className="w-full resize-y rounded-[5px] border px-2.5 py-2 text-[13px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feedback-expected" className="block text-[12px] font-medium">
              What did you expect instead? <span style={{ color: 'var(--text-muted)' }}>(optional)</span>
            </label>
            <textarea
              id="feedback-expected"
              rows={2}
              value={expectedBehavior}
              onChange={(e) => setExpectedBehavior(e.target.value)}
              placeholder="Optional note on the expected wording, rule, or output…"
              className="w-full resize-y rounded-[5px] border px-2.5 py-2 text-[13px]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <fieldset className="space-y-2 rounded-[6px] border p-3" style={{ borderColor: 'var(--border)' }}>
            <legend className="px-1 text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Optional attachments (unchecked by default)
            </legend>
            <label className="flex items-start gap-2.5 text-[12.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={includeCode}
                disabled={!currentCode?.trim()}
                onChange={(e) => setIncludeCode(e.target.checked)}
                className="mt-0.5 cursor-pointer"
              />
              <span style={{ color: currentCode?.trim() ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                Include my current editor code
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-[12.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={includeOutput}
                disabled={!visibleOutput?.trim()}
                onChange={(e) => setIncludeOutput(e.target.checked)}
                className="mt-0.5 cursor-pointer"
              />
              <span style={{ color: visibleOutput?.trim() ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                Include the currently visible output
              </span>
            </label>
          </fieldset>

          {(downloaded || copied) && (
            <div
              role="status"
              className="rounded-[5px] border px-3 py-2 text-[12px]"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }}
            >
              {downloaded
                ? 'Local JSON report downloaded. Review the file before sharing it manually.'
                : 'Summary copied to clipboard. Nothing was sent automatically.'}
            </div>
          )}
        </div>

        <div
          className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-[5px] border px-3 text-[12.5px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12.5px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-elevated)' }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied summary' : 'Copy summary'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3.5 text-[12.5px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
}
