import type { DatabaseDefinition, SqlQuestion } from '@/data/sqlPracticeData';
import type { VerificationDiff } from '@/lib/sqlUtils';

export type DiagnosisConfidence = 'confirmed' | 'likely' | 'suggestion';

export type DiagnosisCategory =
  | 'syntax_schema'
  | 'join'
  | 'aggregation'
  | 'window'
  | 'general';

export interface SqlDiagnosis {
  id: string;
  category: DiagnosisCategory;
  conceptId?: string;
  confidence: DiagnosisConfidence;
  title: string;
  explanation: string;
  whyItMatters: string;
  tryThis: string;
  actualRowCount?: number;
  expectedRowCount?: number;
  /** 1-indexed line number when reliably determined */
  errorLine?: number;
  /** Only set when a verified guided example matches this diagnosis */
  visualizeExampleId?: string;
}

export interface DiagnosticInput {
  userSql: string;
  question: SqlQuestion;
  activeDb: DatabaseDefinition;
  sqliteError?: string | null;
  verification?: VerificationDiff;
  actualRows?: number;
  expectedRows?: number;
}

function findLineMatching(sql: string, re: RegExp): number | undefined {
  const lines = sql.replace(/\r\n/g, '\n').split('\n');
  const idx = lines.findIndex((ln) => re.test(ln));
  return idx >= 0 ? idx + 1 : undefined;
}

function findUnbalancedParenLine(sql: string): number | undefined {
  let depth = 0;
  let lastOpenLine = 1;
  const lines = sql.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    for (let j = 0; j < ln.length; j++) {
      if (ln[j] === '(') {
        if (depth === 0) lastOpenLine = i + 1;
        depth++;
      } else if (ln[j] === ')') {
        depth--;
        if (depth < 0) return i + 1;
      }
    }
  }
  return depth > 0 ? lastOpenLine : undefined;
}

function stripStringsAndComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

/**
 * Deterministic, cautious, local-only SQL diagnostic engine.
 * - Never pretends to be generative AI.
 * - Only produces specific diagnoses when sufficient evidence exists.
 * - Tags each result as 'confirmed', 'likely', or 'suggestion'.
 * - Never rejects legitimate alternative SQL solutions.
 */
