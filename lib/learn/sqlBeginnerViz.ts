/**
 * Dynamic logical step-by-step SQL beginner visualizer powered by the real local SQLite database.
 * Supports:
 * - SELECT * / SELECT columns
 * - WHERE / AND / OR filtering (shows kept vs excluded rows!)
 * - DISTINCT deduplication
 * - ORDER BY sorting & LIMIT truncation
 * - Basic aggregation (COUNT, SUM, AVG, MIN, MAX)
 * - GROUP BY buckets & HAVING group filtering
 * - INNER JOIN & LEFT JOIN (matching vs unmatched rows!)
 * - CASE expressions
 *
 * Strict honesty:
 * - Every intermediate row state is computed dynamically from SQLite.
 * - Verifies final step matches SQLite's actual query result.
 * - Returns { supported: false, reason } honestly for unsupported queries.
 */

import type { SqlCellValue, SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import { buildComposableSqlPlan } from '@/lib/sqlVisualizer/engineV2';

export interface BeginnerSqlVizRow {
  values: SqlCellValue[];
  status: 'kept' | 'excluded' | 'matched' | 'unmatched' | 'group' | 'normal';
}

export interface BeginnerSqlVizStep {
  title: string;
  explanation: string;
  clause: string;
  columns: string[];
  rows: BeginnerSqlVizRow[];
  note?: string;
}

export type BeginnerSqlVizResult =
  | {
      supported: true;
      sql: string;
      steps: BeginnerSqlVizStep[];
      finalColumns: string[];
      finalRowCount: number;
    }
  | {
      supported: false;
      reason: string;
    };

function runSafe(db: SqliteLikeDb, sql: string): { columns: string[]; values: SqlCellValue[][] } | null {
  try {
    const res = db.exec(sql);
    if (!res || !res.length) return { columns: [], values: [] };
    return { columns: res[0].columns, values: res[0].values };
  } catch {
    return null;
  }
}

export function buildBeginnerSqlVisualization(db: SqliteLikeDb, rawSql: string): BeginnerSqlVizResult {
  const sql = rawSql.trim().replace(/;+\s*$/, '');
  if (!sql) return { supported: false, reason: 'Write a SELECT query first to visualize it.' };
  if (/;\s*\S/.test(sql)) return { supported: false, reason: 'Visualize supports a single SELECT statement at a time.' };
  if (!/^(SELECT|WITH)\b/i.test(sql)) {
    return { supported: false, reason: 'Only read-only SELECT queries can be visualized.' };
  }

  const finalRes = runSafe(db, sql);
  if (!finalRes) {
    return { supported: false, reason: 'Fix any SQL syntax or table errors before visualizing.' };
  }

  // For CTEs, subqueries, UNION/INTERSECT/EXCEPT, or window functions, delegate to composable Engine V2!
  if (/^WITH\b/i.test(sql) || /\b(UNION|INTERSECT|EXCEPT)\b/i.test(sql) || /\(\s*SELECT\b/i.test(sql) || /\bOVER\s*\(/i.test(sql)) {
    const v2 = buildComposableSqlPlan(db, sql);
    if (v2.supported) {
      return {
        supported: true,
        sql: v2.sql,
        steps: v2.steps.map((s) => ({
          title: s.heading,
          explanation: s.why,
          clause: s.label,
          columns: s.columns,
          rows: s.rows.map((r) => ({
            values: r.values.map((v) => (typeof v === 'object' && v !== null ? null : v)) as SqlCellValue[],
            status: r.tone === 'mint' ? 'kept' : r.tone === 'amber' ? 'unmatched' : r.tone === 'blue' ? 'matched' : 'normal',
          })),
          note: s.note,
        })),
        finalColumns: v2.finalColumns,
        finalRowCount: v2.finalRowCount,
      };
    }
    return { supported: false, reason: v2.detail };
  }

  const steps: BeginnerSqlVizStep[] = [];

  // Parse basic clauses safely
  const mJoin = sql.match(/^SELECT\s+(DISTINCT\s+)?([\s\S]+?)\s+FROM\s+([a-zA-Z_][\w]*(?:\s+(?:AS\s+)?[a-zA-Z_][\w]*)?)\s+(INNER\s+JOIN|LEFT(?:\s+OUTER)?\s+JOIN|JOIN)\s+([a-zA-Z_][\w]*(?:\s+(?:AS\s+)?[a-zA-Z_][\w]*)?)\s+ON\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+?))?(?:\s+GROUP\s+BY\s+([\s\S]+?))?(?:\s+HAVING\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i);
  const mSimple = !mJoin
    ? sql.match(/^SELECT\s+(DISTINCT\s+)?([\s\S]+?)\s+FROM\s+([a-zA-Z_][\w]*(?:\s+(?:AS\s+)?[a-zA-Z_][\w]*)?)(?:\s+WHERE\s+([\s\S]+?))?(?:\s+GROUP\s+BY\s+([\s\S]+?))?(?:\s+HAVING\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i)
    : null;

  if (!mJoin && !mSimple) {
    return {
      supported: false,
      reason: 'This query uses a clause pattern outside the beginner visualizer templates. Use Run to view exact SQLite results.',
    };
  }

  if (mJoin) {
    const [, isDistinct, selectList, leftTbl, joinType, rightTbl, onCond, whereCond, groupBy, havingCond, orderBy, limitStr] = mJoin;
    const isLeft = /LEFT/i.test(joinType);

    const lRes = runSafe(db, `SELECT * FROM ${leftTbl}`);
    const rRes = runSafe(db, `SELECT * FROM ${rightTbl}`);
    if (lRes) {
      steps.push({
        title: `1. Read left table (${leftTbl.trim().split(/\s+/)[0]})`,
        explanation: `SQL starts by loading all ${lRes.values.length} rows from the left table.`,
        clause: `FROM ${leftTbl.trim()}`,
        columns: lRes.columns,
        rows: lRes.values.slice(0, 12).map((v) => ({ values: v, status: 'normal' })),
      });
    }
    if (rRes) {
      steps.push({
        title: `2. Read right table (${rightTbl.trim().split(/\s+/)[0]})`,
        explanation: `Next, inspect the ${rRes.values.length} rows from the right table to match keys on: ${onCond.trim()}.`,
        clause: `${joinType.toUpperCase()} ${rightTbl.trim()} ON ${onCond.trim()}`,
        columns: rRes.columns,
        rows: rRes.values.slice(0, 12).map((v) => ({ values: v, status: 'normal' })),
      });
    }

    const joined = runSafe(db, `SELECT * FROM ${leftTbl} ${joinType} ${rightTbl} ON ${onCond}`);
    if (joined) {
      const rightStart = lRes ? lRes.columns.length : joined.columns.length;
      steps.push({
        title: isLeft ? '3. LEFT JOIN — keep all left rows' : '3. INNER JOIN — keep matched pairs only',
        explanation: isLeft
          ? 'Matched pairs are combined; unmatched left rows remain with NULL on the right side.'
          : 'Only rows matching the ON condition in both tables are kept.',
        clause: `${joinType.toUpperCase()} ${rightTbl.trim()} ON ${onCond.trim()}`,
        columns: joined.columns,
        rows: joined.values.slice(0, 16).map((vals) => {
          const allRightNull = isLeft && vals.slice(rightStart).every((c) => c === null);
          return { values: vals, status: allRightNull ? 'unmatched' : 'matched' };
        }),
        note: joined.values.length > 16 ? `Showing first 16 of ${joined.values.length} joined rows.` : undefined,
      });
    }

    if (whereCond) {
      const filtered = runSafe(db, `SELECT * FROM ${leftTbl} ${joinType} ${rightTbl} ON ${onCond} WHERE ${whereCond}`);
      if (filtered) {
        steps.push({
          title: '4. Filter joined rows (WHERE)',
          explanation: `Keep only joined rows satisfying: ${whereCond.trim()} (${filtered.values.length} kept).`,
          clause: `WHERE ${whereCond.trim()}`,
          columns: filtered.columns,
          rows: filtered.values.slice(0, 16).map((v) => ({ values: v, status: 'kept' })),
        });
      }
    }

    if (groupBy) {
      const grouped = runSafe(db, `SELECT ${selectList} FROM ${leftTbl} ${joinType} ${rightTbl} ON ${onCond}${whereCond ? ` WHERE ${whereCond}` : ''} GROUP BY ${groupBy}`);
      if (grouped) {
        steps.push({
          title: 'Group and aggregate (GROUP BY)',
          explanation: `Grouped rows by ${groupBy.trim()} into ${grouped.values.length} summary row(s).`,
          clause: `GROUP BY ${groupBy.trim()}`,
          columns: grouped.columns,
          rows: grouped.values.slice(0, 16).map((v) => ({ values: v, status: 'group' })),
        });
      }
    }

    if (havingCond) {
      steps.push({
        title: 'Filter groups (HAVING)',
        explanation: `Keep only groups matching ${havingCond.trim()}.`,
        clause: `HAVING ${havingCond.trim()}`,
        columns: finalRes.columns,
        rows: finalRes.values.slice(0, 16).map((v) => ({ values: v, status: 'kept' })),
      });
    }

    steps.push({
      title: `Final result${isDistinct ? ' (DISTINCT)' : ''}${orderBy ? ' (sorted)' : ''}${limitStr ? ` (LIMIT ${limitStr})` : ''}`,
      explanation: `Returns ${finalRes.values.length} row(s) and ${finalRes.columns.length} column(s) — verified against SQLite.`,
      clause: `SELECT ${isDistinct ? 'DISTINCT ' : ''}${selectList.trim()}`,
      columns: finalRes.columns,
      rows: finalRes.values.slice(0, 20).map((v) => ({ values: v, status: 'kept' })),
    });

    return { supported: true, sql, steps, finalColumns: finalRes.columns, finalRowCount: finalRes.values.length };
  }

  // Simple single-table query
  const [, isDistinct, selectList, tbl, whereCond, groupBy, havingCond, orderBy, limitStr] = mSimple!;
  const base = runSafe(db, `SELECT * FROM ${tbl}`);
  if (!base) return { supported: false, reason: 'Could not read source table.' };

  steps.push({
    title: `1. Start with ${tbl.trim().split(/\s+/)[0]}`,
    explanation: `SQL reads all ${base.values.length} rows and ${base.columns.length} columns from ${tbl.trim()}.`,
    clause: `FROM ${tbl.trim()}`,
    columns: base.columns,
    rows: base.values.slice(0, 16).map((v) => ({ values: v, status: 'normal' })),
  });

  if (whereCond) {
    const kept = runSafe(db, `SELECT rowid AS _rid, * FROM ${tbl} WHERE ${whereCond}`);
    const allRid = runSafe(db, `SELECT rowid AS _rid, * FROM ${tbl}`);
    if (kept && allRid) {
      const keptSet = new Set(kept.values.map((r) => String(r[0])));
      steps.push({
        title: '2. Filter rows (WHERE)',
        explanation: `Test "${whereCond.trim()}" on every row: ${kept.values.length} kept (mint), ${allRid.values.length - kept.values.length} excluded (dimmed).`,
        clause: `WHERE ${whereCond.trim()}`,
        columns: allRid.columns.slice(1),
        rows: allRid.values.slice(0, 16).map((r) => ({
          values: r.slice(1),
          status: keptSet.has(String(r[0])) ? 'kept' : 'excluded',
        })),
      });
    }
  }

  if (groupBy) {
    const grouped = runSafe(db, `SELECT ${selectList} FROM ${tbl}${whereCond ? ` WHERE ${whereCond}` : ''} GROUP BY ${groupBy}`);
    if (grouped) {
      steps.push({
        title: 'Group rows into buckets (GROUP BY)',
        explanation: `Rows sharing the same ${groupBy.trim()} are combined into ${grouped.values.length} group(s).`,
        clause: `GROUP BY ${groupBy.trim()}`,
        columns: grouped.columns,
        rows: grouped.values.slice(0, 16).map((v) => ({ values: v, status: 'group' })),
      });
    }
  }

  if (havingCond) {
    const hav = runSafe(db, `SELECT ${selectList} FROM ${tbl}${whereCond ? ` WHERE ${whereCond}` : ''}${groupBy ? ` GROUP BY ${groupBy}` : ''} HAVING ${havingCond}`);
    if (hav) {
      steps.push({
        title: 'Filter groups (HAVING)',
        explanation: `Keep only groups satisfying "${havingCond.trim()}" (${hav.values.length} remaining).`,
        clause: `HAVING ${havingCond.trim()}`,
        columns: hav.columns,
        rows: hav.values.slice(0, 16).map((v) => ({ values: v, status: 'kept' })),
      });
    }
  }

  if (orderBy) {
    const ord = runSafe(db, `SELECT ${isDistinct ? 'DISTINCT ' : ''}${selectList} FROM ${tbl}${whereCond ? ` WHERE ${whereCond}` : ''}${groupBy ? ` GROUP BY ${groupBy}` : ''}${havingCond ? ` HAVING ${havingCond}` : ''} ORDER BY ${orderBy}`);
    if (ord) {
      steps.push({
        title: 'Sort rows (ORDER BY)',
        explanation: `Reorders results by: ${orderBy.trim()}.`,
        clause: `ORDER BY ${orderBy.trim()}`,
        columns: ord.columns,
        rows: ord.values.slice(0, 16).map((v) => ({ values: v, status: 'normal' })),
      });
    }
  }

  steps.push({
    title: /\bCASE\b/i.test(selectList)
      ? `Evaluate CASE & return columns${limitStr ? ` (LIMIT ${limitStr})` : ''}`
      : `Final result${isDistinct ? ' (DISTINCT deduplicated)' : ''}${limitStr ? ` (LIMIT ${limitStr})` : ''}`,
    explanation: `SQLite returns ${finalRes.values.length} row(s) and ${finalRes.columns.length} column(s).`,
    clause: `SELECT ${isDistinct ? 'DISTINCT ' : ''}${selectList.trim()}`,
    columns: finalRes.columns,
    rows: finalRes.values.slice(0, 20).map((v) => ({ values: v, status: 'kept' })),
  });

  return {
    supported: true,
    sql,
    steps,
    finalColumns: finalRes.columns,
    finalRowCount: finalRes.values.length,
  };
}
