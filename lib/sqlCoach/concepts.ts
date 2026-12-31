export interface SqlConcept {
  id: string;
  title: string;
  definition: string;
  whenToUse: string;
  example: string;
  commonMistake: string;
  relatedQuestionIds: string[];
  /** Keywords/pattern numbers that automatically surface this concept for a question */
  matchPatterns: number[];
  matchRegex?: RegExp;
}

export const SQL_CONCEPTS: SqlConcept[] = [
  {
    id: 'partition-by',
    title: 'PARTITION BY',
    definition:
      'Splits the result set into independent logical groups for a window function without collapsing rows like GROUP BY does.',
    whenToUse:
      'Whenever you need per-department ranks, per-customer latest records, or group aggregates alongside individual row details.',
    example: `ROW_NUMBER() OVER (
  PARTITION BY dept_id
  ORDER BY salary DESC
)`,
    commonMistake:
      'Omitting PARTITION BY ranks the entire table as one global group, returning only one top row instead of one per group.',
    relatedQuestionIds: ['pat-1-1', 'pat-1-2', 'pat-1-5'],
    matchPatterns: [1, 7, 14, 19],
    matchRegex: /\bPARTITION\s+BY\b/i,
  },
  {
    id: 'ranking-functions',
    title: 'ROW_NUMBER vs RANK vs DENSE_RANK',
    definition:
      'ROW_NUMBER always assigns unique sequential numbers (1, 2, 3). RANK leaves gaps on ties (1, 1, 3). DENSE_RANK skips no numbers on ties (1, 1, 2).',
    whenToUse:
      'Use ROW_NUMBER for exactly one row per group; use DENSE_RANK for "Nth highest distinct value" or tied podium ranks.',
    example: `-- Salaries: 100, 100, 90
ROW_NUMBER() -> 1, 2, 3
RANK()       -> 1, 1, 3
DENSE_RANK() -> 1, 1, 2`,
    commonMistake:
      'Using ROW_NUMBER() without a tie-breaker column when two rows share the same value can return arbitrary winners.',
    relatedQuestionIds: ['pat-1-1', 'pat-1-2', 'pat-1-6', 'pat-2-1'],
    matchPatterns: [1, 2],
    matchRegex: /\b(ROW_NUMBER|RANK|DENSE_RANK)\s*\(/i,
  },
  {
    id: 'window-frames',
    title: 'Window frames (ROWS vs RANGE)',
    definition:
      'Defines which rows relative to the current row feed a window calculation. RANGE (the SQL default with ORDER BY) groups tied peer values together; ROWS counts physical rows strictly.',
    whenToUse:
      'Use ROWS UNBOUNDED PRECEDING for deterministic row-by-row running totals and ROWS BETWEEN N PRECEDING AND CURRENT ROW for rolling windows.',
    example: `SUM(revenue) OVER (
  ORDER BY order_date
  ROWS UNBOUNDED PRECEDING
)`,
    commonMistake:
      'Leaving off ROWS when ordering keys have duplicates causes tied rows to jump to the same combined total.',
    relatedQuestionIds: ['pat-6-1', 'pat-6-2'],
    matchPatterns: [6],
    matchRegex: /\b(ROWS\s+BETWEEN|UNBOUNDED\s+PRECEDING|RANGE\s+BETWEEN)\b/i,
  },
  {
    id: 'left-join-nulls',
    title: 'LEFT JOIN & unmatched NULLs',
    definition:
      'Returns every row from the left table and fills columns from the right table with NULL when no matching key exists.',
    whenToUse:
      'When preserving unmatched entities (e.g., customers with zero orders) or finding missing relationships with WHERE right.id IS NULL.',
    example: `SELECT c.customer_name
FROM customers c
LEFT JOIN orders o
  ON c.customer_id = o.customer_id
WHERE o.order_id IS NULL;`,
    commonMistake:
      'Filtering on a right-table column in WHERE (e.g., o.status = \'Paid\') silently removes NULL-padded rows, turning the LEFT JOIN into an INNER JOIN.',
    relatedQuestionIds: ['pat-4-1', 'pat-4-2', 'pat-5-1'],
    matchPatterns: [4, 5],
    matchRegex: /\bLEFT\s+(?:OUTER\s+)?JOIN\b/i,
  },
  {
    id: 'having-vs-where',
    title: 'HAVING vs WHERE',
    definition:
      'WHERE filters individual rows before grouping. HAVING filters aggregated groups after GROUP BY has been computed.',
    whenToUse:
      'Put row conditions (e.g., status = \'Completed\') in WHERE and aggregate conditions (e.g., COUNT(*) > 1 or AVG(salary) > 70000) in HAVING.',
    example: `SELECT dept_id, AVG(salary) AS avg_sal
FROM employees
GROUP BY dept_id
HAVING AVG(salary) > 70000;`,
    commonMistake:
      'Putting aggregate functions like COUNT(*) or SUM(amount) directly inside WHERE triggers a SQLite "misuse of aggregate" error.',
    relatedQuestionIds: ['pat-3-1', 'pat-10-1'],
    matchPatterns: [3, 10],
    matchRegex: /\bHAVING\b/i,
  },
  {
    id: 'null-handling',
    title: 'NULL handling',
    definition:
      'NULL means unknown or missing — it never equals anything (not even another NULL). Always test with IS NULL or IS NOT NULL.',
    whenToUse:
      'When checking missing values, computing counts (COUNT(*) vs COUNT(col)), or supplying fallback defaults with COALESCE.',
    example: `SELECT COALESCE(allergies, 'None')
FROM patients
WHERE allergies IS NULL;`,
    commonMistake:
      'Writing WHERE col = NULL or WHERE col != NULL returns zero rows because comparisons against NULL evaluate to UNKNOWN.',
    relatedQuestionIds: ['hosp-easy-2', 'pat-4-1'],
    matchPatterns: [4],
    matchRegex: /\b(IS\s+NULL|IS\s+NOT\s+NULL|COALESCE|IFNULL)\b/i,
  },
  {
    id: 'conditional-agg',
    title: 'Conditional aggregation',
    definition:
      'Places CASE WHEN expressions inside SUM() or COUNT() to compute multiple filtered metrics in a single table pass.',
    whenToUse:
      'When pivoting status counts into columns, computing conversion rates, or comparing segments side by side.',
    example: `SELECT
  SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
  SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled
FROM orders;`,
    commonMistake:
      'Returning 0 inside COUNT(CASE WHEN ... THEN 1 ELSE 0 END) counts the 0s too — omit ELSE (so non-matches become NULL) or use SUM().',
    relatedQuestionIds: ['pat-9-1', 'pat-15-1', 'pat-11-1'],
    matchPatterns: [9, 11, 15],
    matchRegex: /\bCASE\s+WHEN\b/i,
  },
  {
    id: 'gaps-and-islands',
    title: 'Gaps and islands',
    definition:
      'Detects consecutive streaks by subtracting a sequential ROW_NUMBER() from an advancing integer or date value; consecutive items share the exact same constant key.',
    whenToUse:
      'For consecutive login days, active streaks, sequential seat bookings, or contiguous status periods.',
    example: `WITH grp AS (
  SELECT day,
    day - ROW_NUMBER() OVER (ORDER BY day) AS k
  FROM logins
)
SELECT MIN(day), MAX(day), COUNT(*)
FROM grp GROUP BY k;`,
    commonMistake:
      'Duplicate day rows shift ROW_NUMBER() without advancing the day, breaking the constant key — deduplicate with DISTINCT first when needed.',
    relatedQuestionIds: ['pat-8-1', 'pat-8-2'],
    matchPatterns: [8],
    matchRegex: /\bROW_NUMBER\s*\(\s*\)\s+OVER/i,
  },
  {
    id: 'cte-fanout',
    title: 'CTEs & join fan-out',
    definition:
      'Joining one-to-many tables before aggregating multiplies rows and inflates SUM() or COUNT() results. Pre-aggregating inside a CTE keeps grain consistent.',
    whenToUse:
      'Whenever joining multiple child tables or breaking complex logic into readable, verifiable stages.',
    example: `WITH order_totals AS (
  SELECT customer_id, SUM(total_amount) AS spend
  FROM orders GROUP BY customer_id
)
SELECT c.customer_name, ot.spend
FROM customers c
JOIN order_totals ot ON c.customer_id = ot.customer_id;`,
    commonMistake:
      'Joining orders and payments directly and running SUM(orders.total_amount) counts each order once per matching payment.',
    relatedQuestionIds: ['pat-17-1', 'pat-20-1'],
    matchPatterns: [17, 20],
    matchRegex: /\bWITH\b/i,
  },
  {
    id: 'correlated-subqueries',
    title: 'Correlated subqueries & LAG/LEAD',
    definition:
      'A correlated subquery references columns from the outer query row. LAG/LEAD access adjacent rows within a partition without self-joining.',
    whenToUse:
      'Comparing an employee against their own department average or computing day-over-day differences.',
    example: `SELECT day, revenue,
  revenue - LAG(revenue) OVER (ORDER BY day) AS diff
FROM sales;`,
    commonMistake:
      'Referencing outer aliases inside a non-correlated CTE or forgetting PARTITION BY in LAG/LEAD leaks values across separate entities.',
    relatedQuestionIds: ['pat-7-1', 'pat-12-1', 'pat-17-1'],
    matchPatterns: [7, 12, 13, 18],
    matchRegex: /\b(LAG|LEAD|EXISTS|NOT\s+EXISTS)\b/i,
  },
];

export function getRelatedConcepts(category: string, solutionSql: string): SqlConcept[] {
  const patMatch = category.match(/^Pattern\s+(\d+):/i);
  const patNum = patMatch ? Number(patMatch[1]) : null;

  const scored = SQL_CONCEPTS.map((concept) => {
    let score = 0;
    if (patNum !== null && concept.matchPatterns.includes(patNum)) score += 3;
    if (concept.matchRegex && concept.matchRegex.test(solutionSql)) score += 2;
    return { concept, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 3).map((x) => x.concept);
}
