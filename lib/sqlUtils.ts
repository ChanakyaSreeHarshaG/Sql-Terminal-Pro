import type { SqlQuestion, DatabaseDefinition } from '@/data/sqlPracticeData';

// Core SQLite / analytical SQL keywords for syntax highlighting and autocomplete
export const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'CROSS',
  'ON', 'AS', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'LIKE', 'GLOB', 'BETWEEN', 'EXISTS',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC',
  'LIMIT', 'OFFSET', 'DISTINCT', 'ALL', 'UNION', 'INTERSECT', 'EXCEPT', 'WITH', 'RECURSIVE',
  'OVER', 'PARTITION', 'ROWS', 'RANGE', 'UNBOUNDED', 'PRECEDING', 'FOLLOWING', 'CURRENT',
  'ROW', 'CREATE', 'TABLE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'DROP',
  'ALTER', 'PRAGMA', 'CAST', 'TRUE', 'FALSE', 'COLLATE', 'FILTER', 'WINDOW', 'USING',
]);

export const SQL_FUNCTIONS = new Set([
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'IFNULL', 'NULLIF', 'ROUND', 'ABS',
  'LENGTH', 'LOWER', 'UPPER', 'TRIM', 'SUBSTR', 'SUBSTRING', 'REPLACE', 'INSTR', 'PRINTF',
  'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE', 'LAG', 'LEAD', 'FIRST_VALUE', 'LAST_VALUE',
  'PERCENT_RANK', 'CUME_DIST', 'STRFTIME', 'JULIANDAY', 'DATE', 'DATETIME', 'TIME',
  'GROUP_CONCAT', 'TYPEOF', 'TOTAL', 'CONCAT',
]);

export type SqlTokenType = 'keyword' | 'function' | 'string' | 'number' | 'comment' | 'operator' | 'plain';

export interface SqlToken {
  type: SqlTokenType;
  text: string;
  start: number;
}

/**
 * Pure, safe SQL tokenizer (zero HTML string injection — rendered cleanly as React spans).
 */
export function tokenizeSql(code: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      let j = i + 2;
      while (j < n && code[j] !== '\n') j++;
      tokens.push({ type: 'comment', text: code.slice(i, j), start: i });
      i = j;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      let j = i + 2;
      while (j < n && !(code[j] === '*' && code[j + 1] === '/')) j++;
      j = Math.min(n, j + 2);
      tokens.push({ type: 'comment', text: code.slice(i, j), start: i });
      i = j;
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (code[j] === "'" && code[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (code[j] === "'") {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ type: 'string', text: code.slice(i, j), start: i });
      i = j;
      continue;
    }

    // Numeric literal
    if (/\d/.test(ch) && (i === 0 || !/[a-zA-Z0-9_]/.test(code[i - 1]))) {
      let j = i;
      while (j < n && /[\d.]/.test(code[j])) j++;
      tokens.push({ type: 'number', text: code.slice(i, j), start: i });
      i = j;
      continue;
    }

    // Identifier / keyword / function
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < n && /[a-zA-Z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const upper = word.toUpperCase();
      // Look ahead ignoring whitespace for '(' to highlight SQL functions cleanly
      let k = j;
      while (k < n && code[k] === ' ') k++;
      if (SQL_FUNCTIONS.has(upper) && code[k] === '(') {
        tokens.push({ type: 'function', text: word, start: i });
      } else if (SQL_KEYWORDS.has(upper)) {
        tokens.push({ type: 'keyword', text: word, start: i });
      } else {
        tokens.push({ type: 'plain', text: word, start: i });
      }
      i = j;
      continue;
    }

    // Operators / punctuation
    if (/[(),.;=<>!+\-*/%]/.test(ch)) {
      tokens.push({ type: 'operator', text: ch, start: i });
      i += 1;
      continue;
    }

    // Whitespace / other (preserve exact character positions)
    let j = i + 1;
    while (j < n && !/[a-zA-Z0-9_'/\-(),.;=<>!+*% ]/.test(code[j]) && code[j] !== '\n') j++;
    tokens.push({ type: 'plain', text: code.slice(i, j), start: i });
    i = j;
  }

  return tokens;
}

/**
 * Detects whether a SQL query has a top-level (depth-0) ORDER BY clause,
 * ignoring ORDER BY inside window OVER (...), CTEs, subqueries, comments,
 * and string literals. Prevents valid alternative SQL solutions from being
 * falsely rejected solely because the canonical query uses a window function.
 */
export function hasTopLevelOrderBy(sql: string): boolean {
  let depth = 0;
  let i = 0;
  let stripped = '';
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      stripped += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      stripped += ' ';
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      stripped += ' ';
      continue;
    }
    if (ch === '(') {
      depth++;
      stripped += ' ';
      i++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      stripped += ' ';
      i++;
      continue;
    }
    stripped += depth === 0 ? ch : ' ';
    i++;
  }
  return /\bORDER\s+BY\b/i.test(stripped);
}

