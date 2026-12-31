import type { SqlQuestion } from '@/data/sqlPracticeData';

export interface ProgressiveHints {
  think: string;
  approach: string;
  structure: string;
  source: 'curated' | 'pattern';
}

interface QuestionOverride {
  think: string;
  approach: string;
  structure: string;
}

const QUESTION_OVERRIDES: Record<string, QuestionOverride> = {
  'pat-1-1': {
    think:
      'Think about how you can treat each department as a separate group while keeping individual employee rows.',
    approach:
      'Assign a position to each employee inside their department, starting with the highest salary, then keep only position 1.',
    structure: `WITH ranked AS (
  SELECT ___, ___, ___,
    ROW_NUMBER() OVER (
      PARTITION BY ___
      ORDER BY ___ DESC
    ) AS rn
  FROM ___
  JOIN ___ ON ___ = ___
)
SELECT ___, ___, ___
FROM ranked
WHERE rn = ___;`,
  },
  'pat-1-2': {
    think:
      'When two products share the same top price in a category, decide whether ranks should skip numbers or stay dense (1, 1, 2).',
    approach:
      'Rank products inside each category from highest to lowest price with DENSE_RANK(), then filter the top 2 ranks.',
    structure: `WITH ranked AS (
  SELECT ___, ___, ___,
    DENSE_RANK() OVER (
      PARTITION BY ___
      ORDER BY ___ DESC
    ) AS rnk
  FROM ___
  JOIN ___ ON ___ = ___
)
SELECT ___, ___, ___
FROM ranked
WHERE rnk <= ___;`,
  },
  'pat-1-5': {
    think:
      'Each customer can have many orders over time — you need to isolate the most recent one without losing order details.',
    approach:
      'Partition orders by customer, sort each customer’s orders newest-first, number them with ROW_NUMBER(), and keep row 1.',
    structure: `WITH latest AS (
  SELECT ___, ___, ___, ___,
    ROW_NUMBER() OVER (
      PARTITION BY ___
      ORDER BY ___ DESC
    ) AS rn
  FROM ___
)
SELECT ___, ___, ___, ___
FROM latest
WHERE rn = 1;`,
  },
  'pat-4-1': {
    think:
      'To find entities that have NO matching child record, you must first keep unmatched rows visible instead of dropping them.',
    approach:
      'Use a LEFT JOIN from the parent table to the child table and keep only rows where the child key IS NULL (or use NOT EXISTS).',
    structure: `SELECT c.___, c.___
FROM ___ c
LEFT JOIN ___ o
  ON c.___ = o.___
WHERE o.___ IS NULL;`,
  },
  'pat-8-1': {
    think:
      'If two sequences advance by +1 at the same pace, what happens when you subtract one from the other?',
    approach:
      'Order distinct login dates/days, assign ROW_NUMBER(), subtract it from the advancing day/date to form a constant island key, then group by that key.',
    structure: `WITH numbered AS (
  SELECT ___,
    ___ - ROW_NUMBER() OVER (ORDER BY ___) AS grp
  FROM ___
)
SELECT MIN(___), MAX(___), COUNT(*)
FROM numbered
GROUP BY grp;`,
  },
};

