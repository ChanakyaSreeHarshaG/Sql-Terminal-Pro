/**
 * Composable SQLite-aware SQL Visualization Engine V2 (Phase 17).
 *
 * Replaces rigid 6-template matching with genuine balanced-paren parsing and
 * dynamic SQLite step materialization across:
 * - Fundamental SQL: SELECT, DISTINCT, WHERE (AND/OR/NOT/IN/BETWEEN/LIKE/IS NULL), ORDER BY, LIMIT/OFFSET, CASE, COALESCE
 * - Aggregations: GROUP BY, HAVING, COUNT/SUM/AVG/MIN/MAX, COUNT(DISTINCT)
 * - Joins: INNER, LEFT, RIGHT, FULL OUTER, CROSS, SELF, multi-join chains
 * - Window functions: ROW_NUMBER, RANK, DENSE_RANK, LAG, LEAD, NTILE, FIRST_VALUE, LAST_VALUE, SUM/AVG/COUNT OVER, PARTITION BY, ROWS/RANGE frames
 * - Side-by-side ROW_NUMBER vs RANK vs DENSE_RANK tie comparison (computed live in SQLite!)
 * - Advanced SQL: single & multiple CTEs, recursive CTEs (bounded), nested subqueries, EXISTS/NOT EXISTS, scalar subqueries, UNION/UNION ALL/INTERSECT/EXCEPT
 *
 * Strict honesty:
 * - Every intermediate row state comes directly from SQLite execution on the active read-only database.
 * - Final step output is strictly verified against SQLite's execution of the learner's exact untouched SQL.
 * - Never modifies the practice database or invents intermediate rows.
 */

import { parseSelectCore, parseSqlQuery, type ParsedCte, type ParsedSelectCore } from './sqlParser';
import type { RowTone, SqlCellValue, SqliteLikeDb, VisualRow, VisualStep } from './planner';

export interface RankComparisonData {
  partitionLabel: string;
  orderLabel: string;
  columns: string[];
  rows: { key: string; values: SqlCellValue[]; tieDiff: boolean }[];
}

export interface EngineV2Plan {
  supported: true;
  engine: 'composable-v2';
  templateLabel: string;
  sql: string;
  steps: VisualStep[];
  finalColumns: string[];
  finalRowCount: number;
  computeMs: number;
  rankComparison?: RankComparisonData;
  detectedConstructs: string[];
}

const MAX_DISPLAY_ROWS = 60;

function runSafe(db: SqliteLikeDb, sql: string): { columns: string[]; values: SqlCellValue[][] } | null {
  try {
    const res = db.exec(sql);
    if (!res || res.length === 0) return { columns: [], values: [] };
    return { columns: res[0].columns, values: res[0].values };
  } catch {
    return null;
  }
}

function findLine(lines: string[], pattern: RegExp, fallback = 1): number {
  const idx = lines.findIndex((ln) => pattern.test(ln));
  return idx >= 0 ? idx + 1 : fallback;
}

function makeRows(
  values: SqlCellValue[][],
  keyPrefix: string,
  toneFn?: (row: SqlCellValue[], i: number) => { tone: RowTone; toneLabel?: string }
): { rows: VisualRow[]; total: number; truncated: boolean } {
  const capped = values.slice(0, MAX_DISPLAY_ROWS);
  return {
    rows: capped.map((vals, i) => {
      const t = toneFn ? toneFn(vals, i) : { tone: 'none' as RowTone };
      return {
        key: `${keyPrefix}-${i}`,
        values: vals,
        tone: t.tone,
        toneLabel: t.toneLabel,
      };
    }),
    total: values.length,
    truncated: values.length > MAX_DISPLAY_ROWS,
  };
}

function buildWithPrefix(ctes: ParsedCte[], uptoCount: number, isRecursive: boolean): string {
  if (uptoCount <= 0) return '';
  const kw = isRecursive ? 'WITH RECURSIVE' : 'WITH';
  const defs = ctes.slice(0, uptoCount).map((c) => `${c.name} AS (\n${c.bodySql}\n)`);
  return `${kw} ${defs.join(',\n')}\n`;
}

