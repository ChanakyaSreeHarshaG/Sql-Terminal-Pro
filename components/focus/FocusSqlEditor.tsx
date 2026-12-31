'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Play,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Trash2,
  WrapText,
} from 'lucide-react';
import type { DatabaseDefinition } from '@/data/sqlPracticeData';
import { buildAutocompleteItems, findMatchingParen, formatSql } from '@/lib/sqlUtils';
import { HighlightedSqlTokens } from './SqlCodeView';

interface FocusSqlEditorProps {
  sql: string;
  activeDb: DatabaseDefinition;
  fontSize: number;
  wordWrap: boolean;
  isRunning: boolean;
  isFocusMode: boolean;
  engineReady: boolean;
  /** Optional subtle highlight on a confirmed/likely diagnostic line (cleared on edit) */
  diagnosticLine?: number | null;
  focusLineRequest?: { line: number; nonce: number } | null;
  /** Hides Check/Visualize/Focus buttons and disables grading shortcut during mock interviews */
  assessmentMode?: boolean;
  /** Optional cancellation trigger displayed while a worker-backed SQL query is running */
  onCancel?: () => void;
  onChange: (sql: string) => void;
  onToggleWordWrap: () => void;
  onRun: () => void;
  onCheck: () => void;
  onVisualize?: () => void;
  visualizeBtnRef?: React.RefObject<HTMLButtonElement | null>;
  onReset: () => void;
  onToggleFocus: () => void;
  onCursorChange: (pos: { line: number; col: number }) => void;
}