const PATTERN_HINTS: Record<number, { think: string; approach: string }> = {
  1: {
    think: 'Treat each group independently while still keeping individual rows so you can inspect who ranked highest.',
    approach: 'Use a window ranking function (ROW_NUMBER / RANK / DENSE_RANK) partitioned by the group key and filter in an outer query.',
  },
  2: {
    think: 'Distinguish between distinct value positions and raw row positions when duplicate values exist.',
    approach: 'Either deduplicate and sort with LIMIT/OFFSET, or compute DENSE_RANK() in a CTE and filter for rank = N.',
  },
  3: {
    think: 'Duplicates appear when more than one row shares the exact same identifying value or combination.',
    approach: 'Group by the candidate duplicate columns and filter with HAVING COUNT(*) > 1 (or flag rn > 1 with ROW_NUMBER).',
  },
  4: {
    think: 'An INNER JOIN hides missing relationships — you need an approach that retains rows without a match.',
    approach: 'Connect parent to child using LEFT JOIN ... WHERE child.key IS NULL, or filter with NOT EXISTS.',
  },
  5: {
    think: 'Both entities live in the same table, so imagine placing two labeled copies of the table side by side.',
    approach: 'Alias the table twice in a self JOIN and match the foreign key on one alias to the primary key on the other.',
  },
  6: {
    think: 'Running metrics combine the current row with earlier rows without collapsing the table into one summary row.',
    approach: 'Use SUM() or AVG() as a window function with ORDER BY and an explicit ROWS frame when order keys may tie.',
  },
  7: {
    think: 'Instead of self-joining on row offsets, think about looking one row backward or forward within the same partition.',
    approach: 'Use LAG() or LEAD() OVER (PARTITION BY ... ORDER BY ...) and subtract or compare against the current row.',
  },
  8: {
    think: 'Consecutive values increase by 1 together with their row position, so their difference stays constant across each streak.',
    approach: 'Generate ROW_NUMBER() in sequence order, subtract it to create an island key, then aggregate each island with GROUP BY.',
  },
  9: {
    think: 'One scan over the table can tally several conditions side by side without separate subqueries.',
    approach: 'Embed CASE WHEN ... THEN ... END inside SUM() or COUNT() to compute each conditional metric in its own column.',
  },
  10: {
    think: 'Row-level filters run before grouping, whereas threshold checks on totals or counts must wait until after grouping.',
    approach: 'Aggregate with GROUP BY and apply your threshold condition inside HAVING rather than WHERE.',
  },
  11: {
    think: 'In SQLite, dividing two integers truncates decimals unless at least one operand is floating-point.',
    approach: 'Multiply the numerator by 100.0 (or CAST AS REAL) before dividing by the total or window SUM().',
  },
  12: {
    think: 'Anchor each entity to its very first event date before measuring whether it returned in a later period.',
    approach: 'Compute each user’s MIN(event_date) cohort in a CTE, then join back to activity dates to check offsets.',
  },
  13: {
    think: 'Standardize dates to comparable units (like YYYY-MM buckets or julian days) before grouping or subtracting.',
    approach: 'Use SQLite strftime() for bucketing and julianday() for day differences.',
  },
  14: {
    think: 'Think of choosing a single boundary record (earliest or latest) per entity without losing its accompanying columns.',
    approach: 'Partition by entity ordered by timestamp with ROW_NUMBER() = 1, or match against GROUP BY MIN/MAX(timestamp).',
  },
  15: {
    think: 'Turning row categories into columns means aggregating one filtered expression per target column.',
    approach: 'Group by the entity key and write one SUM/COUNT(CASE WHEN category = ... END) column for each pivoted value.',
  },
  16: {
    think: 'Choose the set operator based on whether you want combined rows, overlaps, or differences — and mind duplicate handling.',
    approach: 'Use UNION (deduplicates), UNION ALL (keeps duplicates), INTERSECT (common rows), or EXCEPT (rows only in the first query).',
  },
  17: {
    think: 'Break multi-step reasoning into named intermediate tables so each transformation operates at one clear grain.',
    approach: 'Stage your query with WITH step1 AS (...), step2 AS (...) and join or filter the named results cleanly.',
  },
  18: {
    think: 'Hierarchies of unknown depth require starting at the root node and repeatedly stepping to its direct children.',
    approach: 'Use WITH RECURSIVE: write the anchor SELECT, add UNION ALL, then join the CTE back to the base table on parent_id = id.',
  },
  19: {
    think: 'Percentiles and medians depend on ordered row position within the whole set or each partition.',
    approach: 'Order rows with ROW_NUMBER() / COUNT(*) OVER () or NTILE() to locate the midpoint or target quantile rows.',
  },
  20: {
    think: 'Joining two one-to-many tables before aggregating creates duplicate row combinations that inflate SUM() and COUNT().',
    approach: 'Pre-aggregate each child table to the parent key inside its own CTE before joining the summaries together.',
  },
};

/**
 * Generates a partial SQL skeleton with meaningful `___` blanks directly from
 * the question's structural clauses — NEVER exposes complete answers or column names!
 */