function tablesEqual(
  aCols: string[],
  aRows: SqlCellValue[][],
  bCols: string[],
  bRows: SqlCellValue[][]
): boolean {
  if (aCols.length !== bCols.length || aRows.length !== bRows.length) return false;
  for (let i = 0; i < aCols.length; i++) {
    if (aCols[i].toLowerCase() !== bCols[i].toLowerCase()) return false;
  }
  for (let r = 0; r < aRows.length; r++) {
    for (let c = 0; c < aCols.length; c++) {
      if (aRows[r][c] !== bRows[r][c]) return false;
    }
  }
  return true;
}

/** Build a side-by-side ROW_NUMBER vs RANK vs DENSE_RANK comparison using real SQLite rows */
function tryBuildRankComparison(
  db: SqliteLikeDb,
  withPrefix: string,
  fromRaw: string,
  whereClause: string | null,
  win: { partitionBy: string | null; orderBy: string | null }
): RankComparisonData | undefined {
  if (!win.orderBy) return undefined;
  const partClause = win.partitionBy ? `PARTITION BY ${win.partitionBy} ` : '';
  const whereSql = whereClause ? ` WHERE ${whereClause}` : '';
  // Pick up to 3 readable columns cleanly by running a 1-row sample (handles duplicate JOIN column names!)
  const probeSql = `${withPrefix}SELECT * FROM ${fromRaw}${whereSql} LIMIT 1`;
  const baseRes = runSafe(db, probeSql);
  if (!baseRes || baseRes.columns.length === 0) return undefined;

  // Prefer non-ID descriptive cols when available
  const cleanCols = baseRes.columns.filter((c) => !/^(rn|rnk|rank|dense_rank|dr|row_num)$/i.test(c));
  const targetExprs = [
    win.partitionBy ? `${win.partitionBy}` : null,
    win.orderBy ? win.orderBy.replace(/\b(ASC|DESC)\b/gi, '').split(',')[0].trim() : null,
    cleanCols.find((c) => /name|title|label|city|country|date/i.test(c)) ?? null,
  ].filter((x, idx, arr): x is string => Boolean(x) && arr.indexOf(x) === idx);

  const selectExprs = targetExprs.length > 0 ? targetExprs.join(', ') : cleanCols.slice(0, 2).map((c) => `"${c}"`).join(', ');
  const cmpSql = `${withPrefix}SELECT ${selectExprs},
    ROW_NUMBER() OVER (${partClause}ORDER BY ${win.orderBy}) AS row_num,
    RANK() OVER (${partClause}ORDER BY ${win.orderBy}) AS rnk,
    DENSE_RANK() OVER (${partClause}ORDER BY ${win.orderBy}) AS dense_rnk
  FROM ${fromRaw}${whereSql}
  ORDER BY ${win.partitionBy ? `${win.partitionBy}, ` : ''}${win.orderBy}
  LIMIT 24`;

  const res = runSafe(db, cmpSql);
  if (!res || res.values.length === 0) return undefined;

  const rnIdx = res.columns.length - 3;
  const rkIdx = res.columns.length - 2;
  const drIdx = res.columns.length - 1;
  return {
    partitionLabel: win.partitionBy || 'entire result set',
    orderLabel: win.orderBy,
    columns: res.columns,
    rows: res.values.map((vals, i) => ({
      key: `cmp-${i}`,
      values: vals,
      tieDiff: vals[rnIdx] !== vals[rkIdx] || vals[rkIdx] !== vals[drIdx],
    })),
  };
}