export function diagnoseSqlAttempt(input: DiagnosticInput): SqlDiagnosis[] {
  const { userSql, question, sqliteError, verification, actualRows, expectedRows } = input;
  const clean = stripStringsAndComments(userSql);
  const solClean = stripStringsAndComments(question.solutionSql);
  const out: SqlDiagnosis[] = [];

  // ==============================================================
  // A. SYNTAX & SCHEMA (Confirmed errors from SQLite & structure)
  // ==============================================================
  if (sqliteError) {
    // Dialect mismatches
    if (/\bSELECT\s+TOP\s+\d+/i.test(clean)) {
      out.push({
        id: 'dialect-top',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: 'SQL Server TOP syntax is not supported in SQLite',
        explanation: 'SQLite uses LIMIT N at the end of the query instead of SELECT TOP N.',
        whyItMatters: 'Each SQL engine uses its own pagination dialect.',
        tryThis: 'Remove TOP N after SELECT and add LIMIT N at the end of your query.',
        errorLine: findLineMatching(userSql, /\bTOP\s+\d+/i),
      });
    } else if (/\bILIKE\b/i.test(clean)) {
      out.push({
        id: 'dialect-ilike',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: 'PostgreSQL ILIKE is not supported in SQLite',
        explanation: 'SQLite’s LIKE operator is already case-insensitive for ASCII text.',
        whyItMatters: 'Using ILIKE causes a syntax error in SQLite.',
        tryThis: 'Replace ILIKE with LIKE (or compare LOWER(col) = LOWER(...)).',
        errorLine: findLineMatching(userSql, /\bILIKE\b/i),
      });
    } else if (/\bQUALIFY\b/i.test(clean)) {
      out.push({
        id: 'dialect-qualify',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: 'QUALIFY is not supported in SQLite',
        explanation: 'SQLite requires wrapping window functions in a CTE or subquery and filtering with WHERE.',
        whyItMatters: 'Window calculations execute after WHERE in SQLite’s logical order.',
        tryThis: 'Move the window calculation into WITH cte AS (...) and filter in the outer WHERE.',
        conceptId: 'partition-by',
        errorLine: findLineMatching(userSql, /\bQUALIFY\b/i),
      });
    } else if (/\b(DATE_TRUNC|NVL|GETDATE)\s*\(/i.test(clean)) {
      out.push({
        id: 'dialect-fn',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: 'Non-SQLite function detected',
        explanation: 'SQLite uses strftime()/date() for dates and COALESCE()/IFNULL() instead of NVL().',
        whyItMatters: 'Calling dialect-specific functions fails in browser-local SQLite.',
        tryThis: 'Rewrite the expression using SQLite’s built-in strftime() or COALESCE().',
        errorLine: findLineMatching(userSql, /\b(DATE_TRUNC|NVL|GETDATE)\s*\(/i),
      });
    }

    // Specific SQLite errors
    const colMatch = sqliteError.match(/no such column:\s*([\w.]+)/i);
    if (colMatch) {
      const col = colMatch[1];
      out.push({
        id: 'no-such-column',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: `Column "${col}" was not found`,
        explanation: `SQLite could not locate "${col}" in any table or alias referenced by your FROM / JOIN clauses.`,
        whyItMatters: 'Misspelled names, missing table joins, or unexposed CTE aliases prevent execution.',
        tryThis: 'Check the exact column name in Database schema or verify the table alias prefix.',
        errorLine: findLineMatching(userSql, new RegExp(col.replace('.', '\\.'), 'i')),
      });
    }

    const tblMatch = sqliteError.match(/no such table:\s*([\w.]+)/i);
    if (tblMatch) {
      out.push({
        id: 'no-such-table',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: `Table "${tblMatch[1]}" does not exist in this database`,
        explanation: `The active database schema does not contain a table or CTE named "${tblMatch[1]}".`,
        whyItMatters: 'Queries must reference tables in the active Practice database.',
        tryThis: 'Expand "All tables" in Database schema to confirm the exact table name.',
        errorLine: findLineMatching(userSql, new RegExp(`\\b${tblMatch[1]}\\b`, 'i')),
      });
    }

    if (/ambiguous column name/i.test(sqliteError)) {
      const ambCol = sqliteError.match(/ambiguous column name:\s*([\w]+)/i)?.[1];
      out.push({
        id: 'ambiguous-column',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: ambCol ? `Ambiguous column "${ambCol}"` : 'Ambiguous column name',
        explanation: 'More than one joined table has a column with this exact name.',
        whyItMatters: 'SQLite refuses to guess which table’s column you intended.',
        tryThis: ambCol
          ? `Prefix "${ambCol}" with its table alias (e.g., e.${ambCol}).`
          : 'Prefix shared column names with their table alias.',
        errorLine: ambCol ? findLineMatching(userSql, new RegExp(`\\b${ambCol}\\b`, 'i')) : undefined,
      });
    }

    if (/misuse of aggregate/i.test(sqliteError)) {
      out.push({
        id: 'where-vs-having',
        category: 'aggregation',
        conceptId: 'having-vs-where',
        confidence: 'confirmed',
        title: 'Aggregate function used in WHERE',
        explanation: 'WHERE runs before GROUP BY, so aggregate functions like COUNT(), SUM(), or AVG() are not yet available there.',
        whyItMatters: 'Row-level filtering belongs in WHERE; group-level filtering belongs in HAVING.',
        tryThis: 'Move the aggregate comparison from WHERE into a HAVING clause after GROUP BY.',
        errorLine: findLineMatching(userSql, /\bWHERE\b/i),
        visualizeExampleId: 'group-by',
      });
    }

    if (/misuse of window function/i.test(sqliteError)) {
      out.push({
        id: 'window-in-where',
        category: 'window',
        conceptId: 'partition-by',
        confidence: 'confirmed',
        title: 'Window function filtered at an invalid query level',
        explanation: 'Window functions cannot appear inside WHERE or HAVING directly.',
        whyItMatters: 'SQL computes window functions after WHERE and GROUP BY.',
        tryThis: 'Calculate the window column inside a CTE (WITH ranked AS (...)) and filter its alias in the outer WHERE.',
        errorLine: findLineMatching(userSql, /\bOVER\s*\(/i),
        visualizeExampleId: 'row-number',
      });
    }

    // Unbalanced parentheses check
    const parenLine = findUnbalancedParenLine(clean);
    if (parenLine !== undefined) {
      out.push({
        id: 'unbalanced-parens',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: 'Unbalanced parentheses detected',
        explanation: 'The number of opening "(" and closing ")" parentheses does not match.',
        whyItMatters: 'Subqueries, CTEs, and window OVER() clauses depend on exact nesting.',
        tryThis: `Inspect the parentheses around line ${parenLine}.`,
        errorLine: parenLine,
      });
    }

    // Generic syntax error fallback (missing comma, incomplete expression)
    if (out.length === 0 && /syntax error/i.test(sqliteError)) {
      const near = sqliteError.match(/near\s+"([^"]+)"/i)?.[1];
      out.push({
        id: 'syntax-generic',
        category: 'syntax_schema',
        confidence: 'confirmed',
        title: near ? `Syntax error near "${near}"` : 'SQL syntax error',
        explanation: 'SQLite could not parse the statement structure at this token.',
        whyItMatters: 'A missing comma between SELECT expressions, stray keyword, or trailing comma can trigger this.',
        tryThis: 'Check the line immediately before the reported token for missing commas, quotes, or clause order.',
        errorLine: near ? findLineMatching(userSql, new RegExp(near.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')) : undefined,
      });
    }

    return out;
  }

  // ==============================================================
  // B–E. RESULT-BASED CAUTIOUS DIAGNOSTICS (when query ran cleanly)
  // ==============================================================
  if (!verification || verification.state !== 'mismatch') return out;

  // D1: Missing PARTITION BY when window function ranks globally
  const userHasWindowRank = /\b(ROW_NUMBER|RANK|DENSE_RANK)\s*\(\s*\)\s+OVER\s*\(/i.test(clean);
  const solHasPartition = /\bPARTITION\s+BY\b/i.test(solClean);
  const userHasPartition = /\bPARTITION\s+BY\b/i.test(clean);
  if (userHasWindowRank && solHasPartition && !userHasPartition) {
    out.push({
      id: 'missing-partition-by',
      category: 'window',
      conceptId: 'partition-by',
      confidence: 'likely',
      title: 'Rows may be ranked globally instead of per group',
      explanation: 'Your window function lacks a PARTITION BY clause, so ranking continues across the entire result set.',
      whyItMatters:
        actualRows !== undefined && expectedRows !== undefined
          ? `Without partitioning, your query returned ${actualRows} row${actualRows === 1 ? '' : 's'} while ${expectedRows} were expected.`
          : 'Without partitioning, only one global winner is produced instead of one per group.',
      tryThis: 'Consider which column should restart the ranking inside OVER (PARTITION BY ___ ORDER BY ___).',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      errorLine: findLineMatching(userSql, /\bOVER\s*\(/i),
      visualizeExampleId: 'row-number',
    });
  }

  // D2: ROW_NUMBER vs RANK / DENSE_RANK mismatch
  if (
    (/\bROW_NUMBER\s*\(/i.test(clean) && /\b(RANK|DENSE_RANK)\s*\(/i.test(solClean)) ||
    (/\bRANK\s*\(/i.test(clean) && /\bDENSE_RANK\s*\(/i.test(solClean)) ||
    (/\bDENSE_RANK\s*\(/i.test(clean) && /\bRANK\s*\(/i.test(solClean))
  ) {
    out.push({
      id: 'rank-fn-choice',
      category: 'window',
      conceptId: 'ranking-functions',
      confidence: 'likely',
      title: 'Check how tied values should be ranked',
      explanation: 'ROW_NUMBER(), RANK(), and DENSE_RANK() behave differently whenever two rows tie on the sort column.',
      whyItMatters: 'Choosing the wrong ranking function changes which tied rows survive filtering.',
      tryThis: 'Verify whether the question asks for unique positions (ROW_NUMBER), gaps on ties (RANK), or dense ranks (DENSE_RANK).',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      errorLine: findLineMatching(userSql, /\b(ROW_NUMBER|RANK|DENSE_RANK)\s*\(/i),
      visualizeExampleId: 'row-number',
    });
  }

  // E1: Incorrect NULL comparison (= NULL or != NULL)
  if (/(=|!=|<>)\s*NULL\b/i.test(clean)) {
    out.push({
      id: 'null-equality',
      category: 'general',
      conceptId: 'null-handling',
      confidence: 'confirmed',
      title: 'Comparing against NULL using = or !=',
      explanation: 'In SQL, NULL = NULL evaluates to UNKNOWN rather than TRUE, so comparisons silently filter out rows.',
      whyItMatters: 'Missing-value checks will return zero rows unless written with IS NULL / IS NOT NULL.',
      tryThis: 'Replace = NULL with IS NULL (or != NULL with IS NOT NULL).',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      errorLine: findLineMatching(userSql, /(=|!=|<>)\s*NULL\b/i),
      visualizeExampleId: 'left-join',
    });
  }

  // B1: Potential cartesian product (JOIN without ON or comma join without WHERE)
  if (
    (/\bJOIN\b/i.test(clean) && !/\bON\b/i.test(clean) && !/\bUSING\s*\(/i.test(clean) && !/\bCROSS\s+JOIN\b/i.test(clean)) ||
    (actualRows !== undefined && expectedRows !== undefined && actualRows > expectedRows * 2 && /\bJOIN\b/i.test(clean))
  ) {
    out.push({
      id: 'join-multiplication',
      category: 'join',
      conceptId: 'cte-fanout',
      confidence: 'likely',
      title: 'Unexpected row multiplication after JOIN',
      explanation:
        actualRows !== undefined && expectedRows !== undefined
          ? `Your query returned ${actualRows} rows compared to ${expectedRows} expected — a join condition may be missing or matching multiple rows per key.`
          : 'A JOIN without a matching ON condition produces every combination of rows across both tables.',
      whyItMatters: 'Join fan-out duplicates rows and inflates downstream SUM() or COUNT() results.',
      tryThis: 'Confirm every JOIN includes an accurate ON key, or pre-aggregate child tables inside a CTE before joining.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      errorLine: findLineMatching(userSql, /\bJOIN\b/i),
    });
  }

  // B2: LEFT JOIN with WHERE filtering the right table (dropping NULL-preserved rows)
  if (
    /\bLEFT\s+(?:OUTER\s+)?JOIN\s+\w+\s+(?:AS\s+)?(\w+)/i.test(clean) &&
    /\bWHERE\b/i.test(clean) &&
    !/\bIS\s+NULL\b/i.test(clean)
  ) {
    const rightAlias = clean.match(/\bLEFT\s+(?:OUTER\s+)?JOIN\s+\w+\s+(?:AS\s+)?(\w+)/i)?.[1];
    if (rightAlias && new RegExp(`\\bWHERE\\b[\\s\\S]*\\b${rightAlias}\\.`, 'i').test(clean)) {
      out.push({
        id: 'left-join-where-trap',
        category: 'join',
        conceptId: 'left-join-nulls',
        confidence: 'likely',
        title: 'WHERE may be discarding unmatched LEFT JOIN rows',
        explanation: `Filtering on ${rightAlias}.* inside WHERE rejects NULL-padded rows, effectively turning the LEFT JOIN into an INNER JOIN.`,
        whyItMatters: 'Unmatched rows from the left table disappear before output.',
        tryThis: `Move conditions on ${rightAlias}.* into the ON clause (unless you specifically want WHERE ${rightAlias}.col IS NULL).`,
        actualRowCount: actualRows,
        expectedRowCount: expectedRows,
        errorLine: findLineMatching(userSql, /\bWHERE\b/i),
        visualizeExampleId: 'left-join',
      });
    }
  }

  // C1: Duplicate rows when DISTINCT or GROUP BY may be missing
  if (verification.duplicateRows && verification.duplicateRows > 0) {
    out.push({
      id: 'duplicate-rows',
      category: 'aggregation',
      confidence: 'likely',
      title: `${verification.duplicateRows} duplicate row${verification.duplicateRows === 1 ? '' : 's'} returned`,
      explanation: 'Your result contains repeated rows that appear fewer times in the expected output.',
      whyItMatters: 'Repeated rows often stem from a one-to-many JOIN or a missing DISTINCT / GROUP BY grain.',
      tryThis: 'Check whether your grain requires GROUP BY, DISTINCT, or pre-aggregating before joining.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
    });
  }

  // D3: Running SUM without explicit ROWS frame when ordering exists
  if (/\bSUM\s*\([\s\S]*?\)\s*OVER\s*\(/i.test(clean) && !/\bROWS\b/i.test(clean)) {
    out.push({
      id: 'range-vs-rows',
      category: 'window',
      conceptId: 'window-frames',
      confidence: 'suggestion',
      title: 'Running total is using the default RANGE frame',
      explanation: 'Without an explicit ROWS clause, duplicate ORDER BY values are summed together as peer rows.',
      whyItMatters: 'If ordering keys tie, totals may jump instead of accumulating one row at a time.',
      tryThis: 'Add ROWS UNBOUNDED PRECEDING inside OVER (...) when row-by-row accumulation is expected.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      visualizeExampleId: 'running-total',
    });
  }

  // E2: Ordering issue when ORDER BY required
  if (verification.orderingIssue) {
    out.push({
      id: 'order-mismatch',
      category: 'general',
      confidence: 'confirmed',
      title: 'Rows match, but sorting order differs',
      explanation: 'Every expected row is present with matching values, but the final order does not match the required ORDER BY.',
      whyItMatters: 'Without an explicit final ORDER BY (or matching ASC/DESC direction), row order differs.',
      tryThis: 'Check your final ORDER BY column(s) and ASC / DESC direction.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
      errorLine: findLineMatching(userSql, /\bORDER\s+BY\b/i),
    });
  }

  // E3: Incompatible column structure
  if (verification.columnCompatible === false && verification.columnMismatch) {
    out.push({
      id: 'column-structure',
      category: 'syntax_schema',
      confidence: 'confirmed',
      title: 'Selected columns do not match the required structure',
      explanation: `Expected [${verification.columnMismatch.expected.join(', ')}], but your query returned [${verification.columnMismatch.actual.join(', ')}].`,
      whyItMatters: 'Output checks require the expected column set in the expected order.',
      tryThis: 'Update your final SELECT list to project the requested columns in order.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
    });
  }

  // E4: Empty result set cautious note
  if (verification.emptyResult && out.length === 0) {
    out.push({
      id: 'empty-result',
      category: 'general',
      confidence: 'likely',
      title: 'Query returned 0 rows',
      explanation: `Your query executed cleanly but matched no rows (${expectedRows ?? 'multiple'} expected).`,
      whyItMatters: 'An overly strict WHERE filter, case-sensitive string literal, or mismatched JOIN key often clears the output.',
      tryThis: 'Remove or relax one WHERE condition at a time (or preview the table schema) to see where rows drop out.',
      actualRowCount: 0,
      expectedRowCount: expectedRows,
    });
  }

  // Generic cautious fallback when mismatch has no single clear rule match
  if (out.length === 0) {
    out.push({
      id: 'general-mismatch',
      category: 'general',
      confidence: 'suggestion',
      title: 'Output does not match the expected result yet',
      explanation:
        actualRows !== undefined && expectedRows !== undefined
          ? `Your query returned ${actualRows} row${actualRows === 1 ? '' : 's'}, while ${expectedRows} were expected.`
          : 'Compare your output with Expected output to spot missing or extra rows.',
      whyItMatters: 'Small differences in filter criteria, tie handling, or grouping grain often explain the gap.',
      tryThis: 'Inspect the row diff in Compare expected or reveal the next progressive hint.',
      actualRowCount: actualRows,
      expectedRowCount: expectedRows,
    });
  }

  return out;
}