interface OrderKeySpec {
  col: string;
  dir: 'ASC' | 'DESC';
}

/**
 * Extracts simple top-level ORDER BY column specs (e.g. "category_name ASC, price DESC")
 * so partial-order grading can accept any valid permutation among tied rows.
 */
function parseTopLevelOrderBy(sql: string): OrderKeySpec[] {
  let depth = 0;
  let i = 0;
  let stripped = '';
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      stripped += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      stripped += ' ';
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      stripped += ' ';
      continue;
    }
    if (ch === '(') { depth++; stripped += ' '; i++; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); stripped += ' '; i++; continue; }
    stripped += depth === 0 ? ch : ' ';
    i++;
  }
  const m = stripped.match(/\bORDER\s+BY\s+([\s\S]+?)(?:\s+LIMIT\b|\s+OFFSET\b|;|\s*$)/i);
  if (!m) return [];
  const specs: OrderKeySpec[] = [];
  for (const raw of m[1].split(',')) {
    const item = raw.trim();
    if (!item) continue;
    // Match optional alias.col + optional ASC/DESC
    const cm = item.match(/^(?:[a-zA-Z_][\w]*\.)?([a-zA-Z_][\w]*)(?:\s+(ASC|DESC))?(?:\s+NULLS\s+(?:FIRST|LAST))?$/i);
    if (!cm) return []; // Bail out to strict exact order if expression sort is used
    specs.push({ col: cm[1].toLowerCase(), dir: cm[2]?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC' });
  }
  return specs;
}

function compareSqlOrderValues(a: string | number | null, b: string | number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return -1; // SQLite sorts NULLs smallest under ASC
  if (b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) <= 1e-9) return 0;
    return a < b ? -1 : 1;
  }
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && String(a).trim() !== '' && String(b).trim() !== '') {
    if (Math.abs(na - nb) <= 1e-9) return 0;
    return na < nb ? -1 : 1;
  }
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/**
 * Returns true iff userRows are non-decreasing (ASC) / non-increasing (DESC) under spec.
 * Any permutation within tied sort keys satisfies this invariant.
 */
function satisfiesOrderSpec(
  userCols: string[],
  userRows: (string | number | null)[][],
  spec: OrderKeySpec[]
): boolean {
  const lowerCols = userCols.map((c) => c.trim().toLowerCase());
  const resolved = spec.map((s) => ({ idx: lowerCols.indexOf(s.col), dir: s.dir }));
  if (resolved.some((r) => r.idx < 0)) return false;
  for (let i = 1; i < userRows.length; i++) {
    const prev = userRows[i - 1];
    const curr = userRows[i];
    for (const r of resolved) {
      const cmp = compareSqlOrderValues(prev[r.idx], curr[r.idx]);
      if (cmp === 0) continue;
      if (r.dir === 'ASC' && cmp > 0) return false;
      if (r.dir === 'DESC' && cmp < 0) return false;
      break;
    }
  }
  return true;
}

/**
 * Lightweight helper to detect virtual alias columns exposed in schema metadata.
 */
