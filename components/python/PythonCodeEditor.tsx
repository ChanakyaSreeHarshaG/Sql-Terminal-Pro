'use client';

import React, { useMemo, useRef, useState } from 'react';

const PY_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await',
  'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
  'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
  'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try',
  'while', 'with', 'yield',
]);

const PY_BUILTINS = new Set([
  'abs', 'all', 'any', 'bool', 'chr', 'dict', 'enumerate', 'filter',
  'float', 'frozenset', 'getattr', 'hasattr', 'hex', 'id', 'int',
  'isinstance', 'issubclass', 'iter', 'len', 'list', 'map', 'max',
  'min', 'next', 'object', 'ord', 'pow', 'print', 'range', 'repr',
  'reversed', 'round', 'set', 'slice', 'sorted', 'str', 'sum', 'super',
  'tuple', 'type', 'zip', 'open', 'Exception', 'ValueError', 'KeyError',
  'IndexError', 'TypeError', 'ZeroDivisionError',
]);

type TokType = 'kw' | 'builtin' | 'fn' | 'str' | 'num' | 'comment' | 'op' | 'plain';

interface Token {
  type: TokType;
  text: string;
}

const TOKEN_RE =
  /(#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|[frbFRB]?"(?:\\.|[^"\\\n])*"|[frbFRB]?'(?:\\.|[^'\\\n])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[+\-*/%=<>!&|^~]+|[()[\]{}:.,;]|[^\S\n]+|\n|.)/g;

function tokenizePython(src: string): Token[] {
  const out: Token[] = [];
  let prevSignificant = '';
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(src)) !== null) {
    const text = match[0];
    if (text.startsWith('#')) {
      out.push({ type: 'comment', text });
    } else if (
      text.startsWith('"') ||
      text.startsWith("'") ||
      /^[frbFRB]["']/.test(text)
    ) {
      out.push({ type: 'str', text });
    } else if (/^\d/.test(text)) {
      out.push({ type: 'num', text });
    } else if (/^[A-Za-z_]/.test(text)) {
      if (prevSignificant === 'def' || prevSignificant === 'class') {
        out.push({ type: 'fn', text });
      } else if (PY_KEYWORDS.has(text)) {
        out.push({ type: 'kw', text });
      } else if (PY_BUILTINS.has(text)) {
        out.push({ type: 'builtin', text });
      } else {
        out.push({ type: 'plain', text });
      }
      prevSignificant = text;
    } else if (/^[+\-*/%=<>!&|^~]+$/.test(text)) {
      out.push({ type: 'op', text });
      prevSignificant = text;
    } else {
      out.push({ type: 'plain', text });
      if (text.trim()) prevSignificant = text;
    }
  }
  return out;
}

const TOK_COLOR: Record<TokType, string> = {
  kw: 'var(--sql-keyword)',
  builtin: 'var(--sql-function)',
  fn: 'var(--accent)',
  str: 'var(--sql-string)',
  num: 'var(--sql-number)',
  comment: 'var(--sql-comment)',
  op: 'var(--text-secondary)',
  plain: 'var(--text-primary)',
};

const OPEN_TO_CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const CLOSE_TO_OPEN: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

function findMatchingBracket(src: string, pos: number): [number, number] | null {
  const candidates = [pos - 1, pos];
  for (const idx of candidates) {
    if (idx < 0 || idx >= src.length) continue;
    const ch = src[idx];
    if (OPEN_TO_CLOSE[ch]) {
      const target = OPEN_TO_CLOSE[ch];
      let depth = 1;
      for (let i = idx + 1; i < src.length; i++) {
        if (src[i] === ch) depth++;
        else if (src[i] === target) {
          depth--;
          if (depth === 0) return [idx, i];
        }
      }
    } else if (CLOSE_TO_OPEN[ch]) {
      const target = CLOSE_TO_OPEN[ch];
      let depth = 1;
      for (let i = idx - 1; i >= 0; i--) {
        if (src[i] === ch) depth++;
        else if (src[i] === target) {
          depth--;
          if (depth === 0) return [i, idx];
        }
      }
    }
  }
  return null;
}

interface PythonCodeEditorProps {
  value: string;
  fontSize: number;
  wordWrap: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
  onChange?: (next: string) => void;
  onRun?: () => void;
  onCheck?: () => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
}

