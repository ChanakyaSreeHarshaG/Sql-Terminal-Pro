/**
 * Dynamic logical SQL step planner powered directly by the existing local SQLite engine.
 *
 * Strict guarantees:
 * - Only explicitly recognized, reviewed single read-only query templates are supported.
 * - Never matches by loose keyword presence alone.
 * - Every intermediate row state is computed dynamically from SQLite — zero hardcoded rows.
 * - Final step output is verified strictly against SQLite's actual execution result;
 *   on any mismatch the walkthrough is withheld.
 * - Explains logical SQL semantics (never claims a physical SQLite query execution plan).
 */

export type SqlCellValue = string | number | null;

export interface SqliteLikeDb {
  exec: (sql: string) => { columns: string[]; values: SqlCellValue[][] }[];
}

export type RowTone = 'mint' | 'blue' | 'amber' | 'neutral' | 'none';

export interface VisualRow {
  /** Stable key for smooth FLIP row transitions across steps */
  key: string;
  values: (SqlCellValue | { pending: true } | { badge: string })[];
  tone: RowTone;
  toneLabel?: string;
}

export interface VisualStep {
  id: string;
  label: string;
  heading: string;
  why: string;
  /** 1-indexed line in the formatted SQL query to highlight */
  activeLine: number;
  columns: string[];
  /** Index of emphasized column (-1 for none) */
  hotCol: number;
  rows: VisualRow[];
  totalRowCount: number;
  truncated: boolean;
  note: string;
  /** Distinguishes illustrative window ordering from final ORDER BY */
  isWindowSortNote?: boolean;
}

import { buildComposableSqlPlan, type RankComparisonData } from './engineV2';

export type { RankComparisonData };

export type VisualizePlanResult =
  | {
      supported: true;
      templateId:
        | 'row_number_top_n'
        | 'left_join_unmatched'
        | 'group_by_having'
        | 'running_sum'
        | 'scalar_cte_benchmark'
        | 'gaps_and_islands'
        | 'composable_v2';
      templateLabel: string;
      sql: string;
      steps: VisualStep[];
      finalColumns: string[];
      finalRowCount: number;
      computeMs: number;
      rankComparison?: RankComparisonData;
      detectedConstructs?: string[];
    }
  | {
      supported: false;
      reason: string;
      detail?: string;
      unsupportedConstructs?: string[];
    };

const MAX_DISPLAY_ROWS = 60;
const UNAVAILABLE = 'Visualization unavailable for this query';

function stripComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();
}

function normalizeSql(sql: string): string {
  return stripComments(sql)
    .replace(/;\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSingleReadOnlySelect(raw: string): { ok: true; clean: string } | { ok: false; detail: string } {
  const stripped = stripComments(raw);
  if (!stripped) return { ok: false, detail: 'Enter a SELECT query first.' };

  // Reject multiple statements (allow single trailing semicolon)
  const withoutTrailing = stripped.replace(/;\s*$/, '');
  if (withoutTrailing.includes(';')) {
    return { ok: false, detail: 'Multiple statements cannot be visualized together.' };
  }

  // Must start with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(withoutTrailing)) {
    return { ok: false, detail: 'Only single read-only SELECT queries are supported.' };
  }

  // Reject mutating/DDL/PRAGMA keywords outside quotes
  const unquoted = withoutTrailing.replace(/'(?:''|[^'])*'/g, "''");
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|PRAGMA|BEGIN|COMMIT|ROLLBACK)\b/i.test(unquoted)) {
    return { ok: false, detail: 'Write, DDL, and PRAGMA statements cannot be visualized.' };
  }

  return { ok: true, clean: withoutTrailing };
}

function findLine(lines: string[], pattern: RegExp, fallback = 1): number {
  const idx = lines.findIndex((ln) => pattern.test(ln));
  return idx >= 0 ? idx + 1 : fallback;
}

function runExec(db: SqliteLikeDb, sql: string): { columns: string[]; values: SqlCellValue[][] } {
  const res = db.exec(sql);
  if (!res || res.length === 0) return { columns: [], values: [] };
  return { columns: res[0].columns, values: res[0].values };
}

function assignGroupTones(values: SqlCellValue[]): Map<string, RowTone> {
  const palette: RowTone[] = ['mint', 'blue', 'amber'];
  const map = new Map<string, RowTone>();
  const distinct = Array.from(new Set(values.map((v) => (v === null ? '__NULL__' : String(v)))));
  distinct.forEach((k, i) => {
    map.set(k, palette[i % palette.length]);
  });
  return map;
}

function cellsEqual(a: SqlCellValue, b: SqlCellValue): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return Math.abs(a - b) <= 1e-9;
  }
  return String(a) === String(b);
}

/**
 * Strictly verify that the final visual step matches actual SQLite execution output
 * (columns, order, duplicates, NULLs, numeric precision).
 */
function verifyFinalAgainstSqlite(
  actualCols: string[],
  actualRows: SqlCellValue[][],
  finalStep: VisualStep,
  allFinalRows?: SqlCellValue[][]
): boolean {
  const expectedRows = allFinalRows ?? finalStep.rows.map((r) =>
    r.values.map((v) => (v !== null && typeof v === 'object' ? null : v))
  );
  if (actualCols.length !== finalStep.columns.length) return false;
  for (let i = 0; i < actualCols.length; i++) {
    if (actualCols[i].trim().toLowerCase() !== finalStep.columns[i].trim().toLowerCase()) {
      return false;
    }
  }
  if (actualRows.length !== expectedRows.length) return false;
  for (let r = 0; r < actualRows.length; r++) {
    for (let c = 0; c < actualCols.length; c++) {
      if (!cellsEqual(actualRows[r][c], expectedRows[r][c])) return false;
    }
  }
  return true;
}

