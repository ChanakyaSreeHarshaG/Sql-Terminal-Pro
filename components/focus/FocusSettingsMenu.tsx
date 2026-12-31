'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Info,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Moon,
  MoreHorizontal,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import { PATTERN_QUESTIONS, SQL_PRACTICE_QUESTIONS } from '@/data/sqlPracticeData';

interface FocusSettingsMenuProps {
  theme: 'dark' | 'light';
  fontSize: number;
  isFocusMode: boolean;
  solvedIds: Set<string>;
  onToggleTheme: () => void;
  onFontSizeChange: (size: number) => void;
  onToggleFocus: () => void;
  onResetLayout: () => void;
  onOpenLearn?: () => void;
  onOpenPractice?: () => void;
  onOpenInterview?: () => void;
  onOpenProgress?: () => void;
  onReportProblem?: () => void;
}

type ModalKind = null | 'shortcuts' | 'progress' | 'about';

export default function FocusSettingsMenu({
  theme,
  fontSize,
  isFocusMode,
  solvedIds,
  onToggleTheme,
  onFontSizeChange,
  onToggleFocus,
  onResetLayout,
  onOpenLearn,
  onOpenPractice,
  onOpenInterview,
  onOpenProgress,
  onReportProblem,
}: FocusSettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open && !modal) return undefined;
    const onClick = (e: MouseEvent) => {
      if (open && !wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (modal) {
          e.stopPropagation();
          setModal(null);
        } else if (open) {
          e.stopPropagation();
          setOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, modal]);

  const stdSolved = SQL_PRACTICE_QUESTIONS.filter((q) => solvedIds.has(q.id)).length;
  const patSolved = PATTERN_QUESTIONS.filter((q) => solvedIds.has(q.id)).length;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Settings menu"
        aria-expanded={open}
        className="grid h-8 w-8 place-items-center rounded-[5px] transition-colors cursor-pointer"
        style={{
          color: open ? 'var(--text-primary)' : 'var(--text-secondary)',
          backgroundColor: open ? 'var(--bg-elevated)' : 'transparent',
        }}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[40px] z-50 w-[236px] rounded-[6px] border py-1.5 text-[13px]"
          style={{
            backgroundColor: 'var(--bg-header)',
            borderColor: 'var(--border)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.34)',
          }}
        >
          {/* Theme */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleTheme();
              setOpen(false);
            }}
            className="flex w-full items-center justify-between px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              ) : (
                <Moon className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              )}
              <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
            </span>
            <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {theme === 'dark' ? 'Porcelain' : 'Graphite'}
            </span>
          </button>

          {/* Font Size */}
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-[13px]" style={{ color: 'var(--text-primary)' }}>
              Editor font
            </span>
            <div className="flex items-center gap-1">
              {[14, 16, 18].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onFontSizeChange(sz)}
                  className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] cursor-pointer"
                  style={{
                    backgroundColor: fontSize === sz ? 'var(--bg-elevated)' : 'transparent',
                    borderColor: fontSize === sz ? 'var(--border)' : 'transparent',
                    color: fontSize === sz ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <hr className="my-1 border-0 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleFocus();
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Maximize2 className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>{isFocusMode ? 'Exit focus mode' : 'Focus mode'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onResetLayout();
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>Reset panel layout</span>
          </button>

          <hr className="my-1 border-0 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setModal('shortcuts');
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Keyboard className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>Keyboard shortcuts</span>
          </button>

          {onOpenLearn && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenLearn();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <LayoutGrid className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>Learn from zero</span>
            </button>
          )}

          {onOpenPractice && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenPractice();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <LayoutGrid className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              <span>Practice workspace</span>
            </button>
          )}

          {onOpenInterview && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenInterview();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Keyboard className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              <span>Mock interviews</span>
            </button>
          )}

          {onOpenProgress && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenProgress();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <LayoutGrid className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>Progress &amp; revision</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setModal('progress');
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <LayoutGrid className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>Progress overview</span>
          </button>

          {onReportProblem && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onReportProblem();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Flag className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              <span>Report a problem</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setModal('about');
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <Info className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>About</span>
          </button>
        </div>
      )}

      {/* Lightweight Utility Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === 'shortcuts'
                ? 'Keyboard shortcuts'
                : modal === 'progress'
                  ? 'Progress overview'
                  : 'About SQL Terminal Pro'
            }
            className="w-full max-w-[400px] rounded-[6px] border p-5"
            style={{
              backgroundColor: 'var(--bg-header)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-[15px] font-semibold">
                {modal === 'shortcuts'
                  ? 'Keyboard shortcuts'
                  : modal === 'progress'
                    ? 'Progress overview'
                    : 'SQL Terminal Pro'}
              </h3>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setModal(null)}
                className="grid h-7 w-7 place-items-center rounded-[4px] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modal === 'shortcuts' && (
              <div className="mt-4 space-y-2.5 text-[13px]">
                {[
                  ['Run query', 'Ctrl / Cmd + Enter'],
                  ['Check answer', 'Ctrl / Cmd + Shift + Enter'],
                  ['Open questions', 'Ctrl / Cmd + K'],
                  ['Autocomplete', 'Ctrl + Space'],
                  ['Close / Exit focus', 'Escape'],
                ].map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-4">
                    <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                    <kbd
                      className="rounded-[4px] border px-2 py-0.5 font-mono text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}

            {modal === 'progress' && (
              <div className="mt-4 space-y-4 text-[13px]">
                {[
                  ['Interview patterns', patSolved, PATTERN_QUESTIONS.length],
                  ['Standard practice', stdSolved, SQL_PRACTICE_QUESTIONS.length],
                  ['Total solved', stdSolved + patSolved, SQL_PRACTICE_QUESTIONS.length + PATTERN_QUESTIONS.length],
                ].map(([label, count, total]) => {
                  const pct = Math.round(((count as number) / (total as number)) * 100);
                  return (
                    <div key={label as string}>
                      <div className="flex justify-between font-mono text-[12px]">
                        <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                        <span>
                          {count} / {total}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                        <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {modal === 'about' && (
              <div className="mt-4 space-y-2 text-[13px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
                <p>
                  SQL Terminal Pro executes all queries locally in your browser using SQLite WebAssembly.
                  Your code drafts, bookmarks, and solved progress remain stored strictly in local storage.
                </p>
                <p className="font-mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Focus Edition · 272 questions · 20 interview patterns
                </p>
                <a
                  href="https://chanakyasreeharsha.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block pt-1 text-[13px] font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  Built by Chanakya Sree Harsha ↗
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
