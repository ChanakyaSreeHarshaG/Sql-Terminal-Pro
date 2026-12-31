/**
 * Zero-dependency, balanced-parenthesis, SQLite-aware SQL parser for Visualization Engine V2.
 * Safely handles single/double quotes, line/block comments, nested subqueries,
 * CTEs (single, multiple, recursive), set operations (UNION/INTERSECT/EXCEPT),
 * multi-JOIN chains, GROUP BY/HAVING, window OVER() clauses, ORDER BY, and LIMIT/OFFSET.
 *
 * NOTE: Used strictly for logical educational decomposition; actual SQL execution
 * always runs the learner's exact untouched SQL in SQLite WebAssembly.
 */

export interface ParsedCte {
  name: string;
  bodySql: string;
  recursive: boolean;
  startLine: number;
}

export interface ParsedJoin {
  type: 'INNER JOIN' | 'LEFT JOIN' | 'RIGHT JOIN' | 'FULL OUTER JOIN' | 'CROSS JOIN' | 'NATURAL JOIN' | 'JOIN';
  rawTarget: string;
  alias: string | null;
  onCond: string | null;
  usingCols: string | null;
  isSubquery: boolean;
  subquerySql: string | null;
}

export interface ParsedWindowExpr {
  fnName: string;
  fullExpr: string;
  partitionBy: string | null;
  orderBy: string | null;
  frameClause: string | null;
}

export interface ParsedSelectCore {
  raw: string;
  distinct: boolean;
  selectList: string;
  selectItems: string[];
  fromRaw: string | null;
  fromTarget: string | null;
  fromAlias: string | null;
  fromIsSubquery: boolean;
  fromSubquerySql: string | null;
  joins: ParsedJoin[];
  whereClause: string | null;
  groupByClause: string | null;
  havingClause: string | null;
  orderByClause: string | null;
  limitClause: string | null;
  offsetClause: string | null;
  windows: ParsedWindowExpr[];
  hasCase: boolean;
  hasCoalesce: boolean;
  hasExists: boolean;
  hasScalarSubquery: boolean;
  hasAggregates: boolean;
}

export interface ParsedSetOp {
  op: 'UNION ALL' | 'UNION' | 'INTERSECT' | 'EXCEPT';
  branches: string[];
}

export interface ParsedQuery {
  cleanSql: string;
  isRecursive: boolean;
  ctes: ParsedCte[];
  mainSql: string;
  setOp: ParsedSetOp | null;
  selectCore: ParsedSelectCore | null;
}

/** Blank out comments & string literals with spaces while preserving indices and newlines */
export function maskSql(sql: string): string {
  const out = sql.split('');
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];
    // Line comment --
    if (ch === '-' && next === '-') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < n && sql[i] !== '\n') {
        out[i] = ' ';
        i++;
      }
      continue;
    }
    // Block comment /* */
    if (ch === '/' && next === '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < n && !(sql[i] === '*' && sql[i + 1] === '/')) {
        if (sql[i] !== '\n') out[i] = ' ';
        i++;
      }
      if (i + 1 < n) {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      }
      continue;
    }
    // Single-quoted string
    if (ch === "'") {
      out[i] = ' ';
      i++;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
        } else if (sql[i] === "'") {
          out[i] = ' ';
          i++;
          break;
        } else {
          if (sql[i] !== '\n') out[i] = ' ';
          i++;
        }
      }
      continue;
    }
    // Double-quoted identifier (preserve chars inside for alias readability? blank to avoid keyword collisions)
    if (ch === '"') {
      out[i] = ' ';
      i++;
      while (i < n) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
        } else if (sql[i] === '"') {
          out[i] = ' ';
          i++;
          break;
        } else {
          if (sql[i] !== '\n') out[i] = ' ';
          i++;
        }
      }
      continue;
    }
    i++;
  }
  return out.join('');
}