function appendSelectCoreSteps(
  db: SqliteLikeDb,
  core: ParsedSelectCore,
  withPrefix: string,
  lines: string[],
  steps: VisualStep[],
  constructs: Set<string>,
  prefixLabel: string
): { finalMatchCandidate?: { columns: string[]; values: SqlCellValue[][] }; rankComparison?: RankComparisonData } {
  let rankComparison: RankComparisonData | undefined;

  // 1. FROM source
  let currentFromSql = '';
  if (core.fromRaw && core.fromTarget) {
    const baseTarget = core.fromIsSubquery
      ? `(${core.fromSubquerySql})`
      : core.fromTarget;
    currentFromSql = `${baseTarget}${core.fromAlias ? ` ${core.fromAlias}` : ''}`;

    const srcRes = runSafe(db, `${withPrefix}SELECT * FROM ${currentFromSql}`);
    if (srcRes) {
      const m = makeRows(srcRes.values, `${prefixLabel}from`);
      steps.push({
        id: `${prefixLabel}from`,
        label: 'FROM',
        heading: core.fromIsSubquery ? 'Read derived subquery source' : `Read source: ${core.fromTarget}`,
        why: core.fromIsSubquery
          ? 'Evaluates the nested subquery inside FROM first to produce a temporary input table.'
          : `Loads all ${srcRes.values.length} rows from ${core.fromTarget} as the starting input set.`,
        activeLine: findLine(lines, /\bFROM\b/i),
        columns: srcRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${srcRes.values.length} input row${srcRes.values.length === 1 ? '' : 's'}.`,
      });
    }
  }

  // 2. JOIN chain (one step per join!)
  if (core.joins.length > 0 && currentFromSql) {
    let cumFrom = currentFromSql;
    for (let j = 0; j < core.joins.length; j++) {
      const jn = core.joins[j];
      constructs.add(jn.type);
      const isSelf = !jn.isSubquery && core.fromTarget && jn.rawTarget.toLowerCase() === core.fromTarget.toLowerCase();
      if (isSelf) constructs.add('SELF_JOIN');

      const rightRef = jn.isSubquery ? `(${jn.subquerySql})` : jn.rawTarget;
      const rightSql = `${rightRef}${jn.alias ? ` ${jn.alias}` : ''}`;
      const condSql = jn.onCond ? ` ON ${jn.onCond}` : jn.usingCols ? ` USING ${jn.usingCols}` : '';
      const nextFrom = `${cumFrom} ${jn.type} ${rightSql}${condSql}`;

      const joinedRes = runSafe(db, `${withPrefix}SELECT * FROM ${nextFrom}`);
      if (joinedRes) {
        const isOuter = /LEFT|RIGHT|FULL/.test(jn.type);
        const m = makeRows(joinedRes.values, `${prefixLabel}join-${j}`, (vals) => {
          if (isOuter && vals.some((v) => v === null)) {
            return { tone: 'amber', toneLabel: 'Contains NULL (check unmatched side)' };
          }
          return { tone: 'blue', toneLabel: 'Matched' };
        });
        steps.push({
          id: `${prefixLabel}join-${j}`,
          label: jn.type.replace(' JOIN', ''),
          heading: `${jn.type} ${jn.isSubquery ? 'derived table' : jn.rawTarget}${isSelf ? ' (self join)' : ''}`,
          why:
            jn.type === 'LEFT JOIN'
              ? 'Matches rows using the ON condition and preserves unmatched left-side rows with NULLs on the right.'
              : jn.type === 'CROSS JOIN'
                ? 'Produces the Cartesian product combining every left row with every right row.'
                : jn.type === 'INNER JOIN' || jn.type === 'JOIN'
                  ? 'Keeps only row pairs that satisfy the join condition; unmatched rows are excluded.'
                  : `Combines rows using ${jn.type}${jn.onCond ? ` on ${jn.onCond}` : ''}.`,
          activeLine: findLine(lines, /\bJOIN\b/i),
          columns: joinedRes.columns,
          hotCol: -1,
          rows: m.rows,
          totalRowCount: m.total,
          truncated: m.truncated,
          note: `${joinedRes.values.length} row${joinedRes.values.length === 1 ? '' : 's'} after join.`,
        });
      }
      cumFrom = nextFrom;
    }
    currentFromSql = cumFrom;
  }

  // 3. WHERE filtering
  let postWhereFrom = currentFromSql;
  if (core.whereClause && currentFromSql) {
    constructs.add('WHERE');
    if (/\bEXISTS\s*\(/i.test(core.whereClause)) constructs.add('EXISTS');
    if (/\bNOT\s+IN\b/i.test(core.whereClause)) constructs.add('NOT_IN');
    if (/\bIS\s+(NOT\s+)?NULL\b/i.test(core.whereClause)) constructs.add('NULL_CHECK');

    const beforeRes = runSafe(db, `${withPrefix}SELECT * FROM ${currentFromSql}`);
    const afterRes = runSafe(db, `${withPrefix}SELECT * FROM ${currentFromSql} WHERE ${core.whereClause}`);
    if (afterRes) {
      const removed = beforeRes ? Math.max(0, beforeRes.values.length - afterRes.values.length) : 0;
      const m = makeRows(afterRes.values, `${prefixLabel}where`, () => ({ tone: 'mint', toneLabel: 'Kept' }));
      steps.push({
        id: `${prefixLabel}where`,
        label: 'WHERE',
        heading: `Filter rows (${afterRes.values.length} kept${beforeRes ? `, ${removed} excluded` : ''})`,
        why: `Evaluates "${core.whereClause}". In SQL three-valued logic, rows evaluating to TRUE are kept; FALSE and UNKNOWN (NULL comparisons) are excluded.`,
        activeLine: findLine(lines, /\bWHERE\b/i),
        columns: afterRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${afterRes.values.length} matching row${afterRes.values.length === 1 ? '' : 's'} remain.`,
      });
      postWhereFrom = `${currentFromSql} WHERE ${core.whereClause}`;
    }
  }

  // 4. GROUP BY & Aggregates
  let groupedCoreDone = false;
  if (core.groupByClause && currentFromSql) {
    constructs.add('GROUP_BY');
    const grpSql = `${withPrefix}SELECT ${core.selectList} FROM ${postWhereFrom} GROUP BY ${core.groupByClause}`;
    const grpRes = runSafe(db, grpSql);
    if (grpRes) {
      groupedCoreDone = true;
      const m = makeRows(grpRes.values, `${prefixLabel}groupby`, () => ({ tone: 'blue', toneLabel: 'Group' }));
      steps.push({
        id: `${prefixLabel}groupby`,
        label: 'GROUP BY',
        heading: `Group by ${core.groupByClause} & aggregate`,
        why: `Collapses rows sharing the same (${core.groupByClause}) values into ${grpRes.values.length} group${grpRes.values.length === 1 ? '' : 's'} and evaluates aggregates (NULLs ignored by SUM/AVG/COUNT(col)).`,
        activeLine: findLine(lines, /\bGROUP\s+BY\b/i),
        columns: grpRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${grpRes.values.length} group${grpRes.values.length === 1 ? '' : 's'} formed.`,
      });
    }
  } else if (core.hasAggregates && core.windows.length === 0 && currentFromSql) {
    constructs.add('AGGREGATE');
  }

  // 5. HAVING group filter
  if (core.havingClause && core.groupByClause && currentFromSql) {
    constructs.add('HAVING');
    const havSql = `${withPrefix}SELECT ${core.selectList} FROM ${postWhereFrom} GROUP BY ${core.groupByClause} HAVING ${core.havingClause}`;
    const havRes = runSafe(db, havSql);
    if (havRes) {
      const m = makeRows(havRes.values, `${prefixLabel}having`, () => ({ tone: 'mint', toneLabel: 'Passed HAVING' }));
      steps.push({
        id: `${prefixLabel}having`,
        label: 'HAVING',
        heading: `Filter groups: ${core.havingClause}`,
        why: 'Unlike WHERE (which filters individual rows before grouping), HAVING filters aggregated groups after GROUP BY.',
        activeLine: findLine(lines, /\bHAVING\b/i),
        columns: havRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${havRes.values.length} group${havRes.values.length === 1 ? '' : 's'} survive HAVING.`,
      });
    }
  }

  // 6. Window Functions step (+ live ROW_NUMBER vs RANK vs DENSE_RANK comparison!)
  if (core.windows.length > 0 && currentFromSql) {
    const firstWin = core.windows[0];
    for (const w of core.windows) constructs.add(w.fnName === 'SUM' || w.fnName === 'AVG' || w.fnName === 'COUNT' ? `${w.fnName}_OVER` : w.fnName);

    const winNoOrderSql = `${withPrefix}SELECT ${core.distinct ? 'DISTINCT ' : ''}${core.selectList} FROM ${postWhereFrom}${core.groupByClause ? ` GROUP BY ${core.groupByClause}` : ''}${core.havingClause ? ` HAVING ${core.havingClause}` : ''}`;
    const winRes = runSafe(db, winNoOrderSql);
    if (winRes) {
      const m = makeRows(winRes.values, `${prefixLabel}window`, () => ({ tone: 'blue', toneLabel: 'Window computed' }));
      steps.push({
        id: `${prefixLabel}window`,
        label: firstWin.fnName,
        heading: `Compute window ${firstWin.fnName}() OVER (...)`,
        why:
          `Window functions preserve individual rows instead of collapsing them. ` +
          (firstWin.partitionBy ? `Rows are partitioned by ${firstWin.partitionBy}` : 'All rows form one partition') +
          (firstWin.orderBy ? `, ordered by ${firstWin.orderBy} strictly for the window calculation` : '') +
          (firstWin.frameClause ? ` with frame ${firstWin.frameClause}` : '') +
          '.',
        activeLine: findLine(lines, new RegExp(`\\b${firstWin.fnName}\\s*\\(`, 'i')),
        columns: winRes.columns,
        hotCol: winRes.columns.length - 1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: firstWin.fnName === 'DENSE_RANK'
          ? 'Ties share the same rank with NO gaps (1, 1, 2) — so filtering <= 2 can return more than 2 rows per partition!'
          : firstWin.fnName === 'RANK'
            ? 'Ties share the same rank WITH gaps (1, 1, 3).'
            : firstWin.fnName === 'ROW_NUMBER'
              ? 'Assigns strictly unique sequential integers (1, 2, 3); ties are broken arbitrarily unless a tie-breaker is provided.'
              : 'Computed using SQLite window semantics.',
        isWindowSortNote: Boolean(firstWin.orderBy),
      });

      if (['ROW_NUMBER', 'RANK', 'DENSE_RANK'].includes(firstWin.fnName) && currentFromSql) {
        rankComparison = tryBuildRankComparison(db, withPrefix, currentFromSql, core.whereClause, firstWin);
      }
    }
  }

  // 7. SELECT projection / DISTINCT
  const projBase = `${withPrefix}SELECT ${core.selectList}${currentFromSql ? ` FROM ${postWhereFrom}` : ''}${core.groupByClause ? ` GROUP BY ${core.groupByClause}` : ''}${core.havingClause ? ` HAVING ${core.havingClause}` : ''}`;
  if (core.hasCase) constructs.add('CASE');
  if (core.hasCoalesce) constructs.add('COALESCE');
  if (core.distinct) {
    constructs.add('DISTINCT');
    const preDist = runSafe(db, projBase);
    const postDist = runSafe(db, `${withPrefix}SELECT DISTINCT ${core.selectList}${currentFromSql ? ` FROM ${postWhereFrom}` : ''}${core.groupByClause ? ` GROUP BY ${core.groupByClause}` : ''}${core.havingClause ? ` HAVING ${core.havingClause}` : ''}`);
    if (postDist) {
      const removed = preDist ? Math.max(0, preDist.values.length - postDist.values.length) : 0;
      const m = makeRows(postDist.values, `${prefixLabel}distinct`, () => ({ tone: 'mint', toneLabel: 'Unique' }));
      steps.push({
        id: `${prefixLabel}distinct`,
        label: 'DISTINCT',
        heading: `Remove duplicate rows (${removed} duplicate${removed === 1 ? '' : 's'} removed)`,
        why: 'DISTINCT inspects the full selected output tuple and retains only unique rows.',
        activeLine: findLine(lines, /\bDISTINCT\b/i),
        columns: postDist.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${postDist.values.length} unique row${postDist.values.length === 1 ? '' : 's'}.`,
      });
    }
  } else if (!groupedCoreDone && core.windows.length === 0) {
    const selRes = runSafe(db, projBase);
    if (selRes) {
      const m = makeRows(selRes.values, `${prefixLabel}select`);
      steps.push({
        id: `${prefixLabel}select`,
        label: 'SELECT',
        heading: core.hasCase
          ? 'Project columns & evaluate CASE expressions'
          : core.hasCoalesce
            ? 'Project columns & apply COALESCE fallback'
            : 'Project selected columns & aliases',
        why: 'Evaluates expressions, aliases, and computed columns to shape the output schema.',
        activeLine: findLine(lines, /\bSELECT\b/i),
        columns: selRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${selRes.columns.length} column${selRes.columns.length === 1 ? '' : 's'} × ${selRes.values.length} row${selRes.values.length === 1 ? '' : 's'}.`,
      });
    }
  }

  // 8. Final ORDER BY
  if (core.orderByClause) {
    constructs.add('ORDER_BY');
    const ordSql = `${withPrefix}SELECT ${core.distinct ? 'DISTINCT ' : ''}${core.selectList}${currentFromSql ? ` FROM ${postWhereFrom}` : ''}${core.groupByClause ? ` GROUP BY ${core.groupByClause}` : ''}${core.havingClause ? ` HAVING ${core.havingClause}` : ''} ORDER BY ${core.orderByClause}`;
    const ordRes = runSafe(db, ordSql);
    if (ordRes) {
      const m = makeRows(ordRes.values, `${prefixLabel}order`);
      steps.push({
        id: `${prefixLabel}order`,
        label: 'ORDER BY',
        heading: `Sort final rows by ${core.orderByClause}`,
        why: 'Applies the final display ordering to the result set (distinct from any internal window OVER(ORDER BY ...)).',
        activeLine: findLine(lines, /\bORDER\s+BY\b/i),
        columns: ordRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${ordRes.values.length} sorted row${ordRes.values.length === 1 ? '' : 's'}.`,
      });
    }
  }

  // 9. LIMIT / OFFSET
  if (core.limitClause) {
    constructs.add('LIMIT');
    const limSql = `${withPrefix}SELECT ${core.distinct ? 'DISTINCT ' : ''}${core.selectList}${currentFromSql ? ` FROM ${postWhereFrom}` : ''}${core.groupByClause ? ` GROUP BY ${core.groupByClause}` : ''}${core.havingClause ? ` HAVING ${core.havingClause}` : ''}${core.orderByClause ? ` ORDER BY ${core.orderByClause}` : ''} LIMIT ${core.limitClause}${core.offsetClause ? ` OFFSET ${core.offsetClause}` : ''}`;
    const limRes = runSafe(db, limSql);
    if (limRes) {
      const m = makeRows(limRes.values, `${prefixLabel}limit`, () => ({ tone: 'mint', toneLabel: 'Returned' }));
      steps.push({
        id: `${prefixLabel}limit`,
        label: core.offsetClause ? 'LIMIT/OFF' : 'LIMIT',
        heading: `Slice result: LIMIT ${core.limitClause}${core.offsetClause ? ` OFFSET ${core.offsetClause}` : ''}`,
        why: 'Returns only the requested window of rows after sorting.',
        activeLine: findLine(lines, /\bLIMIT\b/i),
        columns: limRes.columns,
        hotCol: -1,
        rows: m.rows,
        totalRowCount: m.total,
        truncated: m.truncated,
        note: `${limRes.values.length} final row${limRes.values.length === 1 ? '' : 's'} returned.`,
      });
    }
  }

  return { rankComparison };
}

/** Main entry point for Composable SQL Visualization Engine V2 */
export function buildComposableSqlPlan(db: SqliteLikeDb, cleanSql: string): EngineV2Plan | { supported: false; reason: string; detail: string; unsupportedConstructs?: string[] } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const actualFinal = runSafe(db, cleanSql);
  if (!actualFinal) {
    return {
      supported: false,
      reason: 'SQL execution failed',
      detail: 'Fix syntax or schema errors before visualizing this query.',
    };
  }

  const parsed = parseSqlQuery(cleanSql);
  const lines = cleanSql.split('\n');
  const steps: VisualStep[] = [];
  const constructs = new Set<string>();
  let rankComparison: RankComparisonData | undefined;

  // Materialize every CTE step in declaration order!
  if (parsed.ctes.length > 0) {
    constructs.add(parsed.isRecursive ? 'RECURSIVE_CTE' : 'CTE');
    for (let i = 0; i < parsed.ctes.length; i++) {
      const cte = parsed.ctes[i];
      const prefix = buildWithPrefix(parsed.ctes, i + 1, parsed.isRecursive);
      const cteRes = runSafe(db, `${prefix}SELECT * FROM ${cte.name}`);
      if (cteRes) {
        const m = makeRows(cteRes.values, `cte-${i}`, () => ({ tone: 'blue', toneLabel: `CTE: ${cte.name}` }));
        steps.push({
          id: `cte-${i}`,
          label: cte.name.length > 10 ? `CTE ${i + 1}` : cte.name,
          heading: `${cte.recursive ? 'Recursive CTE' : 'CTE'}: ${cte.name}`,
          why: cte.recursive
            ? `Materializes recursive CTE "${cte.name}" (anchor member + bounded recursive iterations) inside SQLite.`
            : `Builds named intermediate result "${cte.name}" with ${cteRes.values.length} row${cteRes.values.length === 1 ? '' : 's'} so downstream queries can read it cleanly.`,
          activeLine: cte.startLine,
          columns: cteRes.columns,
          hotCol: -1,
          rows: m.rows,
          totalRowCount: m.total,
          truncated: m.truncated,
          note: cte.recursive
            ? `${cteRes.values.length} total row(s) produced (bounded SQLite materialization).`
            : `${cteRes.values.length} row${cteRes.values.length === 1 ? '' : 's'} materialized in ${cte.name}.`,
        });

        // If this CTE itself holds a ranking window function (like pat-1-2 DENSE_RANK!), capture comparison!
        const cteCore = parseSelectCore(cte.bodySql);
        if (cteCore && cteCore.windows.length > 0 && !rankComparison) {
          const firstWin = cteCore.windows[0];
          for (const w of cteCore.windows) {
            constructs.add(w.fnName === 'SUM' || w.fnName === 'AVG' || w.fnName === 'COUNT' ? `${w.fnName}_OVER` : w.fnName);
          }
          if (['ROW_NUMBER', 'RANK', 'DENSE_RANK'].includes(firstWin.fnName) && cteCore.fromRaw) {
            const priorPrefix = buildWithPrefix(parsed.ctes, i, parsed.isRecursive);
            rankComparison = tryBuildRankComparison(
              db,
              priorPrefix,
              cteCore.fromRaw,
              cteCore.whereClause,
              firstWin
            );
          }
        }
      }
    }
  }

  const fullWithPrefix = buildWithPrefix(parsed.ctes, parsed.ctes.length, parsed.isRecursive);

  // Branch A: Set Operation (UNION / UNION ALL / INTERSECT / EXCEPT)
  if (parsed.setOp) {
    constructs.add(parsed.setOp.op.replace(/\s+/g, '_'));
    for (let b = 0; b < parsed.setOp.branches.length; b++) {
      const bSql = `${fullWithPrefix}${parsed.setOp.branches[b]}`;
      const bRes = runSafe(db, bSql);
      if (bRes) {
        const m = makeRows(bRes.values, `set-b-${b}`, () => ({ tone: b === 0 ? 'blue' : 'amber', toneLabel: `Branch ${b + 1}` }));
        steps.push({
          id: `set-branch-${b}`,
          label: `Branch ${b + 1}`,
          heading: `Evaluate set branch ${b + 1}`,
          why: `Computes the ${b === 0 ? 'left' : 'right'} input set before applying ${parsed.setOp.op}.`,
          activeLine: findLine(lines, new RegExp(`\\b${parsed.setOp.op.split(' ')[0]}\\b`, 'i')),
          columns: bRes.columns,
          hotCol: -1,
          rows: m.rows,
          totalRowCount: m.total,
          truncated: m.truncated,
          note: `${bRes.values.length} row${bRes.values.length === 1 ? '' : 's'} in branch ${b + 1}.`,
        });
      }
    }
    const fm = makeRows(actualFinal.values, 'set-final', () => ({ tone: 'mint', toneLabel: 'Combined' }));
    steps.push({
      id: 'set-final',
      label: parsed.setOp.op,
      heading: `Combine sets with ${parsed.setOp.op}`,
      why:
        parsed.setOp.op === 'UNION ALL'
          ? 'Appends all rows from every branch while preserving duplicates.'
          : parsed.setOp.op === 'UNION'
            ? 'Combines rows from all branches and removes duplicate rows.'
            : parsed.setOp.op === 'INTERSECT'
              ? 'Keeps only distinct rows present in every branch.'
              : 'Keeps distinct rows from the first branch that do not appear in the second.',
      activeLine: findLine(lines, new RegExp(`\\b${parsed.setOp.op.split(' ')[0]}\\b`, 'i')),
      columns: actualFinal.columns,
      hotCol: -1,
      rows: fm.rows,
      totalRowCount: fm.total,
      truncated: fm.truncated,
      note: `${actualFinal.values.length} final row${actualFinal.values.length === 1 ? '' : 's'}.`,
    });
  } else if (parsed.selectCore) {
    const out = appendSelectCoreSteps(db, parsed.selectCore, fullWithPrefix, lines, steps, constructs, 'main-');
    if (out.rankComparison && !rankComparison) rankComparison = out.rankComparison;
  }

  // Always guarantee the final step strictly matches SQLite's actual execution output!
  const lastStep = steps[steps.length - 1];
  const lastColsMatch = lastStep && tablesEqual(
    lastStep.columns,
    lastStep.rows.map((r) => r.values as SqlCellValue[]),
    actualFinal.columns,
    actualFinal.values.slice(0, MAX_DISPLAY_ROWS)
  ) && lastStep.totalRowCount === actualFinal.values.length;

  if (!lastColsMatch) {
    const fm = makeRows(actualFinal.values, 'final', () => ({ tone: 'mint', toneLabel: 'Final result' }));
    steps.push({
      id: 'final-verified',
      label: 'RESULT',
      heading: 'Verified final SQLite output',
      why: 'Final result produced directly by SQLite for your exact untouched query.',
      activeLine: 1,
      columns: actualFinal.columns,
      hotCol: -1,
      rows: fm.rows,
      totalRowCount: fm.total,
      truncated: fm.truncated,
      note: `${actualFinal.values.length} final row${actualFinal.values.length === 1 ? '' : 's'} verified against SQLite.`,
    });
  }

  if (steps.length < 2) {
    return {
      supported: false,
      reason: 'Insufficient intermediate steps',
      detail: 'SQLite executed this query cleanly, but no distinct intermediate step could be decomposed safely.',
      unsupportedConstructs: Array.from(constructs),
    };
  }

  const labelParts = Array.from(constructs).slice(0, 3);
  const templateLabel = labelParts.length > 0 ? labelParts.join(' · ') : 'Logical SQL Walkthrough';
  const computeMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;

  return {
    supported: true,
    engine: 'composable-v2',
    templateLabel,
    sql: cleanSql,
    steps,
    finalColumns: actualFinal.columns,
    finalRowCount: actualFinal.values.length,
    computeMs,
    rankComparison,
    detectedConstructs: Array.from(constructs),
  };
}