export function isVirtualAliasColumn(col: { type: string }): boolean {
  return /\(\s*alias\s*\)/i.test(col.type);
}

/**
 * Lightweight, safe SQL formatter for readability (preserves string literals).
 */
export function formatSql(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Protect single-quoted strings
  const literals: string[] = [];
  let safe = trimmed.replace(/'(?:''|[^'])*'/g, (m) => {
    literals.push(m);
    return `__SQL_STR_${literals.length - 1}__`;
  });

  safe = safe.replace(/\s+/g, ' ');

  const breakKeywords = [
    'WITH RECURSIVE',
    'WITH',
    'SELECT',
    'FROM',
    'LEFT OUTER JOIN',
    'LEFT JOIN',
    'RIGHT JOIN',
    'INNER JOIN',
    'CROSS JOIN',
    'FULL OUTER JOIN',
    'JOIN',
    'WHERE',
    'GROUP BY',
    'HAVING',
    'ORDER BY',
    'UNION ALL',
    'UNION',
    'INTERSECT',
    'EXCEPT',
    'LIMIT',
  ];

  for (const kw of breakKeywords) {
    const re = new RegExp(`\\b(${kw})\\b`, 'gi');
    safe = safe.replace(re, (match, _g, offset) => {
      if (offset === 0) return match.toUpperCase();
      return `\n${match.toUpperCase()}`;
    });
  }

  // Indent AND / OR lightly inside WHERE
  safe = safe.replace(/\s+\b(AND|OR)\b\s+/gi, '\n  $1 ');

  // Clean comma spacing
  safe = safe.replace(/\s*,\s*/g, ', ');

  // Normalize trailing semicolon
  safe = safe.trim();
  if (!safe.endsWith(';')) safe += ';';

  // Restore strings
  return safe.replace(/__SQL_STR_(\d+)__/g, (_, idx) => literals[Number(idx)] ?? '');
}

/**
 * Build progressive 3-stage hints strictly grounded in the real question metadata.
 */