/** Find matching closing ')' for '(' at openIdx */
export function findMatchingParen(masked: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < masked.length; i++) {
    if (masked[i] === '(') depth++;
    else if (masked[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Split string on top-level commas (depth 0) */
export function splitTopLevelCommas(raw: string): string[] {
  const masked = maskSql(raw);
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '(') depth++;
    else if (masked[i] === ')') depth = Math.max(0, depth - 1);
    else if (masked[i] === ',' && depth === 0) {
      parts.push(raw.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function lineNumberAt(raw: string, idx: number): number {
  let ln = 1;
  for (let i = 0; i < idx && i < raw.length; i++) {
    if (raw[i] === '\n') ln++;
  }
  return ln;
}

/** Extract leading WITH [RECURSIVE] CTE list and return remaining main query SQL */
function extractCtes(cleanSql: string): { ctes: ParsedCte[]; isRecursive: boolean; mainSql: string } {
  const masked = maskSql(cleanSql);
  const headMatch = masked.match(/^\s*WITH\s+(RECURSIVE\s+)?/i);
  if (!headMatch) return { ctes: [], isRecursive: false, mainSql: cleanSql };

  const isRecursive = Boolean(headMatch[1]);
  const ctes: ParsedCte[] = [];
  let pos = headMatch[0].length;

  while (pos < cleanSql.length) {
    // Skip whitespace
    while (pos < cleanSql.length && /\s/.test(cleanSql[pos])) pos++;
    const nameMatch = masked.slice(pos).match(/^([a-zA-Z_][\w]*)\s*(?:\([^)]*\))?\s+AS\s*\(/i);
    if (!nameMatch) break;

    const cteName = cleanSql.slice(pos, pos + nameMatch[1].length).trim();
    const startLine = lineNumberAt(cleanSql, pos);
    const openParen = pos + nameMatch[0].length - 1;
    const closeParen = findMatchingParen(masked, openParen);
    if (closeParen < 0) break;

    const bodySql = cleanSql.slice(openParen + 1, closeParen).trim();
    ctes.push({ name: cteName, bodySql, recursive: isRecursive && /\bUNION\b/i.test(maskSql(bodySql)), startLine });
    pos = closeParen + 1;

    while (pos < cleanSql.length && /\s/.test(cleanSql[pos])) pos++;
    if (cleanSql[pos] === ',') {
      pos++;
      continue;
    }
    break;
  }

  return {
    ctes,
    isRecursive,
    mainSql: cleanSql.slice(pos).trim(),
  };
}

/** Split query at depth-0 set operations (UNION ALL, UNION, INTERSECT, EXCEPT) */
function extractSetOp(sql: string): ParsedSetOp | null {
  const masked = maskSql(sql);
  const re = /\b(UNION\s+ALL|UNION|INTERSECT|EXCEPT)\b/gi;
  const cuts: { start: number; end: number; op: ParsedSetOp['op'] }[] = [];
  let m: RegExpExecArray | null;

  // Compute paren depth map once
  const depths = new Int32Array(masked.length);
  let d = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '(') d++;
    depths[i] = d;
    if (masked[i] === ')') d = Math.max(0, d - 1);
  }

  while ((m = re.exec(masked)) !== null) {
    if (depths[m.index] === 0) {
      const norm = m[1].replace(/\s+/g, ' ').toUpperCase() as ParsedSetOp['op'];
      cuts.push({ start: m.index, end: m.index + m[0].length, op: norm });
    }
  }
  if (cuts.length === 0) return null;

  const branches: string[] = [];
  let prev = 0;
  for (const c of cuts) {
    branches.push(sql.slice(prev, c.start).trim());
    prev = c.end;
  }
  branches.push(sql.slice(prev).trim());
  return { op: cuts[0].op, branches };
}

/** Find keyword occurrences at depth 0 */
function findTopLevelKeywords(masked: string, pattern: RegExp): { index: number; len: number; match: string }[] {
  const depths = new Int32Array(masked.length);
  let d = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '(') d++;
    depths[i] = d;
    if (masked[i] === ')') d = Math.max(0, d - 1);
  }
  const hits: { index: number; len: number; match: string }[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
  while ((m = re.exec(masked)) !== null) {
    if (depths[m.index] === 0) {
      hits.push({ index: m.index, len: m[0].length, match: m[0] });
    }
  }
  return hits;
}

/** Extract window functions inside a SQL query string */
export function extractWindowExpressions(sql: string): ParsedWindowExpr[] {
  const masked = maskSql(sql);
  const wins: ParsedWindowExpr[] = [];
  const re = /\b(ROW_NUMBER|RANK|DENSE_RANK|LAG|LEAD|NTILE|FIRST_VALUE|LAST_VALUE|SUM|AVG|COUNT|MIN|MAX)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked)) !== null) {
    const fnName = m[1].toUpperCase();
    const openArg = m.index + m[0].length - 1;
    const closeArg = findMatchingParen(masked, openArg);
    if (closeArg < 0) continue;
    const afterArg = masked.slice(closeArg + 1);
    const overMatch = afterArg.match(/^\s*OVER\s*\(/i);
    if (!overMatch) continue;
    const overOpen = closeArg + 1 + overMatch[0].length - 1;
    const overClose = findMatchingParen(masked, overOpen);
    if (overClose < 0) continue;
    const spec = sql.slice(overOpen + 1, overClose).trim();
    const specMasked = maskSql(spec);

    let partitionBy: string | null = null;
    let orderBy: string | null = null;
    let frameClause: string | null = null;

    const pHits = findTopLevelKeywords(specMasked, /\bPARTITION\s+BY\b/i);
    const oHits = findTopLevelKeywords(specMasked, /\bORDER\s+BY\b/i);
    const fHits = findTopLevelKeywords(specMasked, /\b(ROWS|RANGE|GROUPS)\s+BETWEEN\b|\b(ROWS|RANGE|GROUPS)\s+/i);

    const pStart = pHits[0]?.index ?? -1;
    const oStart = oHits[0]?.index ?? -1;
    const fStart = fHits[0]?.index ?? -1;

    if (pStart >= 0) {
      const end = oStart >= 0 ? oStart : fStart >= 0 ? fStart : spec.length;
      partitionBy = spec.slice(pStart + pHits[0].len, end).trim();
    }
    if (oStart >= 0) {
      const end = fStart >= 0 ? fStart : spec.length;
      orderBy = spec.slice(oStart + oHits[0].len, end).trim();
    }
    if (fStart >= 0) {
      frameClause = spec.slice(fStart).trim();
    }

    wins.push({
      fnName,
      fullExpr: sql.slice(m.index, overClose + 1).trim(),
      partitionBy,
      orderBy,
      frameClause,
    });
  }
  return wins;
}