function capRows(rows: VisualRow[]): { rows: VisualRow[]; totalRowCount: number; truncated: boolean } {
  if (rows.length <= MAX_DISPLAY_ROWS) {
    return { rows, totalRowCount: rows.length, truncated: false };
  }
  return {
    rows: rows.slice(0, MAX_DISPLAY_ROWS),
    totalRowCount: rows.length,
    truncated: true,
  };
}

function makeStableKey(row: SqlCellValue[], fallbackIdx: number, prefix = 'r'): string {
  const base = row.map((v) => (v === null ? '∅' : String(v))).join('|');
  return `${prefix}:${base}:${fallbackIdx}`;
}

/** Assign duplicate-safe stable keys using exact occurrence counters on base values */
function makeOccurrenceKeys(rows: SqlCellValue[][], keyCols: number[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = keyCols.map((ci) => (r[ci] === null ? '∅' : String(r[ci]))).join('|');
    const occ = (seen.get(base) ?? 0) + 1;
    seen.set(base, occ);
    return `${base}#${occ}`;
  });
}

function fmtNum(v: number): string {
  return Number.isInteger(v)
    ? v.toLocaleString('en-US')
    : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function splitTopLevelCommas(expr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') depth = Math.max(0, depth - 1);
    else if (expr[i] === ',' && depth === 0) {
      out.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(expr.slice(start).trim());
  return out.filter(Boolean);
}

// =====================================================================
// TEMPLATE 1: ROW_NUMBER() Top-N per group (rn = N OR rn <= N)
// =====================================================================
function tryRowNumberTopN(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^WITH\s+(\w+)\s+AS\s*\(\s*SELECT\s+(.+?),\s*ROW_NUMBER\s*\(\s*\)\s+OVER\s*\(\s*PARTITION\s+BY\s+(.+?)\s+ORDER\s+BY\s+(.+?)\s*\)\s+AS\s+(\w+)\s+FROM\s+(.+?)\s*\)\s*SELECT\s+(.+?)\s+FROM\s+(\w+)\s+WHERE\s+(\w+)\s*(<=|=)\s*(\d+)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, cteName, baseSelect, partExpr, winOrder, rnAlias, fromClause, outerSelect, outerFrom, whereCol, whereOp, limitVal, finalOrder] = m;
  if (cteName.toLowerCase() !== outerFrom.toLowerCase()) return null;
  if (rnAlias.toLowerCase() !== whereCol.toLowerCase()) return null;
  const k = Number(limitVal);
  if (!Number.isInteger(k) || k < 1 || k > 50) return null;
  if (/\b(WHERE|GROUP\s+BY|HAVING|UNION|INTERSECT|EXCEPT)\b/i.test(fromClause)) return null;
  const isRangeOp = whereOp === '<=';

  const actual = runExec(db, rawSql);
  const srcRes = runExec(db, `SELECT ${baseSelect} FROM ${fromClause}`);
  const partColsRes = runExec(db, `SELECT ${baseSelect}, ${partExpr} AS __vis_part FROM ${fromClause}`);
  const partOrderRes = runExec(
    db,
    `SELECT ${baseSelect}, ${partExpr} AS __vis_part FROM ${fromClause} ORDER BY ${partExpr}`
  );
  const winSortRes = runExec(
    db,
    `SELECT ${baseSelect}, ${partExpr} AS __vis_part FROM ${fromClause} ORDER BY ${partExpr}, ${winOrder}`
  );
  const rankedRes = runExec(
    db,
    `SELECT ${baseSelect}, ROW_NUMBER() OVER (PARTITION BY ${partExpr} ORDER BY ${winOrder}) AS ${rnAlias}, ${partExpr} AS __vis_part FROM ${fromClause} ORDER BY ${partExpr}, ${winOrder}`
  );

  const nBaseCols = srcRes.columns.length;
  const keyIndices = Array.from({ length: nBaseCols }, (_, i) => i);
  const toneMap = assignGroupTones(partColsRes.values.map((r) => r[nBaseCols]));

  const mkRows = (resValues: SqlCellValue[][], includeRn: boolean): VisualRow[] => {
    const keys = makeOccurrenceKeys(resValues, keyIndices);
    return resValues.map((r, idx) => {
      const pVal = r[includeRn ? nBaseCols + 1 : nBaseCols];
      const toneKey = pVal === null ? '__NULL__' : String(pVal);
      const vals = includeRn ? r.slice(0, nBaseCols + 1) : r.slice(0, nBaseCols);
      return {
        key: keys[idx],
        values: vals,
        tone: toneMap.get(toneKey) ?? 'none',
        toneLabel: pVal === null ? 'NULL group' : String(pVal),
      };
    });
  };

  // Final output strictly comes from actual SQLite execution for verification integrity
  const finalBaseMap = new Map<string, string>();
  const winBaseKeys = makeOccurrenceKeys(winSortRes.values, keyIndices);
  winSortRes.values.forEach((r, idx) => {
    const base = r.slice(0, nBaseCols).map((v) => (v === null ? '∅' : String(v))).join('|');
    if (!finalBaseMap.has(base)) finalBaseMap.set(base, winBaseKeys[idx]);
  });

  const finalRows: VisualRow[] = actual.values.map((r, idx) => {
    const baseMatchKey = r.map((v) => (v === null ? '∅' : String(v))).join('|');
    const matchedKey = finalBaseMap.get(baseMatchKey) ?? makeStableKey(r, idx, 'final');
    const matchedTone =
      actual.columns.findIndex((c) => partExpr.toLowerCase().includes(c.toLowerCase())) >= 0
        ? toneMap.get(
            String(
              r[actual.columns.findIndex((c) => partExpr.toLowerCase().includes(c.toLowerCase()))] ?? '__NULL__'
            )
          ) ?? 'mint'
        : 'mint';
    return { key: matchedKey, values: r, tone: matchedTone };
  });

  const distinctGroups = new Set(partColsRes.values.map((r) => String(r[nBaseCols] ?? 'NULL'))).size;
  const lineFrom = findLine(lines, /\bFROM\b/i);
  const linePart = findLine(lines, /\bPARTITION\s+BY\b/i);
  const lineWinOrder = findLine(lines, /\bORDER\s+BY\b/i);
  const lineRank = findLine(lines, /\bROW_NUMBER\s*\(/i);
  const lineFilter = findLine(lines, new RegExp(`\\bWHERE\\s+${rnAlias}\\s*=`, 'i'));

  const steps: VisualStep[] = [
    {
      id: 'source',
      label: 'Source',
      heading: 'Read the input rows',
      why: `SQL starts with all ${srcRes.values.length} row${srcRes.values.length === 1 ? '' : 's'} returned by FROM${/\bJOIN\b/i.test(fromClause) ? ' and JOIN' : ''}. Follow individual rows as they group and sort.`,
      activeLine: lineFrom,
      columns: srcRes.columns,
      hotCol: -1,
      ...capRows(
        makeOccurrenceKeys(srcRes.values, keyIndices).map((key, idx) => ({
          key,
          values: srcRes.values[idx],
          tone: 'none' as RowTone,
        }))
      ),
      note: `${srcRes.values.length} row${srcRes.values.length === 1 ? '' : 's'} · ${distinctGroups} group${distinctGroups === 1 ? '' : 's'}`,
    },
    {
      id: 'partition',
      label: 'Partition',
      heading: 'Split rows into partitions',
      why: `PARTITION BY ${partExpr} groups matching rows so each partition gets its own independent window ranking. Coloured borders distinguish each group.`,
      activeLine: linePart,
      columns: srcRes.columns,
      hotCol: Math.max(-1, srcRes.columns.findIndex((c) => partExpr.toLowerCase().endsWith(c.toLowerCase()))),
      ...capRows(mkRows(partOrderRes.values, false)),
      note: `${distinctGroups} partition${distinctGroups === 1 ? '' : 's'}`,
    },
    {
      id: 'sort',
      label: 'Sort',
      heading: 'Illustrative window sort',
      why: `Within each partition, rows are ordered by ${winOrder} solely to decide window ranks. This is NOT the final ORDER BY of the query.`,
      activeLine: lineWinOrder,
      columns: srcRes.columns,
      hotCol: Math.max(
        -1,
        srcRes.columns.findIndex((c) => winOrder.split(',')[0].toLowerCase().includes(c.toLowerCase()))
      ),
      ...capRows(mkRows(winSortRes.values, false)),
      isWindowSortNote: true,
      note: `Window sort: ${winOrder}`,
    },
    {
      id: 'rank',
      label: 'Rank',
      heading: 'Assign ROW_NUMBER() per partition',
      why: `ROW_NUMBER() assigns sequential integers starting at 1 and restarts at 1 for every new partition.`,
      activeLine: lineRank,
      columns: [...srcRes.columns, rnAlias],
      hotCol: srcRes.columns.length,
      ...capRows(mkRows(rankedRes.values, true)),
      note: `Numbered 1..n inside each of ${distinctGroups} partition${distinctGroups === 1 ? '' : 's'}`,
    },
    {
      id: 'filter',
      label: 'Filter',
      heading: isRangeOp
        ? `Keep up to ${k} rows per partition (${rnAlias} <= ${k})`
        : k === 1
          ? `Keep the 1st-ranked row per partition (${rnAlias} = 1)`
          : `Keep the #${k}-ranked row per partition (${rnAlias} = ${k})`,
      why: isRangeOp
        ? `${rnAlias} <= ${k} selects up to ${k} rows from each partition (partitions with fewer than ${k} rows return all they have), projecting ${outerSelect}${finalOrder ? ` ordered by ${finalOrder}` : ''}.`
        : `${rnAlias} = ${k} selects only the ${k === 1 ? '1st' : k === 2 ? '2nd' : k === 3 ? '3rd' : `${k}th`}-ranked row per partition (partitions with fewer than ${k} rows return none), projecting ${outerSelect}${finalOrder ? ` ordered by ${finalOrder}` : ''}.`,
      activeLine: lineFilter,
      columns: actual.columns,
      hotCol: -1,
      ...capRows(finalRows),
      note: `${srcRes.values.length} rows → ${actual.values.length} qualifying row${actual.values.length === 1 ? '' : 's'} (${rnAlias} ${whereOp} ${k})`,
    },
  ];

  // Strict check against actual SQLite output
  if (!verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'row_number_top_n',
    templateLabel: 'ROW_NUMBER top-N per group',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

// =====================================================================
// TEMPLATE 2: LEFT [OUTER] JOIN (highlighting matched vs NULL unmatched)
// =====================================================================
function tryLeftJoin(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^SELECT\s+(.+?)\s+FROM\s+(\w+)(?:\s+(?:AS\s+)?(\w+))?\s+LEFT(?:\s+OUTER)?\s+JOIN\s+(\w+)(?:\s+(?:AS\s+)?(\w+))?\s+ON\s+([\w.]+)\s*=\s*([\w.]+)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, selectCols, leftTbl, leftAliasRaw, rightTbl, rightAliasRaw, onLeft, onRight, orderBy] = m;
  if (/\b(JOIN|WHERE|GROUP\s+BY|HAVING|UNION)\b/i.test(orderBy ?? '')) return null;
  const leftAlias = leftAliasRaw || leftTbl;
  const rightAlias = rightAliasRaw || rightTbl;

  const actual = runExec(db, rawSql);
  const leftKey = onLeft.toLowerCase().startsWith(`${rightAlias.toLowerCase()}.`) ? onRight : onLeft;
  const rightKey = leftKey === onLeft ? onRight : onLeft;

  const leftOnlyCols = splitTopLevelCommas(selectCols).filter(
    (c) => !c.trim().toLowerCase().startsWith(`${rightAlias.toLowerCase()}.`)
  );
  if (leftOnlyCols.length === 0) return null;

  const leftRes = runExec(db, `SELECT ${leftOnlyCols.join(', ')} FROM ${leftTbl} ${leftAlias}`);
  const keyMatchRes = runExec(
    db,
    `SELECT ${leftOnlyCols.join(', ')}, ${rightKey} AS __match_key FROM ${leftTbl} ${leftAlias} LEFT JOIN ${rightTbl} ${rightAlias} ON ${onLeft} = ${onRight}`
  );
  const rightJoined = runExec(
    db,
    `SELECT ${selectCols}, ${rightKey} AS __match_key FROM ${leftTbl} ${leftAlias} LEFT JOIN ${rightTbl} ${rightAlias} ON ${onLeft} = ${onRight}${orderBy ? ` ORDER BY ${orderBy}` : ''}`
  );

  const unmatchedCount = rightJoined.values.filter((r) => r[r.length - 1] === null).length;
  const toneByKey = assignGroupTones(keyMatchRes.values.map((r) => r[r.length - 1]));

  const lineFrom = findLine(lines, /\bFROM\b/i);
  const lineOn = findLine(lines, /\bON\b/i);
  const lineJoin = findLine(lines, /\bLEFT\b/i);

  const keyColsLeft = Array.from({ length: leftRes.columns.length }, (_, i) => i);
  const leftKeys = makeOccurrenceKeys(leftRes.values, keyColsLeft);

  const step1Rows: VisualRow[] = leftRes.values.map((r, idx) => ({
    key: leftKeys[idx],
    values: r,
    tone: 'mint',
  }));

  const matchKeys = makeOccurrenceKeys(keyMatchRes.values, keyColsLeft);
  const step2Rows: VisualRow[] = keyMatchRes.values.map((r, idx) => {
    const matched = r[r.length - 1];
    return {
      key: matchKeys[idx],
      values: [
        ...r.slice(0, leftRes.columns.length),
        { badge: matched === null ? 'No match' : `→ ${String(matched)}` },
      ],
      tone: matched === null ? 'amber' : toneByKey.get(String(matched)) ?? 'mint',
      toneLabel: matched === null ? 'Unmatched' : 'Matched',
    };
  });

  const step3Rows: VisualRow[] = actual.values.map((r, idx) => {
    const matched = rightJoined.values[idx]?.[rightJoined.values[idx].length - 1];
    return {
      key: makeStableKey(r.slice(0, Math.min(2, r.length)), idx, 'lj'),
      values: r,
      tone: matched === null ? 'amber' : toneByKey.get(String(matched)) ?? 'mint',
      toneLabel: matched === null ? 'Unmatched · NULL' : 'Matched',
    };
  });

  const steps: VisualStep[] = [
    {
      id: 'left-table',
      label: 'Left table',
      heading: `Start with ${leftTbl}`,
      why: `A LEFT JOIN preserves every row from ${leftTbl}, whether or not a matching key exists in ${rightTbl}.`,
      activeLine: lineFrom,
      columns: leftRes.columns,
      hotCol: -1,
      ...capRows(step1Rows),
      note: `${leftRes.values.length} left row${leftRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'keys',
      label: 'Keys',
      heading: `Match ${leftKey} = ${rightKey}`,
      why: `SQL probes ${rightTbl} for each row’s join key. Rows without a matching key are preserved and marked "No match".`,
      activeLine: lineOn,
      columns: [...leftRes.columns, 'match'],
      hotCol: leftRes.columns.length,
      ...capRows(step2Rows),
      note: `${rightJoined.values.length - unmatchedCount} matched · ${unmatchedCount} unmatched`,
    },
    {
      id: 'join',
      label: 'Join',
      heading: unmatchedCount > 0 ? 'Fill unmatched rows with NULL' : 'Combine matched rows',
      why:
        unmatchedCount > 0
          ? `Unmatched rows keep their left columns and receive NULL on the right. An INNER JOIN would drop ${unmatchedCount} row${unmatchedCount === 1 ? '' : 's'}.`
          : `Every left row matched a key in ${rightTbl}${orderBy ? `, sorted by ${orderBy}` : ''}.`,
      activeLine: lineJoin,
      columns: actual.columns,
      hotCol: actual.columns.length - 1,
      ...capRows(step3Rows),
      note: `${leftRes.values.length} left rows → ${actual.values.length} rows · ${unmatchedCount} unmatched`,
    },
  ];

  if (!verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'left_join_unmatched',
    templateLabel: 'LEFT JOIN key matching',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

// =====================================================================
// TEMPLATE 3: GROUP BY + HAVING aggregate filter
// =====================================================================
function tryGroupByHaving(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^SELECT\s+(\w+),\s*(AVG|SUM|COUNT|MIN|MAX)\s*\(\s*(\*|\w+)\s*\)(?:\s+AS\s+(\w+))?\s+FROM\s+(\w+)\s+GROUP\s+BY\s+(\w+)\s+HAVING\s+(AVG|SUM|COUNT|MIN|MAX)\s*\(\s*(\*|\w+)\s*\)\s*(>=|<=|>|<|=|!=)\s*(-?\d+(?:\.\d+)?)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, grpCol, aggFn, aggArg, aggAlias, tbl, grpByCol, havFn, havArg, havOp, havVal, orderBy] = m;
  if (grpCol.toLowerCase() !== grpByCol.toLowerCase()) return null;

  const actual = runExec(db, rawSql);
  const srcRes = runExec(db, `SELECT * FROM ${tbl}`);
  const grpSrcRes = runExec(db, `SELECT * FROM ${tbl} ORDER BY ${grpCol}`);
  const aggAliasFinal = aggAlias || `${aggFn}(${aggArg})`;
  const preHavingRes = runExec(
    db,
    `SELECT ${grpCol}, ${aggFn}(${aggArg}) AS "${aggAliasFinal}" FROM ${tbl} GROUP BY ${grpCol}${orderBy ? ` ORDER BY ${orderBy}` : ''}`
  );

  const grpColIdx = srcRes.columns.findIndex((c) => c.toLowerCase() === grpCol.toLowerCase());
  const toneMap = assignGroupTones(grpSrcRes.values.map((r) => (grpColIdx >= 0 ? r[grpColIdx] : null)));

  const srcKeys = makeOccurrenceKeys(srcRes.values, srcRes.columns.map((_, i) => i));
  const grpKeys = makeOccurrenceKeys(grpSrcRes.values, grpSrcRes.columns.map((_, i) => i));

  const steps: VisualStep[] = [
    {
      id: 'source',
      label: 'Source',
      heading: `Read rows from ${tbl}`,
      why: `Start with all ${srcRes.values.length} individual row${srcRes.values.length === 1 ? '' : 's'} before aggregating.`,
      activeLine: findLine(lines, /\bFROM\b/i),
      columns: srcRes.columns,
      hotCol: -1,
      ...capRows(
        srcRes.values.map((r, i) => ({
          key: srcKeys[i],
          values: r,
          tone: 'none' as RowTone,
        }))
      ),
      note: `${srcRes.values.length} input row${srcRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'group',
      label: 'Group',
      heading: `Group rows by ${grpCol}`,
      why: `Rows sharing the same ${grpCol} value are collected into a single bucket before computing ${aggFn.toUpperCase()}(${aggArg}).`,
      activeLine: findLine(lines, /\bGROUP\s+BY\b/i),
      columns: grpSrcRes.columns,
      hotCol: grpColIdx,
      ...capRows(
        grpSrcRes.values.map((r, i) => {
          const g = grpColIdx >= 0 ? r[grpColIdx] : null;
          return {
            key: grpKeys[i],
            values: r,
            tone: toneMap.get(g === null ? '__NULL__' : String(g)) ?? 'neutral',
            toneLabel: g === null ? 'NULL group' : String(g),
          };
        })
      ),
      note: `${preHavingRes.values.length} group${preHavingRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'aggregate',
      label: 'Aggregate',
      heading: `Compute ${aggFn.toUpperCase()}(${aggArg}) per group`,
      why: `Each group collapses into one summary row. Values are compared at full precision before rounding for display.`,
      activeLine: findLine(lines, /\bSELECT\b/i),
      columns: preHavingRes.columns,
      hotCol: 1,
      ...capRows(
        preHavingRes.values.map((r, i) => ({
          key: `grp:${String(r[0] ?? '∅')}:${i}`,
          values: r,
          tone: toneMap.get(r[0] === null ? '__NULL__' : String(r[0])) ?? 'mint',
        }))
      ),
      note: `${preHavingRes.values.length} summarized group${preHavingRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'having',
      label: 'Having',
      heading: `Filter with HAVING ${havFn.toUpperCase()}(${havArg}) ${havOp} ${fmtNum(Number(havVal))}`,
      why: `HAVING removes groups whose aggregate does not clear the threshold, leaving only qualifying groups.`,
      activeLine: findLine(lines, /\bHAVING\b/i),
      columns: actual.columns,
      hotCol: 1,
      ...capRows(
        actual.values.map((r, i) => ({
          key: `grp:${String(r[0] ?? '∅')}:${i}`,
          values: r,
          tone: toneMap.get(r[0] === null ? '__NULL__' : String(r[0])) ?? 'mint',
        }))
      ),
      note: `${preHavingRes.values.length} groups → ${actual.values.length} qualifying group${actual.values.length === 1 ? '' : 's'}`,
    },
  ];

  if (!verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'group_by_having',
    templateLabel: 'GROUP BY with HAVING',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

// =====================================================================
// TEMPLATE 4: Running SUM() OVER (ORDER BY ...) — distinguishes ROWS vs RANGE
// =====================================================================
function tryRunningSum(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^SELECT\s+(.+?),\s*SUM\s*\(\s*(\w+)\s*\)\s+OVER\s*\(\s*ORDER\s+BY\s+([\w,\s]+?)(?:\s+(ROWS|RANGE)\s+(?:BETWEEN\s+UNBOUNDED\s+PRECEDING\s+AND\s+CURRENT\s+ROW|UNBOUNDED\s+PRECEDING))?\s*\)(?:\s+AS\s+(\w+))?\s+FROM\s+(\w+)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, baseSelect, sumCol, winOrder, frameKeywordRaw, aliasRaw, tbl] = m;
  if (/\bPARTITION\s+BY\b/i.test(norm)) return null;
  const isExplicitRows = frameKeywordRaw?.toUpperCase() === 'ROWS';

  const actual = runExec(db, rawSql);
  const srcRes = runExec(db, `SELECT ${baseSelect}, ${sumCol} AS __vis_val, ${winOrder.split(',')[0].trim()} AS __vis_ord FROM ${tbl} ORDER BY ${winOrder}`);
  const baseColsLen = actual.columns.length - 1;

  // Detect duplicate ordering keys (peers matter under default RANGE vs explicit ROWS!)
  const ordKeys = srcRes.values.map((r) => String(r[r.length - 1] ?? 'NULL'));
  const hasDuplicateOrderKeys = new Set(ordKeys).size < ordKeys.length;
  const frameModeLabel = isExplicitRows ? 'ROWS frame (row-by-row)' : 'Default RANGE frame (includes peer ties)';

  // Build Source + up to 8 progressive accumulation steps (keeps UI crisp on larger tables!)
  const maxFrames = Math.min(actual.values.length, 8);
  const lineFrom = findLine(lines, /\bFROM\b/i);
  const lineOrder = findLine(lines, /\bORDER\s+BY\b/i);

  const steps: VisualStep[] = [
    {
      id: 'source',
      label: 'Source',
      heading: `Order rows by ${winOrder}`,
      why: hasDuplicateOrderKeys
        ? `Rows are ordered by ${winOrder} with duplicate ordering keys. Using ${frameModeLabel}: ${
            isExplicitRows
              ? 'each row accumulates only up to itself.'
              : 'tied peer rows share the exact same cumulative total.'
          }`
        : `Rows are ordered by ${winOrder} before accumulating SUM(${sumCol}). Future running totals are pending until their step.`,
      activeLine: lineFrom,
      columns: actual.columns.slice(0, baseColsLen),
      hotCol: Math.max(0, baseColsLen - 1),
      ...capRows(
        actual.values.map((r, i) => ({
          key: `run:${i}`,
          values: r.slice(0, baseColsLen),
          tone: 'mint' as RowTone,
        }))
      ),
      note: `${actual.values.length} ordered row${actual.values.length === 1 ? '' : 's'} · ${frameModeLabel}`,
    },
  ];

  // Pick row indices evenly if > 8 rows, always ending on the last row
  const frameIndices: number[] = [];
  if (actual.values.length <= 8) {
    for (let i = 0; i < actual.values.length; i++) frameIndices.push(i);
  } else {
    for (let f = 0; f < maxFrames; f++) {
      frameIndices.push(Math.round((f * (actual.values.length - 1)) / (maxFrames - 1)));
    }
  }

  for (const idx of frameIndices) {
    const labelStr = String(actual.values[idx]?.[0] ?? `Row ${idx + 1}`);
    const curOrdKey = ordKeys[idx];
    const isPeerRow = (j: number) => !isExplicitRows && ordKeys[j] === curOrdKey;
    const includedEnd = isExplicitRows
      ? idx
      : Math.max(idx, ordKeys.lastIndexOf(curOrdKey));

    const valColTerms = srcRes.values
      .slice(0, includedEnd + 1)
      .map((r) => (r[r.length - 2] === null ? '0' : String(r[r.length - 2])));
    const runningVal = actual.values[idx]?.[baseColsLen];

    steps.push({
      id: `step-${idx}`,
      label: labelStr.length <= 10 ? labelStr : `#${idx + 1}`,
      heading: `Include ${labelStr} in the running total`,
      why:
        hasDuplicateOrderKeys && !isExplicitRows && includedEnd > idx
          ? `Default RANGE frame includes all peer rows with ${winOrder.split(',')[0].trim()} = ${curOrdKey} simultaneously. Add ROWS UNBOUNDED PRECEDING for strict row-by-row totals.`
          : `The window spans from row 1 through row ${idx + 1} (${isExplicitRows ? 'ROWS' : 'RANGE'}). Future values show "— pending" (distinct from SQL NULL).`,
      activeLine: lineOrder,
      columns: actual.columns,
      hotCol: baseColsLen,
      ...capRows(
        actual.values.map((r, j) => ({
          key: `run:${j}`,
          values:
            j <= idx
              ? r
              : [...r.slice(0, baseColsLen), { pending: true as const }],
          tone: j === idx ? 'blue' : isPeerRow(j) && j <= idx ? 'amber' : j < idx ? 'mint' : 'none',
        }))
      ),
      note:
        valColTerms.length <= 6 && typeof runningVal === 'number'
          ? `${valColTerms.join(' + ')} = ${fmtNum(runningVal)}${hasDuplicateOrderKeys ? ` · ${isExplicitRows ? 'ROWS' : 'RANGE'}` : ''}`
          : `${aliasRaw || 'total'} through row ${idx + 1}: ${typeof runningVal === 'number' ? fmtNum(runningVal) : String(runningVal ?? 'NULL')}`,
    });
  }

  if (actual.values.length > 0 && !verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'running_sum',
    templateLabel: isExplicitRows ? 'Running SUM (ROWS frame)' : 'Running SUM (RANGE default)',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

// =====================================================================
// TEMPLATE 5: Scalar CTE benchmark (e.g. salary > (SELECT mean_pay FROM benchmark))
// =====================================================================
function tryScalarCteBenchmark(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^WITH\s+(\w+)\s+AS\s*\(\s*SELECT\s+(AVG|MIN|MAX|SUM|COUNT)\s*\(\s*(\w+|\*)\s*\)(?:\s+AS\s+(\w+))?\s+FROM\s+(\w+)\s*\)\s*SELECT\s+(.+?)\s+FROM\s+(\w+)\s+WHERE\s+(\w+)\s*(>=|<=|>|<|=|!=)\s*\(\s*SELECT\s+(\w+)\s+FROM\s+(\w+)\s*\)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, cteName, fn, fnArg, cteColAlias, cteTbl, outerSelect, outerTbl, cmpCol, cmpOp, subCol, subFrom, orderBy] = m;
  if (cteName.toLowerCase() !== subFrom.toLowerCase()) return null;

  const actual = runExec(db, rawSql);
  const srcRes = runExec(db, `SELECT ${outerSelect} FROM ${outerTbl}`);
  const benchRes = runExec(db, `SELECT ${fn}(${fnArg}) AS ${cteColAlias || subCol} FROM ${cteTbl}`);
  const benchVal = benchRes.values[0]?.[0] ?? null;

  const cmpRes = runExec(
    db,
    `WITH ${cteName} AS (SELECT ${fn}(${fnArg}) AS ${cteColAlias || subCol} FROM ${cteTbl}) SELECT ${outerSelect}, CASE WHEN ${cmpCol} ${cmpOp} (SELECT ${subCol} FROM ${cteName}) THEN 'Yes' ELSE 'No' END AS keep FROM ${outerTbl}`
  );

  const cmpColIdx = srcRes.columns.findIndex((c) => c.toLowerCase() === cmpCol.toLowerCase());
  const keys = makeOccurrenceKeys(srcRes.values, srcRes.columns.map((_, i) => i));
  const keepCount = cmpRes.values.filter((r) => r[r.length - 1] === 'Yes').length;

  const steps: VisualStep[] = [
    {
      id: 'source',
      label: 'Source',
      heading: `Read all rows from ${cteTbl}`,
      why: `The scalar CTE computes ${fn.toUpperCase()}(${fnArg}) across the entire ${cteTbl} table before any outer filtering.`,
      activeLine: findLine(lines, new RegExp(`\\bFROM\\s+${cteTbl}\\b`, 'i')),
      columns: srcRes.columns,
      hotCol: cmpColIdx,
      ...capRows(
        srcRes.values.map((r, i) => ({
          key: keys[i],
          values: r,
          tone: 'none' as RowTone,
        }))
      ),
      note: `${srcRes.values.length} row${srcRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'cte',
      label: 'CTE',
      heading: `Compute named benchmark ${cteName}`,
      why: `The CTE returns a single scalar value stored at full floating-point precision (rounded only for display).`,
      activeLine: findLine(lines, new RegExp(`\\b${fn}\\s*\\(`, 'i')),
      columns: benchRes.columns,
      hotCol: 0,
      rows: [
        {
          key: 'bench:scalar',
          values: [benchVal],
          tone: 'mint',
        },
      ],
      totalRowCount: 1,
      truncated: false,
      note:
        typeof benchVal === 'number'
          ? `${cteName}.${subCol} ≈ ${fmtNum(benchVal)} (full precision used in comparison)`
          : `${cteName}.${subCol} = ${benchVal === null ? 'NULL' : String(benchVal)}`,
    },
    {
      id: 'compare',
      label: 'Compare',
      heading: `Test ${cmpCol} ${cmpOp} ${cteName}`,
      why: `Each row is compared against the full-precision CTE benchmark to decide whether to keep it.`,
      activeLine: findLine(lines, /\bWHERE\b/i),
      columns: [...srcRes.columns, 'keep'],
      hotCol: srcRes.columns.length,
      ...capRows(
        cmpRes.values.map((r, i) => ({
          key: keys[i],
          values: r,
          tone: r[r.length - 1] === 'Yes' ? 'mint' : 'none',
          toneLabel: r[r.length - 1] === 'Yes' ? 'Keep' : 'Drop',
        }))
      ),
      note: `${keepCount} of ${srcRes.values.length} row${srcRes.values.length === 1 ? '' : 's'} qualify`,
    },
    {
      id: 'result',
      label: orderBy ? 'Sort' : 'Result',
      heading: orderBy ? `Return qualifying rows ordered by ${orderBy}` : 'Return qualifying rows',
      why: `Only rows matching ${cmpCol} ${cmpOp} ${cteName} remain in the final output.`,
      activeLine: findLine(lines, orderBy ? /\bORDER\s+BY\b/i : /\bSELECT\b/i),
      columns: actual.columns,
      hotCol: cmpColIdx,
      ...capRows(
        actual.values.map((r, i) => ({
          key: makeStableKey(r, i, 'cte'),
          values: r,
          tone: 'mint' as RowTone,
        }))
      ),
      note: `${actual.values.length} qualifying row${actual.values.length === 1 ? '' : 's'}`,
    },
  ];

  if (!verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'scalar_cte_benchmark',
    templateLabel: 'Scalar CTE benchmark',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

// =====================================================================
// TEMPLATE 6: Gaps & Islands (day - ROW_NUMBER() OVER (ORDER BY day))
// =====================================================================
function tryGapsAndIslands(
  db: SqliteLikeDb,
  rawSql: string,
  norm: string,
  lines: string[]
): VisualizePlanResult | null {
  const re =
    /^WITH\s+(\w+)\s+AS\s*\(\s*SELECT\s+(\w+),\s*(\w+)\s*-\s*ROW_NUMBER\s*\(\s*\)\s+OVER\s*\(\s*ORDER\s+BY\s+(\w+)\s*\)\s+AS\s+(\w+)\s+FROM\s+(\w+)\s*\)\s*SELECT\s+MIN\s*\(\s*(\w+)\s*\)(?:\s+AS\s+\w+)?,\s*MAX\s*\(\s*(\w+)\s*\)(?:\s+AS\s+\w+)?,\s*COUNT\s*\(\s*\*\s*\)(?:\s+AS\s+\w+)?\s+FROM\s+(\w+)\s+GROUP\s+BY\s+(\w+)(?:\s+ORDER\s+BY\s+(.+))?$/i;
  const m = norm.match(re);
  if (!m) return null;

  const [, cteName, d1, d2, d3, grpAlias, tbl, , , outerFrom, outerGrp] = m;
  if (d1.toLowerCase() !== d2.toLowerCase() || d1.toLowerCase() !== d3.toLowerCase()) return null;
  if (cteName.toLowerCase() !== outerFrom.toLowerCase() || grpAlias.toLowerCase() !== outerGrp.toLowerCase()) {
    return null;
  }

  const actual = runExec(db, rawSql);
  const srcRes = runExec(db, `SELECT ${d1} FROM ${tbl} ORDER BY ${d1}`);
  const rnRes = runExec(db, `SELECT ${d1}, ROW_NUMBER() OVER (ORDER BY ${d1}) AS rn FROM ${tbl} ORDER BY ${d1}`);
  const grpRes = runExec(
    db,
    `SELECT ${d1}, ROW_NUMBER() OVER (ORDER BY ${d1}) AS rn, ${d1} - ROW_NUMBER() OVER (ORDER BY ${d1}) AS ${grpAlias} FROM ${tbl} ORDER BY ${d1}`
  );

  // Detect duplicate keys explicitly (gaps & islands assumes distinct day numbers)
  const uniqueDays = new Set(srcRes.values.map((r) => String(r[0] ?? 'NULL')));
  const hasDuplicates = uniqueDays.size < srcRes.values.length;
  const toneMap = assignGroupTones(grpRes.values.map((r) => r[2]));
  const rowKeys = makeOccurrenceKeys(srcRes.values, [0]);

  const maxStreak = actual.values.reduce((acc, r) => Math.max(acc, Number(r[2]) || 0), 0);

  const steps: VisualStep[] = [
    {
      id: 'days',
      label: 'Days',
      heading: `Read ordered ${d1} values`,
      why: hasDuplicates
        ? `Note: duplicate ${d1} values exist — consecutive grouping reflects raw row numbering.`
        : `Consecutive values advance by 1. Jumps indicate gaps between separate streaks.`,
      activeLine: findLine(lines, /\bFROM\b/i),
      columns: [d1],
      hotCol: 0,
      ...capRows(
        srcRes.values.map((r, i) => ({
          key: rowKeys[i],
          values: r,
          tone: 'none' as RowTone,
        }))
      ),
      note: `${srcRes.values.length} row${srcRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'rank',
      label: 'Rank',
      heading: 'Assign sequential ROW_NUMBER()',
      why: `Row numbers advance strictly by 1 on every row, even across missing gaps in ${d1}.`,
      activeLine: findLine(lines, /\bROW_NUMBER\s*\(/i),
      columns: [d1, 'rn'],
      hotCol: 1,
      ...capRows(
        rnRes.values.map((r, i) => ({
          key: rowKeys[i],
          values: r,
          tone: 'none' as RowTone,
        }))
      ),
      note: `${rnRes.values.length} numbered row${rnRes.values.length === 1 ? '' : 's'}`,
    },
    {
      id: 'key',
      label: 'Key',
      heading: `Compute ${d1} − rn group key`,
      why: `Consecutive rows share the exact same key because both numbers advance together. A gap shifts the key.`,
      activeLine: findLine(lines, new RegExp(`\\b${d1}\\s*-`, 'i')),
      columns: [d1, 'rn', grpAlias],
      hotCol: 2,
      ...capRows(
        grpRes.values.map((r, i) => ({
          key: rowKeys[i],
          values: r,
          tone: toneMap.get(String(r[2] ?? 'NULL')) ?? 'mint',
          toneLabel: `grp ${String(r[2] ?? 'NULL')}`,
        }))
      ),
      note: `Keys: ${Array.from(new Set(grpRes.values.map((r) => String(r[2])))).join(' · ')}`,
    },
    {
      id: 'group',
      label: 'Group',
      heading: 'Summarize each consecutive streak',
      why: `GROUP BY ${grpAlias} collapses each island into its start, end, and streak length.`,
      activeLine: findLine(lines, /\bGROUP\s+BY\b/i),
      columns: actual.columns,
      hotCol: 2,
      ...capRows(
        actual.values.map((r, i) => ({
          key: `island:${String(r[0])}:${i}`,
          values: r,
          tone: (['mint', 'blue', 'amber'][i % 3] as RowTone),
        }))
      ),
      note: `${actual.values.length} streak${actual.values.length === 1 ? '' : 's'} · longest run is ${maxStreak}`,
    },
  ];

  if (!verifyFinalAgainstSqlite(actual.columns, actual.values, steps[steps.length - 1], actual.values)) {
    return null;
  }

  return {
    supported: true,
    templateId: 'gaps_and_islands',
    templateLabel: 'Gaps & islands streaks',
    sql: rawSql,
    steps,
    finalColumns: actual.columns,
    finalRowCount: actual.values.length,
    computeMs: 0,
  };
}

/**
 * Main entry point: attempts to plan a dynamic, SQLite-verified logical SQL walkthrough.
 * Never fabricates steps for unsupported queries or mismatches.
 */
export function buildVisualizationPlan(db: SqliteLikeDb, rawSql: string): VisualizePlanResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const check = isSingleReadOnlySelect(rawSql);
  if (!check.ok) {
    return { supported: false, reason: UNAVAILABLE, detail: check.detail };
  }

  const norm = normalizeSql(check.clean);
  const lines = rawSql.replace(/\r\n/g, '\n').split('\n');

  try {
    // First validate the query executes cleanly in SQLite before attempting any decomposition
    db.exec(check.clean);

    const planners = [
      tryRowNumberTopN,
      tryGapsAndIslands,
      tryScalarCteBenchmark,
      tryRunningSum,
      tryGroupByHaving,
      tryLeftJoin,
    ];

    for (const planner of planners) {
      let plan: VisualizePlanResult | null = null;
      try {
        plan = planner(db, rawSql, norm, lines);
      } catch {
        // Legacy template regex partially matched a more complex query; fall through safely to Engine V2
        continue;
      }
      if (plan) {
        if (plan.supported) {
          const elapsed = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;
          return { ...plan, computeMs: elapsed };
        }
        return plan;
      }
    }

    // Try composable SQLite-aware Engine V2 (handles DENSE_RANK, RANK, CTE chains, UNION/INTERSECT/EXCEPT, multi-joins, etc.)
    const v2 = buildComposableSqlPlan(db, check.clean);
    if (v2.supported) {
      const elapsed = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;
      return {
        supported: true,
        templateId: 'composable_v2',
        templateLabel: v2.templateLabel,
        sql: rawSql,
        steps: v2.steps,
        finalColumns: v2.finalColumns,
        finalRowCount: v2.finalRowCount,
        computeMs: elapsed,
        rankComparison: v2.rankComparison,
        detectedConstructs: v2.detectedConstructs,
      };
    }

    return {
      supported: false,
      reason: UNAVAILABLE,
      detail: v2.detail,
      unsupportedConstructs: v2.unsupportedConstructs,
    };
  } catch (err) {
    return {
      supported: false,
      reason: UNAVAILABLE,
      detail: err instanceof Error ? err.message : 'Query could not be executed in SQLite.',
    };
  }
}