export function buildProgressiveHints(question: SqlQuestion): [
  { label: string; text: string },
  { label: string; text: string },
  { label: string; text: string },
] {
  const clauses: string[] = [];
  const sol = question.solutionSql.toUpperCase();
  if (/\bWITH\s+RECURSIVE\b/.test(sol)) clauses.push('WITH RECURSIVE');
  else if (/\bWITH\b/.test(sol)) clauses.push('WITH (CTE)');
  if (/\b(ROW_NUMBER|RANK|DENSE_RANK|NTILE|LAG|LEAD)\s*\(/.test(sol)) {
    const winMatch = sol.match(/\b(ROW_NUMBER|RANK|DENSE_RANK|NTILE|LAG|LEAD)\s*\(/);
    if (winMatch) clauses.push(`${winMatch[1]}() OVER (...)`);
  }
  if (/\bLEFT\s+JOIN\b/.test(sol)) clauses.push('LEFT JOIN');
  else if (/\bJOIN\b/.test(sol)) clauses.push('JOIN');
  if (/\bCASE\s+WHEN\b/.test(sol)) clauses.push('CASE WHEN ... THEN ... END');
  if (/\bGROUP\s+BY\b/.test(sol)) clauses.push('GROUP BY');
  if (/\bHAVING\b/.test(sol)) clauses.push('HAVING');
  if (/\bORDER\s+BY\b/.test(sol)) clauses.push('ORDER BY');
  if (/\bLIMIT\b/.test(sol)) clauses.push('LIMIT');

  const categoryShort = question.category.replace(/^Pattern \d+:\s*/, '');

  const hint1 = {
    label: 'Hint 1 · Conceptual guidance',
    text: `Focus on the ${categoryShort} pattern. Confirm which columns define each group or row grain before filtering the final result.`,
  };

  const hint2 = {
    label: 'Hint 2 · SQL approach',
    text: question.hint,
  };

  const hint3 = {
    label: 'Hint 3 · Relevant syntax',
    text:
      clauses.length > 0
        ? `Useful clauses for this problem: ${clauses.join(' · ')}.`
        : 'Use SELECT ... FROM ... with the appropriate WHERE condition.',
  };

  return [hint1, hint2, hint3];
}

export interface RowDiffEntry {
  status: 'match' | 'missing' | 'extra' | 'order';
  values: (string | number | null)[];
  rowIndex: number;
}

export interface ColumnMismatchInfo {
  expected: string[];
  actual: string[];
  missing?: string[];
  extra?: string[];
  reordered?: boolean;
  renamed?: { expected: string; actual: string }[];
}

export interface VerificationDiff {
  state: 'idle' | 'correct' | 'mismatch' | 'error';
  message?: string;
  missingRows?: number;
  extraRows?: number;
  duplicateRows?: number;
  emptyResult?: boolean;
  columnCompatible?: boolean;
  missingColumns?: string[];
  extraColumns?: string[];
  reorderedColumns?: boolean;
  columnMismatch?: ColumnMismatchInfo;
  orderingIssue?: boolean;
  valueMismatch?: boolean;
  rowDiff?: RowDiffEntry[];
}

function normalizeCellValue(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number(v.toFixed(3)).toString();
  return String(v).trim().toLowerCase();
}

function rowKey(row: (string | number | null)[]): string {
  return row.map(normalizeCellValue).join(' | ');
}

function buildRowDiff(
  userRows: (string | number | null)[][],
  expectedRows: (string | number | null)[][],
  orderingOnly: boolean
): RowDiffEntry[] {
  const entries: RowDiffEntry[] = [];
  if (orderingOnly) {
    userRows.forEach((row, idx) => {
      const samePos = expectedRows[idx] && rowKey(row) === rowKey(expectedRows[idx]);
      entries.push({
        status: samePos ? 'match' : 'order',
        values: row,
        rowIndex: idx + 1,
      });
    });
    return entries;
  }

  const remainingExpected = new Map<string, { count: number; rows: (string | number | null)[][] }>();
  for (const r of expectedRows) {
    const k = rowKey(r);
    const cur = remainingExpected.get(k) ?? { count: 0, rows: [] };
    cur.count += 1;
    cur.rows.push(r);
    remainingExpected.set(k, cur);
  }

  userRows.forEach((r, idx) => {
    const k = rowKey(r);
    const entry = remainingExpected.get(k);
    if (entry && entry.count > 0) {
      entry.count -= 1;
      entry.rows.shift();
      entries.push({ status: 'match', values: r, rowIndex: idx + 1 });
    } else {
      entries.push({ status: 'extra', values: r, rowIndex: idx + 1 });
    }
  });

  // Append missing expected rows so learners see exactly what was omitted
  let missingIdx = 1;
  for (const [, entry] of remainingExpected) {
    for (const r of entry.rows) {
      entries.push({ status: 'missing', values: r, rowIndex: missingIdx++ });
    }
  }

  return entries;
}

/**
 * Deterministic result comparator preserving existing SQL Terminal Pro validation semantics
 * while surfacing rich, concise diff feedback across columns, duplicates, ordering, and empty sets.
 */
export function compareQueryResults(
  userCols: string[],
  userRows: (string | number | null)[][],
  expectedCols: string[],
  expectedRows: (string | number | null)[][],
  solutionSql: string,
  options?: { requireOrder?: boolean }
): VerificationDiff {
  // 0 expected rows check — MUST still validate column compatibility so arbitrary wrong
  // empty queries (e.g. SELECT 1 AS wrong WHERE 1=0) cannot pass solely by returning 0 rows!
  if (expectedRows.length === 0) {
    if (userRows.length === 0) {
      const expLow = expectedCols.map((c) => c.trim().toLowerCase());
      const usrLow = userCols.map((c) => c.trim().toLowerCase());
      const missingCols = expectedCols.filter((_, i) => !usrLow.includes(expLow[i]));
      const extraCols = userCols.filter((_, i) => !expLow.includes(usrLow[i]));
      const exactColCount = userCols.length === expectedCols.length;
      const colNamesMatch =
        exactColCount && userCols.every((c, i) => c.trim().toLowerCase() === expLow[i]);

      if (expectedCols.length > 0 && (!exactColCount || !colNamesMatch)) {
        const parts: string[] = [];
        if (missingCols.length > 0) parts.push(`missing: ${missingCols.join(', ')}`);
        if (extraCols.length > 0) parts.push(`extra: ${extraCols.join(', ')}`);
        return {
          state: 'mismatch',
          columnCompatible: false,
          emptyResult: true,
          missingColumns: missingCols.length ? missingCols : undefined,
          extraColumns: extraCols.length ? extraCols : undefined,
          columnMismatch: {
            expected: expectedCols,
            actual: userCols,
            missing: missingCols.length ? missingCols : undefined,
            extra: extraCols.length ? extraCols : undefined,
          },
          message:
            parts.length > 0
              ? `0 rows returned, but columns do not match (${parts.join(' · ')}).`
              : `0 rows returned, but expected ${expectedCols.length} column${expectedCols.length === 1 ? '' : 's'}, got ${userCols.length}.`,
        };
      }

      return { state: 'correct', columnCompatible: true, message: 'Correct answer · All expected rows matched (0 rows).' };
    }
    return {
      state: 'mismatch',
      extraRows: userRows.length,
      rowDiff: userRows.map((r, i) => ({ status: 'extra', values: r, rowIndex: i + 1 })),
      message: `Expected 0 rows, but returned ${userRows.length} extra row${userRows.length === 1 ? '' : 's'}.`,
    };
  }

  // Empty user result when rows are expected
  if (userRows.length === 0 && expectedRows.length > 0) {
    return {
      state: 'mismatch',
      emptyResult: true,
      missingRows: expectedRows.length,
      rowDiff: expectedRows.map((r, i) => ({ status: 'missing', values: r, rowIndex: i + 1 })),
      message: `Query returned 0 rows (expected ${expectedRows.length}). Check your WHERE, JOIN, or HAVING filters.`,
    };
  }

  // Column analysis (case-insensitive)
  const expLow = expectedCols.map((c) => c.trim().toLowerCase());
  const usrLow = userCols.map((c) => c.trim().toLowerCase());
  const missingColumns = expectedCols.filter((_, i) => !usrLow.includes(expLow[i]));
  const extraColumns = userCols.filter((_, i) => !expLow.includes(usrLow[i]));
  const exactColCount = userCols.length === expectedCols.length;
  const colNamesMatch =
    exactColCount &&
    userCols.every((c, i) => c.trim().toLowerCase() === expLow[i]);
  const reorderedColumns =
    exactColCount &&
    !colNamesMatch &&
    missingColumns.length === 0 &&
    extraColumns.length === 0;

  // Identify likely renamed/substituted positions when counts match
  const renamedColumns: { expected: string; actual: string }[] = [];
  if (exactColCount && !colNamesMatch && !reorderedColumns) {
    expectedCols.forEach((ec, i) => {
      const ac = userCols[i];
      if (ac !== undefined && ec.trim().toLowerCase() !== ac.trim().toLowerCase()) {
        renamedColumns.push({ expected: ec, actual: ac });
      }
    });
  }

  const colMismatchInfo: ColumnMismatchInfo | undefined = colNamesMatch
    ? undefined
    : {
        expected: expectedCols,
        actual: userCols,
        missing: missingColumns.length ? missingColumns : undefined,
        extra: extraColumns.length ? extraColumns : undefined,
        reordered: reorderedColumns || undefined,
        renamed: renamedColumns.length ? renamedColumns : undefined,
      };

  // Column count mismatch — NEVER emit unified rowDiff for incompatible schemas!
  if (!exactColCount) {
    const parts: string[] = [];
    if (missingColumns.length > 0) parts.push(`missing: ${missingColumns.join(', ')}`);
    if (extraColumns.length > 0) parts.push(`extra: ${extraColumns.join(', ')}`);
    return {
      state: 'mismatch',
      columnCompatible: false,
      missingColumns: missingColumns.length ? missingColumns : undefined,
      extraColumns: extraColumns.length ? extraColumns : undefined,
      columnMismatch: colMismatchInfo,
      message:
        parts.length > 0
          ? `Column structure mismatch (${parts.join(' · ')}).`
          : `Expected ${expectedCols.length} column${expectedCols.length === 1 ? '' : 's'}, got ${userCols.length}.`,
    };
  }

  const uStr = userRows.map(rowKey);
  const eStr = expectedRows.map(rowKey);

  // Exact row-for-row match (preserve alternative column aliases when all values match!)
  if (JSON.stringify(uStr) === JSON.stringify(eStr)) {
    return { state: 'correct', columnCompatible: true, message: 'Correct answer · All expected rows matched.' };
  }

  // Multiset frequency comparison for missing/extra/duplicate rows
  const countMap = (arr: string[]) => {
    const m = new Map<string, number>();
    for (const k of arr) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  const eCounts = countMap(eStr);
  const uCounts = countMap(uStr);

  let missingRows = 0;
  let extraRows = 0;
  let duplicateRows = 0;
  for (const [k, cnt] of eCounts) {
    const diff = cnt - (uCounts.get(k) ?? 0);
    if (diff > 0) missingRows += diff;
  }
  for (const [k, cnt] of uCounts) {
    const expectedCnt = eCounts.get(k) ?? 0;
    const diff = cnt - expectedCnt;
    if (diff > 0) {
      extraRows += diff;
      if (expectedCnt > 0) duplicateRows += diff;
    }
  }

  const sortedMatch = missingRows === 0 && extraRows === 0;
  const requiresOrder =
    typeof options?.requireOrder === 'boolean'
      ? options.requireOrder
      : hasTopLevelOrderBy(solutionSql);

  // Preserve legitimate alternative SQL solutions when order isn't required and values match
  if (sortedMatch && !requiresOrder) {
    return { state: 'correct', columnCompatible: true, message: 'Correct answer · All expected rows matched.' };
  }

  // Partial-order tie acceptance: when rows match as a multiset and solutionSql has a
  // top-level ORDER BY over projected columns, accept ANY valid permutation within ties!
  if (sortedMatch && requiresOrder && colNamesMatch) {
    const topOrderSpec = parseTopLevelOrderBy(solutionSql);
    if (topOrderSpec.length > 0 && satisfiesOrderSpec(userCols, userRows, topOrderSpec)) {
      return {
        state: 'correct',
        columnCompatible: true,
        message: 'Correct answer · All expected rows matched (valid tie order).',
      };
    }
  }

  // If column names/order are incompatible AND values differ, return structured column mismatch
  // WITHOUT creating a unified rowDiff (so actual values are never shown under expected headers!).
  if (!colNamesMatch) {
    const parts: string[] = [];
    if (reorderedColumns) parts.push('columns reordered');
    else {
      if (missingColumns.length > 0) parts.push(`missing: ${missingColumns.join(', ')}`);
      if (extraColumns.length > 0) parts.push(`extra: ${extraColumns.join(', ')}`);
    }
    if (missingRows > 0) parts.push(`${missingRows} missing row${missingRows === 1 ? '' : 's'}`);
    if (extraRows > 0) parts.push(`${extraRows} extra row${extraRows === 1 ? '' : 's'}`);
    return {
      state: 'mismatch',
      columnCompatible: false,
      reorderedColumns: reorderedColumns || undefined,
      missingColumns: missingColumns.length ? missingColumns : undefined,
      extraColumns: extraColumns.length ? extraColumns : undefined,
      missingRows: missingRows || undefined,
      extraRows: extraRows || undefined,
      columnMismatch: colMismatchInfo,
      message: `Incompatible columns (${parts.join(' · ')}).`,
    };
  }

  if (sortedMatch && requiresOrder) {
    return {
      state: 'mismatch',
      columnCompatible: true,
      orderingIssue: true,
      rowDiff: buildRowDiff(userRows, expectedRows, true),
      message: 'All rows match, but row order differs from the required ORDER BY clause.',
    };
  }

  const parts: string[] = [];
  if (missingRows > 0) parts.push(`${missingRows} missing`);
  if (duplicateRows > 0) {
    parts.push(`${duplicateRows} duplicate row${duplicateRows === 1 ? '' : 's'}`);
    const nonDupExtra = extraRows - duplicateRows;
    if (nonDupExtra > 0) parts.push(`${nonDupExtra} extra`);
  } else if (extraRows > 0) {
    parts.push(`${extraRows} extra`);
  }

  const valueMismatch = userRows.length === expectedRows.length && missingRows > 0 && duplicateRows === 0;
  const summaryPrefix =
    duplicateRows > 0 && missingRows === 0
      ? 'Duplicate rows detected'
      : valueMismatch
        ? 'Values differ from expected output'
        : 'Output mismatch';

  return {
    state: 'mismatch',
    columnCompatible: true,
    missingRows,
    extraRows,
    duplicateRows: duplicateRows > 0 ? duplicateRows : undefined,
    valueMismatch,
    rowDiff: buildRowDiff(userRows, expectedRows, false),
    message: `${summaryPrefix} (${parts.join(' · ')}).`,
  };
}

/**
 * Helpful, concise contextual explanation for common SQLite errors.
 */
export function explainSqliteError(msg: string): string | null {
  if (/no such column:\s*(\S+)/i.test(msg)) {
    return 'Check the column spelling and table alias in Database schema on the left.';
  }
  if (/no such table:\s*(\S+)/i.test(msg)) {
    return 'Confirm the table name exists in the active database schema.';
  }
  if (/ambiguous column name/i.test(msg)) {
    return 'Prefix the column with its table name or alias (for example: e.dept_id).';
  }
  if (/misuse of aggregate/i.test(msg)) {
    return 'Aggregate functions belong in SELECT, HAVING, or ORDER BY — filter row-level conditions in WHERE.';
  }
  if (/syntax error/i.test(msg)) {
    return 'Check commas, parentheses, quotes, and clause order (SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY).';
  }
  return null;
}

/**
 * Build schema-aware autocomplete candidates from active database + SQL keywords.
 */
export function buildAutocompleteItems(db: DatabaseDefinition): { label: string; kind: 'table' | 'column' | 'keyword' | 'fn' }[] {
  const seen = new Set<string>();
  const items: { label: string; kind: 'table' | 'column' | 'keyword' | 'fn' }[] = [];
  const push = (label: string, kind: 'table' | 'column' | 'keyword' | 'fn') => {
    const key = `${kind}:${label.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ label, kind });
  };

  for (const t of db.tables) {
    push(t.tableName, 'table');
    for (const c of t.columns) push(c.name, 'column');
  }
  for (const fn of SQL_FUNCTIONS) push(fn, 'fn');
  for (const kw of SQL_KEYWORDS) push(kw, 'keyword');

  return items;
}

/**
 * Find matching parenthesis/bracket index for the character at cursorPos or cursorPos - 1.
 */
export function findMatchingParen(code: string, cursorPos: number): [number, number] | null {
  const checkAt = (idx: number) => {
    if (idx < 0 || idx >= code.length) return null;
    const ch = code[idx];
    if (ch === '(') {
      let depth = 0;
      for (let i = idx; i < code.length; i++) {
        if (code[i] === '(') depth++;
        else if (code[i] === ')') {
          depth--;
          if (depth === 0) return [idx, i] as [number, number];
        }
      }
    } else if (ch === ')') {
      let depth = 0;
      for (let i = idx; i >= 0; i--) {
        if (code[i] === ')') depth++;
        else if (code[i] === '(') {
          depth--;
          if (depth === 0) return [i, idx] as [number, number];
        }
      }
    }
    return null;
  };
  return checkAt(cursorPos - 1) || checkAt(cursorPos);
}