function parseAlias(raw: string): { target: string; alias: string | null; isSubquery: boolean; subquerySql: string | null } {
  const trimmed = raw.trim();
  if (trimmed.startsWith('(')) {
    const masked = maskSql(trimmed);
    const close = findMatchingParen(masked, 0);
    if (close > 0) {
      const sub = trimmed.slice(1, close).trim();
      const rest = trimmed.slice(close + 1).trim();
      const am = rest.match(/^(?:AS\s+)?([a-zA-Z_][\w]*)/i);
      return {
        target: sub,
        alias: am ? am[1] : null,
        isSubquery: /^\s*(SELECT|WITH)\b/i.test(maskSql(sub)),
        subquerySql: /^\s*(SELECT|WITH)\b/i.test(maskSql(sub)) ? sub : null,
      };
    }
  }
  const m = trimmed.match(/^([a-zA-Z_][\w.]*)(?:\s+(?:AS\s+)?([a-zA-Z_][\w]*))?$/i);
  if (m) {
    return { target: m[1], alias: m[2] ?? null, isSubquery: false, subquerySql: null };
  }
  return { target: trimmed, alias: null, isSubquery: false, subquerySql: null };
}

/** Parse a single SELECT statement (no leading WITH, no top-level UNION) */
export function parseSelectCore(rawSql: string): ParsedSelectCore | null {
  const trimmed = rawSql.trim().replace(/;\s*$/, '');
  const masked = maskSql(trimmed);
  const selMatch = masked.match(/^\s*SELECT\s+(DISTINCT\s+)?/i);
  if (!selMatch) return null;

  const distinct = Boolean(selMatch[1]);
  const bodyStart = selMatch[0].length;

  // Locate top-level clause boundaries
  const fromHit = findTopLevelKeywords(masked, /\bFROM\b/i)[0];
  const whereHit = findTopLevelKeywords(masked, /\bWHERE\b/i)[0];
  const groupHit = findTopLevelKeywords(masked, /\bGROUP\s+BY\b/i)[0];
  const havingHit = findTopLevelKeywords(masked, /\bHAVING\b/i)[0];
  const orderHit = findTopLevelKeywords(masked, /\bORDER\s+BY\b/i)[0];
  const limitHit = findTopLevelKeywords(masked, /\bLIMIT\b/i)[0];
  const offsetHit = findTopLevelKeywords(masked, /\bOFFSET\b/i)[0];

  const firstAfterSelect = [fromHit, whereHit, groupHit, havingHit, orderHit, limitHit, offsetHit]
    .filter((h): h is { index: number; len: number; match: string } => Boolean(h) && (h?.index ?? -1) >= bodyStart)
    .sort((a, b) => a.index - b.index)[0];

  const selectList = trimmed.slice(bodyStart, firstAfterSelect ? firstAfterSelect.index : trimmed.length).trim();

  const sliceClause = (hit: { index: number; len: number } | undefined, nextHits: ({ index: number } | undefined)[]) => {
    if (!hit) return null;
    const after = nextHits
      .filter((h): h is { index: number } => Boolean(h) && (h?.index ?? -1) > hit.index)
      .sort((a, b) => a.index - b.index)[0];
    return trimmed.slice(hit.index + hit.len, after ? after.index : trimmed.length).trim();
  };

  const fromSection = sliceClause(fromHit, [whereHit, groupHit, havingHit, orderHit, limitHit, offsetHit]);
  const whereClause = sliceClause(whereHit, [groupHit, havingHit, orderHit, limitHit, offsetHit]);
  const groupByClause = sliceClause(groupHit, [havingHit, orderHit, limitHit, offsetHit]);
  const havingClause = sliceClause(havingHit, [orderHit, limitHit, offsetHit]);
  const orderByClause = sliceClause(orderHit, [limitHit, offsetHit]);
  let limitClause = sliceClause(limitHit, [offsetHit]);
  let offsetClause = sliceClause(offsetHit, []);
  if (limitClause && /\bOFFSET\b/i.test(maskSql(limitClause))) {
    const offM = limitClause.match(/^([\s\S]+?)\s+OFFSET\s+([\s\S]+)$/i);
    if (offM) {
      limitClause = offM[1].trim();
      offsetClause = offM[2].trim();
    }
  }

  // Parse FROM + JOIN chain cleanly at depth 0
  let fromTarget: string | null = null;
  let fromAlias: string | null = null;
  let fromIsSubquery = false;
  let fromSubquerySql: string | null = null;
  const joins: ParsedJoin[] = [];

  if (fromSection) {
    const fmMasked = maskSql(fromSection);
    const joinHits = findTopLevelKeywords(
      fmMasked,
      /\b(INNER\s+JOIN|LEFT\s+OUTER\s+JOIN|LEFT\s+JOIN|RIGHT\s+OUTER\s+JOIN|RIGHT\s+JOIN|FULL\s+OUTER\s+JOIN|FULL\s+JOIN|CROSS\s+JOIN|NATURAL\s+JOIN|JOIN)\b/i
    );
    const baseRaw = fromSection.slice(0, joinHits.length > 0 ? joinHits[0].index : fromSection.length).trim();
    const parsedBase = parseAlias(baseRaw);
    fromTarget = parsedBase.target;
    fromAlias = parsedBase.alias;
    fromIsSubquery = parsedBase.isSubquery;
    fromSubquerySql = parsedBase.subquerySql;

    for (let i = 0; i < joinHits.length; i++) {
      const h = joinHits[i];
      const nextIdx = i + 1 < joinHits.length ? joinHits[i + 1].index : fromSection.length;
      const chunk = fromSection.slice(h.index + h.len, nextIdx).trim();
      const chunkMasked = maskSql(chunk);
      const onHit = findTopLevelKeywords(chunkMasked, /\bON\b/i)[0];
      const usingHit = findTopLevelKeywords(chunkMasked, /\bUSING\s*\(/i)[0];
      const cut = [onHit, usingHit].filter((x): x is NonNullable<typeof x> => Boolean(x)).sort((a, b) => a.index - b.index)[0];
      const targetRaw = chunk.slice(0, cut ? cut.index : chunk.length).trim();
      const onCond = onHit ? chunk.slice(onHit.index + onHit.len).trim() : null;
      const usingCols = usingHit ? chunk.slice(usingHit.index + usingHit.len - 1).trim() : null;
      const pt = parseAlias(targetRaw);
      const rawType = h.match.replace(/\s+/g, ' ').toUpperCase();
      const normType: ParsedJoin['type'] = rawType.startsWith('LEFT')
        ? 'LEFT JOIN'
        : rawType.startsWith('RIGHT')
          ? 'RIGHT JOIN'
          : rawType.startsWith('FULL')
            ? 'FULL OUTER JOIN'
            : rawType.startsWith('CROSS')
              ? 'CROSS JOIN'
              : rawType.startsWith('NATURAL')
                ? 'NATURAL JOIN'
                : rawType.startsWith('INNER')
                  ? 'INNER JOIN'
                  : 'JOIN';
      joins.push({
        type: normType,
        rawTarget: pt.target,
        alias: pt.alias,
        onCond,
        usingCols,
        isSubquery: pt.isSubquery,
        subquerySql: pt.subquerySql,
      });
    }
  }

  return {
    raw: trimmed,
    distinct,
    selectList,
    selectItems: splitTopLevelCommas(selectList),
    fromRaw: fromSection,
    fromTarget,
    fromAlias,
    fromIsSubquery,
    fromSubquerySql,
    joins,
    whereClause,
    groupByClause,
    havingClause,
    orderByClause,
    limitClause,
    offsetClause,
    windows: extractWindowExpressions(trimmed),
    hasCase: /\bCASE\b/i.test(masked),
    hasCoalesce: /\bCOALESCE\b/i.test(masked),
    hasExists: /\bEXISTS\s*\(/i.test(masked),
    hasScalarSubquery: /\(\s*SELECT\b/i.test(masked),
    hasAggregates: /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(masked),
  };
}

/** Parse any single read-only SQLite SELECT / WITH query */
export function parseSqlQuery(rawSql: string): ParsedQuery {
  const cleanSql = rawSql.trim().replace(/;\s*$/, '');
  const { ctes, isRecursive, mainSql } = extractCtes(cleanSql);
  const setOp = extractSetOp(mainSql);
  const selectCore = setOp ? null : parseSelectCore(mainSql);
  return { cleanSql, isRecursive, ctes, mainSql, setOp, selectCore };
}
