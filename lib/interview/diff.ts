export interface SqlDiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
}

/**
 * Pure line-level LCS diff between two SQL attempts (safe text, never HTML).
 */
export function computeSqlDiff(prevSql: string, nextSql: string): SqlDiffLine[] {
  const a = prevSql.replace(/\r\n/g, '\n').split('\n');
  const b = nextSql.replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard huge inputs cleanly
  if (m > 200 || n > 200) {
    return [
      ...a.map((text) => ({ type: 'removed' as const, text })),
      ...b.map((text) => ({ type: 'added' as const, text })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: SqlDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      out.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) out.push({ type: 'removed', text: a[i++] });
  while (j < n) out.push({ type: 'added', text: b[j++] });
  return out;
}

/** Detect meaningful high-level SQL changes between two attempts (observed text only) */
export function summarizeSqlChanges(prevSql: string, nextSql: string): string[] {
  const changes: string[] = [];
  const p = prevSql.toUpperCase();
  const n = nextSql.toUpperCase();

  if (!/\bJOIN\b/.test(p) && /\bJOIN\b/.test(n)) changes.push('Added JOIN');
  if (/\bJOIN\b/.test(p) && !/\bJOIN\b/.test(n)) changes.push('Removed JOIN');
  if (!/\bPARTITION\s+BY\b/.test(p) && /\bPARTITION\s+BY\b/.test(n)) changes.push('Added PARTITION BY');
  if (!/\bGROUP\s+BY\b/.test(p) && /\bGROUP\s+BY\b/.test(n)) changes.push('Added GROUP BY');
  if (!/\bHAVING\b/.test(p) && /\bHAVING\b/.test(n)) changes.push('Added HAVING');
  if (!/\bORDER\s+BY\b/.test(p) && /\bORDER\s+BY\b/.test(n)) changes.push('Added ORDER BY');
  if (/\bORDER\s+BY\b/.test(p) && /\bORDER\s+BY\b/.test(n) && p.match(/ORDER\s+BY[^;]*/)?.[0] !== n.match(/ORDER\s+BY[^;]*/)?.[0]) {
    changes.push('Changed ordering');
  }
  if (/\bWHERE\b/.test(p) && /\bWHERE\b/.test(n) && p.match(/WHERE[^;]*/)?.[0] !== n.match(/WHERE[^;]*/)?.[0]) {
    changes.push('Updated filtering');
  }
  if (!/\bWHERE\b/.test(p) && /\bWHERE\b/.test(n)) changes.push('Added WHERE filter');
  if (!/\bWITH\b/.test(p) && /\bWITH\b/.test(n)) changes.push('Introduced CTE');
  if (changes.length === 0 && prevSql.trim() !== nextSql.trim()) changes.push('Updated SQL expression');
  return changes;
}