export default function PythonCodeEditor({
  value,
  fontSize,
  wordWrap,
  readOnly = false,
  ariaLabel = 'Python code editor',
  onChange,
  onRun,
  onCheck,
  onCursorChange,
}: PythonCodeEditorProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [activeLine, setActiveLine] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const [bracketPair, setBracketPair] = useState<[number, number] | null>(null);

  const lineHeightPx = Math.round(fontSize * 1.62);
  const lines = useMemo(() => value.split('\n'), [value]);
  const tokens = useMemo(() => tokenizePython(value), [value]);

  const syncScroll = (el: HTMLTextAreaElement) => {
    setScrollTop(el.scrollTop);
    if (preRef.current) {
      preRef.current.scrollTop = el.scrollTop;
      preRef.current.scrollLeft = el.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = el.scrollTop;
    }
  };

  const syncCursor = (el: HTMLTextAreaElement) => {
    const start = el.selectionStart ?? 0;
    const before = el.value.slice(0, start).split('\n');
    const line = before.length;
    const col = (before[before.length - 1]?.length ?? 0) + 1;
    setActiveLine(line);
    setBracketPair(findMatchingBracket(el.value, start));
    onCursorChange?.({ line, col });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      onCheck?.();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
      return;
    }
    if (readOnly || !onChange) return;

    const ta = e.currentTarget;
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      if (e.shiftKey) {
        const lineStart = value.lastIndexOf('\n', s - 1) + 1;
        const remove = value.slice(lineStart, lineStart + 4).match(/^ {1,4}/)?.[0].length ?? 0;
        if (remove > 0) {
          const next = value.slice(0, lineStart) + value.slice(lineStart + remove);
          onChange(next);
          requestAnimationFrame(() => ta.setSelectionRange(Math.max(lineStart, s - remove), Math.max(lineStart, en - remove)));
        }
      } else {
        const next = value.slice(0, s) + '    ' + value.slice(en);
        onChange(next);
        requestAnimationFrame(() => ta.setSelectionRange(s + 4, s + 4));
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const curLine = value.slice(lineStart, s);
      const base = curLine.match(/^\s*/)?.[0] ?? '';
      const extra = curLine.trimEnd().endsWith(':') ? '    ' : '';
      const ins = '\n' + base + extra;
      onChange(value.slice(0, s) + ins + value.slice(en));
      requestAnimationFrame(() => {
        ta.setSelectionRange(s + ins.length, s + ins.length);
        syncCursor(ta);
      });
    }
  };

  // Precompute indentation guide columns per line (4-space multiples)
  const indentGuideWidthCh = 4;

  // Render highlighted spans while highlighting matched brackets accurately
  const highlightedNodes = useMemo(() => {
    const matchSet = bracketPair ? new Set(bracketPair) : null;
    const nodes: React.ReactNode[] = [];
    let offset = 0;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const start = offset;
      offset += tok.text.length;
      if (matchSet && tok.text.length === 1 && matchSet.has(start)) {
        nodes.push(
          <span
            key={i}
            style={{
              color: 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
              outline: '1px solid var(--accent-border)',
              borderRadius: '2px',
            }}
          >
            {tok.text}
          </span>
        );
      } else if (tok.type === 'plain') {
        nodes.push(<React.Fragment key={i}>{tok.text}</React.Fragment>);
      } else {
        nodes.push(
          <span key={i} style={{ color: TOK_COLOR[tok.type] }}>
            {tok.text}
          </span>
        );
      }
    }
    return nodes;
  }, [tokens, bracketPair]);

  const wrapClass = wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre';

  return (
    <div
      className="relative flex min-h-0 flex-1 overflow-hidden font-mono"
      style={{ backgroundColor: 'var(--bg-editor)' }}
    >
      {/* Synchronized Line Numbers Gutter */}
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
          const isCur = i + 1 === activeLine;
          return (
            <div
              key={i}
              style={{
                height: `${lineHeightPx}px`,
                color: isCur ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: isCur ? 600 : 400,
              }}
            >
              {i + 1}
            </div>
          );
        })}
      </div>

      {/* Layered Highlighted Code + Transparent Native Textarea */}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        {/* Subtle vertical 4-space indentation guides */}
        {!wordWrap && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent calc(${indentGuideWidthCh}ch - 1px), var(--indent-guide) calc(${indentGuideWidthCh}ch - 1px), var(--indent-guide) ${indentGuideWidthCh}ch)`,
              backgroundPosition: '12px 0',
              backgroundSize: `${indentGuideWidthCh}ch 100%`,
              opacity: 0.35,
            }}
          />
        )}

        {/* Active line highlight strip */}
        {!wordWrap && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0"
            style={{
              top: `${16 + (activeLine - 1) * lineHeightPx - scrollTop}px`,
              height: `${lineHeightPx}px`,
              backgroundColor: 'var(--active-line)',
            }}
          />
        )}

        {/* Syntax Highlighting Layer */}
        <pre
          ref={preRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 m-0 overflow-hidden py-4 px-3 font-mono ${wrapClass}`}
          style={{
            fontSize: `${fontSize}px`,
            lineHeight: `${lineHeightPx}px`,
            tabSize: 4,
            color: 'var(--text-primary)',
          }}
        >
          {highlightedNodes}
          {'\n'}
        </pre>

        {/* Native Input Layer (preserves undo/redo, selection, and mobile keyboards!) */}
        <textarea
          ref={taRef}
          aria-label={ariaLabel}
          value={value}
          readOnly={readOnly}
          onChange={(e) => {
            onChange?.(e.target.value);
            syncCursor(e.currentTarget);
            syncScroll(e.currentTarget);
          }}
          onScroll={(e) => syncScroll(e.currentTarget)}
          onKeyDown={handleKeyDown}
          onClick={(e) => syncCursor(e.currentTarget)}
          onKeyUp={(e) => syncCursor(e.currentTarget)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          style={{
            fontSize: `${fontSize}px`,
            lineHeight: `${lineHeightPx}px`,
            tabSize: 4,
            color: 'transparent',
            caretColor: 'var(--text-primary)',
            WebkitTextFillColor: 'transparent',
          }}
          className={`relative z-10 h-full w-full resize-none bg-transparent py-4 px-3 font-mono focus:outline-none ${wrapClass} ${wordWrap ? 'overflow-y-auto overflow-x-hidden' : 'overflow-auto'}`}
        />
      </div>
    </div>
  );
}