function buildStructureSkeleton(solutionSql: string): string {
  const s = solutionSql.toUpperCase();
  const lines: string[] = [];

  if (/\bWITH\s+RECURSIVE\b/.test(s)) {
    lines.push('WITH RECURSIVE hierarchy AS (');
    lines.push('  SELECT ___, ___ FROM ___ WHERE ___ IS NULL');
    lines.push('  UNION ALL');
    lines.push('  SELECT t.___, t.___ FROM ___ t JOIN hierarchy h ON t.___ = h.___');
    lines.push(')');
    lines.push('SELECT ___ FROM hierarchy;');
    return lines.join('\n');
  }

  if (/\bWITH\b/.test(s)) lines.push('WITH stage AS (');

  const indent = /\bWITH\b/.test(s) ? '  ' : '';
  const fnParts: string[] = [];
  if (/\bROW_NUMBER\s*\(/.test(s)) fnParts.push('ROW_NUMBER() OVER (PARTITION BY ___ ORDER BY ___)');
  else if (/\bDENSE_RANK\s*\(/.test(s)) fnParts.push('DENSE_RANK() OVER (PARTITION BY ___ ORDER BY ___)');
  else if (/\bRANK\s*\(/.test(s)) fnParts.push('RANK() OVER (PARTITION BY ___ ORDER BY ___)');
  else if (/\bLAG\s*\(/.test(s)) fnParts.push('LAG(___) OVER (ORDER BY ___)');
  else if (/\bLEAD\s*\(/.test(s)) fnParts.push('LEAD(___) OVER (ORDER BY ___)');
  else if (/\bSUM\s*\([\s\S]*?\)\s*OVER\b/.test(s)) fnParts.push('SUM(___) OVER (ORDER BY ___ ROWS ___)');
  else if (/\bCASE\s+WHEN\b/.test(s)) fnParts.push('SUM(CASE WHEN ___ THEN ___ ELSE 0 END)');
  else if (/\bCOUNT\s*\(/.test(s)) fnParts.push('COUNT(___)');
  else if (/\bAVG\s*\(/.test(s)) fnParts.push('AVG(___)');
  else if (/\bSUM\s*\(/.test(s)) fnParts.push('SUM(___)');

  lines.push(`${indent}SELECT ___${fnParts.length ? `, ${fnParts[0]}` : ''}`);
  lines.push(`${indent}FROM ___`);
  if (/\bLEFT\s+(?:OUTER\s+)?JOIN\b/.test(s)) lines.push(`${indent}LEFT JOIN ___ ON ___ = ___`);
  else if (/\bJOIN\b/.test(s)) lines.push(`${indent}JOIN ___ ON ___ = ___`);
  if (/\bWHERE\b/.test(s)) lines.push(`${indent}WHERE ___`);
  if (/\bGROUP\s+BY\b/.test(s)) lines.push(`${indent}GROUP BY ___`);
  if (/\bHAVING\b/.test(s)) lines.push(`${indent}HAVING ___`);

  if (/\bWITH\b/.test(s)) {
    lines.push(')');
    lines.push('SELECT ___');
    lines.push('FROM stage');
    if (/WHERE[\s\S]*=\s*1/i.test(s) || /<=\s*\d+/.test(s)) {
      lines.push('WHERE ___ <= ___ -- or = 1');
    }
  }

  if (/\bORDER\s+BY\b/.test(s)) lines.push('ORDER BY ___;');
  else lines[lines.length - 1] += ';';

  return lines.join('\n');
}

/**
 * Returns a tailored 3-level progressive hint (THINK -> APPROACH -> STRUCTURE)
 * guaranteed non-empty for ALL 272 questions across Standard & Interview Patterns tracks.
 */
export function getProgressiveHintsForQuestion(question: SqlQuestion): ProgressiveHints {
  const override = QUESTION_OVERRIDES[question.id];
  if (override) {
    return {
      think: override.think,
      approach: override.approach,
      structure: override.structure,
      source: 'curated',
    };
  }

  const patMatch = question.category.match(/^Pattern\s+(\d+):/i);
  if (patMatch) {
    const pNum = Number(patMatch[1]);
    const patHint = PATTERN_HINTS[pNum];
    if (patHint) {
      return {
        think: patHint.think,
        approach: `${patHint.approach} For "${question.title}", focus on: ${question.hint}`,
        structure: buildStructureSkeleton(question.solutionSql),
        source: 'pattern',
      };
    }
  }

  // Standard track (Hospital / Northwind) tailored guidance derived from question metadata
  const solU = question.solutionSql.toUpperCase();
  const stdThink = /\bGROUP\s+BY\b/.test(solU)
    ? `Identify which column defines each summary group for "${question.title}", and separate row filters from group filters.`
    : /\bJOIN\b/.test(solU)
      ? `Map which tables hold the requested fields for "${question.title}" and trace their shared foreign-key relationship.`
      : /\bIS\s+NULL\b/.test(solU)
        ? `Remember that missing values in SQL represent UNKNOWN and must be tested with IS NULL / IS NOT NULL.`
        : `Read "${question.title}" closely to separate which columns you need to display from the filter condition deciding which rows stay.`;

  return {
    think: stdThink,
    approach: question.hint,
    structure: buildStructureSkeleton(question.solutionSql),
    source: 'pattern',
  };
}