export default function FocusSqlEditor({
  sql,
  activeDb,
  fontSize,
  wordWrap,
  isRunning,
  isFocusMode,
  engineReady,
  diagnosticLine,
  focusLineRequest,
  assessmentMode = false,
  onCancel,
  onChange,
  onToggleWordWrap,
  onRun,
  onCheck,
  onVisualize,
  visualizeBtnRef,
  onReset,
  onToggleFocus,
  onCursorChange,
}: FocusSqlEditorProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const savedSelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const [menuOpen, setMenuOpen] = useState(false);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [activeLine, setActiveLine] = useState(1);
  const [editorScrollTop, setEditorScrollTop] = useState(0);
  const [lineHeights, setLineHeights] = useState<number[]>([]);

  // Schema-aware autocomplete state
  const [acOpen, setAcOpen] = useState(false);
  const [acPrefix, setAcPrefix] = useState('');
  const [acIndex, setAcIndex] = useState(0);

  const acCandidates = useMemo(() => buildAutocompleteItems(activeDb), [activeDb]);
  const filteredAc = useMemo(() => {
    if (!acOpen || !acPrefix) return [];
    const low = acPrefix.toLowerCase();
    return acCandidates
      .filter((item) => item.label.toLowerCase().startsWith(low) && item.label.toLowerCase() !== low)
      .slice(0, 7);
  }, [acCandidates, acOpen, acPrefix]);

  const lines = useMemo(() => sql.split('\n'), [sql]);
  const lineHeightPx = Math.round(fontSize * 1.62);

  // Measure per-line visual heights when wordWrap is enabled so line numbers & active line stay 100% synced
  const measureLineHeights = useCallback(() => {
    if (!wordWrap || !mirrorRef.current || !taRef.current) {
      if (preRef.current) preRef.current.style.width = '';
      setLineHeights([]);
      return;
    }
    const innerW = `${taRef.current.clientWidth}px`;
    mirrorRef.current.style.width = innerW;
    if (preRef.current) preRef.current.style.width = innerW;
    const children = mirrorRef.current.children;
    const heights: number[] = [];
    for (let i = 0; i < children.length; i += 1) {
      const h = (children[i] as HTMLElement).getBoundingClientRect().height;
      heights.push(Math.max(lineHeightPx, Math.round(h)));
    }
    setLineHeights(heights);
  }, [wordWrap, lineHeightPx]);

  useEffect(() => {
    measureLineHeights();
    if (!wordWrap || !taRef.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measureLineHeights());
    ro.observe(taRef.current);
    return () => ro.disconnect();
  }, [wordWrap, lines, fontSize, measureLineHeights]);

  // Preserve cursor position across layout toggles (focus mode, word wrap, tab switches)
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    if (document.activeElement === ta) {
      const { start, end } = savedSelectionRef.current;
      const max = ta.value.length;
      ta.setSelectionRange(Math.min(start, max), Math.min(end, max));
    }
  }, [isFocusMode, wordWrap]);

  // Jump cursor smoothly to a requested diagnostic line (from "Focus line X" button)
  useEffect(() => {
    if (!focusLineRequest || !taRef.current) return;
    const ta = taRef.current;
    const targetLine = Math.max(1, Math.min(focusLineRequest.line, lines.length));
    let offset = 0;
    for (let i = 0; i < targetLine - 1; i += 1) {
      offset += (lines[i]?.length ?? 0) + 1;
    }
    ta.focus();
    ta.setSelectionRange(offset, offset);
    const approxTop = Math.max(0, (targetLine - 2) * lineHeightPx);
    ta.scrollTop = approxTop;
    queueMicrotask(() => {
      setEditorScrollTop(approxTop);
      setActiveLine(targetLine);
    });
  }, [focusLineRequest, lines, lineHeightPx]);

  // Close overflow menu on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const syncCursor = useCallback(
    (el: HTMLTextAreaElement) => {
      const pos = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? pos;
      savedSelectionRef.current = { start: pos, end };
      setCursorOffset(pos);
      const before = el.value.slice(0, pos);
      const parts = before.split('\n');
      const line = parts.length;
      const col = (parts[parts.length - 1]?.length ?? 0) + 1;
      setActiveLine(line);
      onCursorChange({ line, col });
    },
    [onCursorChange]
  );

  // Sync scroll between textarea, highlighted pre, and line-number gutter
  const handleScroll = () => {
    const ta = taRef.current;
    if (!ta) return;
    setEditorScrollTop(ta.scrollTop);
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const getWordBeforeCursor = (val: string, pos: number) => {
    let start = pos;
    while (start > 0 && /[a-zA-Z0-9_]/.test(val[start - 1])) start -= 1;
    return { start, word: val.slice(start, pos) };
  };

  const applyAutocomplete = (label: string) => {
    const ta = taRef.current;
    if (!ta) return;
    const pos = ta.selectionStart ?? 0;
    const { start } = getWordBeforeCursor(sql, pos);
    const next = sql.slice(0, start) + label + sql.slice(pos);
    onChange(next);
    setAcOpen(false);
    setAcIndex(0);
    requestAnimationFrame(() => {
      const nextPos = start + label.length;
      ta.focus();
      ta.setSelectionRange(nextPos, nextPos);
      syncCursor(ta);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;

    // Autocomplete keyboard navigation
    if (acOpen && filteredAc.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((i) => (i + 1) % filteredAc.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((i) => (i - 1 + filteredAc.length) % filteredAc.length);
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        applyAutocomplete(filteredAc[acIndex]?.label ?? filteredAc[0].label);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setAcOpen(false);
        return;
      }
    }

    // Ctrl/Cmd + Shift + Enter -> Check answer (disabled during active mock interviews)
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      if (!assessmentMode) onCheck();
      return;
    }

    // Ctrl/Cmd + Enter -> Run query
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun();
      return;
    }

    // Ctrl + Space -> open autocomplete
    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      const { word } = getWordBeforeCursor(ta.value, ta.selectionStart ?? 0);
      setAcPrefix(word || 'S');
      setAcOpen(true);
      setAcIndex(0);
      return;
    }

    // Tab -> insert 2 spaces
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? start;
      const next = sql.slice(0, start) + '  ' + sql.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.setSelectionRange(start + 2, start + 2);
        syncCursor(ta);
      });
      return;
    }

    // Enter -> auto-indent matching previous line (+2 spaces after opening paren)
    if (e.key === 'Enter') {
      e.preventDefault();
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? start;
      const lineStart = sql.lastIndexOf('\n', start - 1) + 1;
      const currentLine = sql.slice(lineStart, start);
      const baseIndent = currentLine.match(/^\s*/)?.[0] ?? '';
      const extra = currentLine.trimEnd().endsWith('(') ? '  ' : '';
      const insertion = '\n' + baseIndent + extra;
      const next = sql.slice(0, start) + insertion + sql.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        const nextPos = start + insertion.length;
        ta.setSelectionRange(nextPos, nextPos);
        syncCursor(ta);
      });
      return;
    }

    // Simple auto-pair for '('
    if (e.key === '(' && ta.selectionStart === ta.selectionEnd) {
      e.preventDefault();
      const pos = ta.selectionStart ?? 0;
      const next = sql.slice(0, pos) + '()' + sql.slice(pos);
      onChange(next);
      requestAnimationFrame(() => {
        ta.setSelectionRange(pos + 1, pos + 1);
        syncCursor(ta);
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    onChange(val);
    syncCursor(e.target);

    const { word } = getWordBeforeCursor(val, e.target.selectionStart ?? 0);
    if (word.length >= 2) {
      setAcPrefix(word);
      setAcOpen(true);
      setAcIndex(0);
    } else {
      setAcOpen(false);
    }
  };

  const handleFormat = () => {
    const formatted = formatSql(sql);
    if (formatted) onChange(formatted);
    setMenuOpen(false);
    taRef.current?.focus();
  };

  const matchedPair = useMemo(() => findMatchingParen(sql, cursorOffset), [sql, cursorOffset]);

  // Calculate active line top & height accounting for optional word wrapping
  const activeLineTop = useMemo(() => {
    if (!wordWrap || lineHeights.length === 0) return 16 + (activeLine - 1) * lineHeightPx;
    let y = 16;
    for (let i = 0; i < activeLine - 1; i += 1) {
      y += lineHeights[i] ?? lineHeightPx;
    }
    return y;
  }, [wordWrap, lineHeights, activeLine, lineHeightPx]);

  const activeLineHeight =
    wordWrap && lineHeights[activeLine - 1] ? lineHeights[activeLine - 1] : lineHeightPx;

  // Compute subtle vertical indentation guide positions per line (every 2 leading spaces)
  const indentGuides = useMemo(() => {
    if (wordWrap) return [];
    const maxLevels = lines.reduce((acc, ln) => {
      const lead = ln.match(/^\s*/)?.[0].length ?? 0;
      return Math.max(acc, Math.floor(lead / 2));
    }, 0);
    const levels = Math.min(maxLevels, 8);
    return Array.from({ length: levels }, (_, i) => i + 1);
  }, [lines, wordWrap]);

  const wrapClass = wordWrap ? 'whitespace-pre-wrap break-words [overflow-wrap:anywhere]' : 'whitespace-pre';

  return (
    <section
      aria-label="SQL Editor"
      className="flex h-full min-h-0 flex-col"
      style={{ backgroundColor: 'var(--bg-editor)' }}
    >
      {/* Compact IDE Editor Toolbar */}
      <div
        className="flex h-[44px] md:h-[42px] shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="truncate font-mono text-[13px] font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            query.sql
          </span>
          {matchedPair && (
            <span
              className="hidden font-mono text-[11px] sm:inline"
              style={{ color: 'var(--accent)' }}
              title="Matching parenthesis highlighted"
            >
              ( )
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <span
            className="hidden font-mono text-[11px] xl:inline mr-1"
            style={{ color: 'var(--text-muted)' }}
          >
            Ctrl + Enter
          </span>

          {/* Format SQL quick trigger (desktop/tablet toolbar) */}
          <button
            type="button"
            onClick={handleFormat}
            disabled={!sql.trim()}
            aria-label="Format SQL"
            title="Format SQL"
            className="ide-icon-btn hidden sm:grid h-[30px] w-[30px] place-items-center rounded-[5px] disabled:opacity-35 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {!assessmentMode && onVisualize && (
            <button
              ref={visualizeBtnRef}
              type="button"
              onClick={onVisualize}
              disabled={!engineReady}
              aria-label="Visualize"
              title="Visualize logical SQL execution"
              className="ide-icon-btn hidden md:inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2 text-[12px] font-medium disabled:opacity-45 cursor-pointer"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Visualize</span>
            </button>
          )}

          {!assessmentMode && (
            <button
              type="button"
              onClick={onCheck}
              disabled={isRunning || !engineReady}
              aria-label="Check"
              title="Check answer (Ctrl+Shift+Enter)"
              className="inline-flex h-[34px] md:h-[30px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[13px] font-medium transition-colors duration-100 disabled:opacity-45 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Check</span>
            </button>
          )}

          {isRunning && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel query"
              className="inline-flex h-[34px] md:h-[30px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[13px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--error-soft)',
                borderColor: 'var(--error-border)',
                color: 'var(--error)',
              }}
            >
              <span>Cancel</span>
            </button>
          )}

          {/* The ONLY permanently prominent colored action */}
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning || !engineReady}
            title="Run query (Ctrl+Enter)"
            className="inline-flex h-[34px] md:h-[30px] items-center gap-1.5 rounded-[5px] px-3 text-[13px] font-semibold transition-colors duration-100 disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--on-accent)',
            }}
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            <span>{isRunning ? 'Running' : 'Run'}</span>
          </button>

          {!assessmentMode && (
            <button
              type="button"
              onClick={onToggleFocus}
              aria-label={isFocusMode ? 'Exit focus mode' : 'Enter focus mode'}
              aria-pressed={isFocusMode}
              title={isFocusMode ? 'Exit focus mode (Esc)' : 'Focus mode'}
              className="ide-icon-btn hidden md:grid h-[30px] w-[30px] place-items-center rounded-[5px] cursor-pointer"
              style={{
                color: isFocusMode ? 'var(--accent)' : 'var(--text-secondary)',
                backgroundColor: isFocusMode ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              {isFocusMode ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}

          {/* Secondary actions overflow menu */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="More editor actions"
              aria-expanded={menuOpen}
              className="ide-icon-btn grid h-[34px] w-[34px] md:h-[30px] md:w-[30px] place-items-center rounded-[5px] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[38px] md:top-[34px] z-40 w-[196px] rounded-[6px] border py-1 text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-header)',
                  borderColor: 'var(--border)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleFormat}
                  className="ide-icon-btn flex w-full items-center gap-2 px-3 py-1.5 text-left cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                  <span>Format SQL</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={wordWrap}
                  onClick={() => {
                    onToggleWordWrap();
                    setMenuOpen(false);
                  }}
                  className="ide-icon-btn flex w-full items-center justify-between px-3 py-1.5 text-left cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="flex items-center gap-2">
                    <WrapText className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                    <span>Word wrap</span>
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: wordWrap ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {wordWrap ? 'On' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onReset();
                    setMenuOpen(false);
                  }}
                  className="ide-icon-btn flex w-full items-center gap-2 px-3 py-1.5 text-left cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                  <span>Reset draft</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onChange('');
                    setMenuOpen(false);
                    taRef.current?.focus();
                  }}
                  className="ide-icon-btn flex w-full items-center gap-2 px-3 py-1.5 text-left cursor-pointer"
                  style={{ color: 'var(--error)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear editor</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Editor Canvas (Line Numbers + Synchronized Highlight Overlay + Textarea) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden font-mono">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-[44px] shrink-0 select-none overflow-hidden border-r py-4 pr-2.5 text-right"
          style={{
            backgroundColor: 'var(--bg-gutter)',
            borderColor: 'var(--border-subtle)',
            fontSize: `${Math.max(12, fontSize - 2)}px`,
            lineHeight: `${lineHeightPx}px`,
            color: 'var(--text-muted)',
          }}
        >
          {lines.map((_, i) => {
            const num = i + 1;
            const isCurr = num === activeLine;
            const h = wordWrap && lineHeights[i] ? lineHeights[i] : lineHeightPx;
            return (
              <div
                key={num}
                style={{
                  height: `${h}px`,
                  color: isCurr ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {num}
              </div>
            );
          })}
        </div>

        {/* Highlighted Overlay + Native Input */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {/* Active Line Subtle Highlight */}
          <div
            aria-hidden="true"
            style={{
              top: `${activeLineTop - editorScrollTop}px`,
              height: `${activeLineHeight}px`,
              backgroundColor: 'var(--active-line)',
            }}
            className="pointer-events-none absolute inset-x-0"
          />

          {/* Subtle diagnostic line wash (never aggressive red underlines!) */}
          {diagnosticLine && diagnosticLine >= 1 && diagnosticLine <= lines.length && (
            <div
              aria-hidden="true"
              style={{
                top: `${
                  (wordWrap && lineHeights.length > 0
                    ? 16 + lineHeights.slice(0, diagnosticLine - 1).reduce((a, b) => a + b, 0)
                    : 16 + (diagnosticLine - 1) * lineHeightPx) - editorScrollTop
                }px`,
                height: `${
                  wordWrap && lineHeights[diagnosticLine - 1]
                    ? lineHeights[diagnosticLine - 1]
                    : lineHeightPx
                }px`,
                backgroundColor: 'var(--warn-soft)',
                borderLeft: '2px solid var(--warn)',
              }}
              className="pointer-events-none absolute inset-x-0"
            />
          )}

          {/* Subtle vertical indentation guides (2-space increments, zero gradients!) */}
          {!wordWrap && indentGuides.length > 0 && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {indentGuides.map((lvl) => (
                <div
                  key={lvl}
                  style={{
                    left: `calc(0.5rem + ${lvl * 2}ch)`,
                    borderLeft: '1px solid var(--indent-guide)',
                  }}
                  className="absolute inset-y-0"
                />
              ))}
            </div>
          )}

          {/* Hidden per-line height mirror (only active when wordWrap is enabled) */}
          {wordWrap && (
            <div
              ref={mirrorRef}
              aria-hidden="true"
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: `${lineHeightPx}px`,
                tabSize: 2,
              }}
              className="pointer-events-none invisible absolute inset-x-0 top-0 m-0 py-4 pr-5 pl-2 font-mono whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
            >
              {lines.map((ln, idx) => (
                <div key={idx}>{ln || '\u200b'}</div>
              ))}
            </div>
          )}

          {/* Syntax-highlighted read-only mirror layer */}
          <pre
            ref={preRef}
            aria-hidden="true"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              tabSize: 2,
            }}
            className={`pointer-events-none absolute inset-0 m-0 overflow-hidden py-4 pr-5 pl-2 font-mono ${wrapClass}`}
          >
            <HighlightedSqlTokens code={sql || ''} matchedParens={matchedPair} />
            <br />
          </pre>

          {/* Transparent native textarea (preserves IME, undo/redo, mobile keyboard, a11y) */}
          <textarea
            ref={taRef}
            aria-label="SQL query editor"
            value={sql}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
            onClick={(e) => syncCursor(e.currentTarget)}
            onKeyUp={(e) => syncCursor(e.currentTarget)}
            onBlur={() => setTimeout(() => setAcOpen(false), 120)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder="-- Write SQL (Ctrl+Enter to run)"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              tabSize: 2,
              color: 'transparent',
              caretColor: 'var(--text-primary)',
            }}
            className={`absolute inset-0 m-0 h-full w-full resize-none overflow-auto bg-transparent py-4 pr-5 pl-2 font-mono ${wrapClass} focus:outline-none selection:bg-[rgba(137,223,198,0.28)] placeholder:text-[#7c8594]/70 placeholder:whitespace-normal`}
          />

          {/* Subtle schema-aware autocomplete popover */}
          {acOpen && filteredAc.length > 0 && (
            <div
              role="listbox"
              aria-label="SQL autocomplete suggestions"
              className="absolute bottom-3 left-3 z-30 w-[230px] max-w-[calc(100%-24px)] overflow-hidden rounded-[6px] border py-1 font-mono text-[12px]"
              style={{
                backgroundColor: 'var(--bg-header)',
                borderColor: 'var(--border)',
                boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
              }}
            >
              {filteredAc.map((item, idx) => {
                const active = idx === acIndex;
                return (
                  <button
                    key={`${item.kind}-${item.label}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyAutocomplete(item.label);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <span className="truncate">{item.label}</span>
                    <span
                      className="text-[10px] uppercase shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {item.kind}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
