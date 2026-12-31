'use client';

import React, { useMemo } from 'react';
import { tokenizeSql, type SqlTokenType } from '@/lib/sqlUtils';

const TOKEN_COLORS: Record<SqlTokenType, string> = {
  keyword: 'var(--sql-keyword)',
  function: 'var(--sql-function)',
  string: 'var(--sql-string)',
  number: 'var(--sql-number)',
  comment: 'var(--sql-comment)',
  operator: 'var(--text-secondary)',
  plain: 'var(--text-primary)',
};

export function HighlightedSqlTokens({
  code,
  matchedParens,
}: {
  code: string;
  matchedParens?: [number, number] | null;
}) {
  const tokens = useMemo(() => tokenizeSql(code), [code]);
  const parenSet = useMemo(() => {
    if (!matchedParens) return null;
    return new Set([matchedParens[0], matchedParens[1]]);
  }, [matchedParens]);

  return (
    <>
      {tokens.map((tok, i) => {
        // Highlight individual matched parentheses cleanly without altering layout width
        if (parenSet && tok.text.length === 1 && parenSet.has(tok.start)) {
          return (
            <span
              key={i}
              style={{
                color: 'var(--accent)',
                backgroundColor: 'var(--accent-soft)',
                boxShadow: 'inset 0 0 0 1px var(--accent-border)',
                borderRadius: '2px',
              }}
            >
              {tok.text}
            </span>
          );
        }

        return (
          <span
            key={i}
            style={{
              color: TOKEN_COLORS[tok.type],
              fontWeight: tok.type === 'keyword' ? 500 : undefined,
              fontStyle: tok.type === 'comment' ? 'italic' : undefined,
            }}
          >
            {tok.text}
          </span>
        );
      })}
    </>
  );
}

export function SqlCodeView({ code }: { code: string }) {
  return (
    <pre
      className="overflow-x-auto rounded-[6px] border p-3.5 font-mono text-[13px] leading-[1.6] whitespace-pre"
      style={{
        backgroundColor: 'var(--bg-editor)',
        borderColor: 'var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      <code>
        <HighlightedSqlTokens code={code} />
      </code>
    </pre>
  );
}
