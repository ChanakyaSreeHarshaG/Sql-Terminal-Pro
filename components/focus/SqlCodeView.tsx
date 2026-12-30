'use client';

import React, { useMemo } from 'react';
import { tokenizeSql, type SqlTokenType } from '@/lib/sqlUtils';

const TOKEN_COLORS: Record<SqlTokenType, string> = {
  keyword: 'var(--sql-keyword)',
  function: 'var(--text-primary)',
  string: 'var(--sql-string)',
  number: 'var(--sql-number)',
  comment: 'var(--sql-comment)',
  operator: 'var(--text-secondary)',
  plain: 'var(--text-primary)',
};

export function HighlightedSqlTokens({ code }: { code: string }) {
  const tokens = useMemo(() => tokenizeSql(code), [code]);
  return (
    <>
      {tokens.map((tok, i) => (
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
      ))}
    </>
  );
}

export function SqlCodeView({ code }: { code: string }) {
  return (
    <pre
      className="overflow-x-auto rounded-[6px] border p-3.5 font-mono text-[13px] leading-[1.6] whitespace-pre"
      style={{
        backgroundColor: 'var(--bg-app)',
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
