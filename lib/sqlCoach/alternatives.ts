export interface AlternativeSolution {
  id: string;
  questionId: string;
  approachName: string;
  sql: string;
  explanation: string;
  differences: string;
  edgeCases: string;
}

/**
 * Curated, SQLite-verified alternative solutions for key interview questions.
 * Each alternative is verified directly by unit tests against the real SQLite database
 * so we never present broken or unverified queries.
 * Note: We never claim an approach is "faster" without measured benchmark evidence.
 */
export const ALTERNATIVE_SOLUTIONS: AlternativeSolution[] = [
  {
    id: 'pat-1-1-correlated',
    questionId: 'pat-1-1',
    approachName: 'Correlated subquery',
    sql: `SELECT d.dept_name, e.first_name, e.salary
FROM employees e
JOIN departments d ON e.dept_id = d.dept_id
WHERE e.salary = (
  SELECT MAX(e2.salary)
  FROM employees e2
  WHERE e2.dept_id = e.dept_id
);`,
    explanation:
      'Compares each employee’s salary directly against the maximum salary computed for their own department.',
    differences:
      'No window function or CTE needed. Returns all tied top earners if two employees share the exact max salary.',
    edgeCases:
      'With ties, this returns multiple rows per department whereas ROW_NUMBER() = 1 always returns strictly one row.',
  },
  {
    id: 'pat-1-1-agg-join',
    questionId: 'pat-1-1',
    approachName: 'Aggregate + JOIN',
    sql: `WITH dept_max AS (
  SELECT dept_id, MAX(salary) AS max_sal
  FROM employees
  GROUP BY dept_id
)
SELECT d.dept_name, e.first_name, e.salary
FROM employees e
JOIN dept_max m ON e.dept_id = m.dept_id AND e.salary = m.max_sal
JOIN departments d ON e.dept_id = d.dept_id;`,
    explanation:
      'Pre-computes the max salary per department in a CTE, then joins back to match the employee holding that salary.',
    differences:
      'Works on older SQL dialects that lack window functions. Keeps the grouping step explicit and easy to inspect.',
    edgeCases:
      'Like the correlated subquery, ties produce multiple rows per department unless deduplicated afterwards.',
  },
  {
    id: 'pat-1-2-correlated',
    questionId: 'pat-1-2',
    approachName: 'Correlated distinct count',
    sql: `SELECT c.category_name, p.product_name, p.price
FROM products p
JOIN categories c ON p.category_id = c.category_id
WHERE (
  SELECT COUNT(DISTINCT p2.price)
  FROM products p2
  WHERE p2.category_id = p.category_id
    AND p2.price > p.price
) < 2
ORDER BY c.category_name, p.price DESC;`,
    explanation:
      'Counts how many strictly higher distinct prices exist in the same category. If fewer than 2 exist, the product is in the top 2 price tiers.',
    differences:
      'Directly mirrors DENSE_RANK() <= 2 without requiring window syntax.',
    edgeCases:
      'Handles ties identically to DENSE_RANK(). NULL prices are ignored by > comparison.',
  },
  {
    id: 'pat-1-5-max-join',
    questionId: 'pat-1-5',
    approachName: 'GROUP BY MAX(date) + JOIN',
    sql: `WITH latest AS (
  SELECT customer_id, MAX(order_date) AS max_date
  FROM orders
  GROUP BY customer_id
)
SELECT o.customer_id, o.order_id, o.order_date, o.total_amount
FROM orders o
JOIN latest l
  ON o.customer_id = l.customer_id
  AND o.order_date = l.max_date
ORDER BY o.customer_id;`,
    explanation:
      'Finds the most recent order date per customer first, then joins back to retrieve the matching order details.',
    differences:
      'Uses pure relational aggregation instead of ROW_NUMBER().',
    edgeCases:
      'If a customer placed two orders on the exact same latest date, both rows return (ROW_NUMBER() = 1 returns only one).',
  },
  {
    id: 'pat-2-1-limit-offset',
    questionId: 'pat-2-1',
    approachName: 'DISTINCT + LIMIT / OFFSET',
    sql: `SELECT DISTINCT salary AS second_highest_salary
FROM employees
ORDER BY salary DESC
LIMIT 1 OFFSET 1;`,
    explanation:
      'Deduplicates salaries, sorts descending, skips the single highest value, and returns the second.',
    differences:
      'Concise and readable for simple Nth-distinct queries.',
    edgeCases:
      'Returns zero rows if fewer than 2 distinct salaries exist. Wrapping as a scalar subquery converts empty results to NULL.',
  },
  {
    id: 'pat-4-1-not-exists',
    questionId: 'pat-4-1',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT c.customer_id, c.customer_name, c.country
FROM customers c
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.customer_id = c.customer_id
);`,
    explanation:
      'Keeps each customer row only when no matching order exists for that customer_id.',
    differences:
      'Avoids accidental row multiplication when a customer has many orders and handles NULLs safely.',
    edgeCases:
      'Safer than NOT IN, which returns zero rows if the subquery ever produces a NULL value.',
  },
  {
    id: 'pat-3-1-window-count',
    questionId: 'pat-3-1',
    approachName: 'COUNT(*) OVER + DISTINCT',
    sql: `WITH counted AS (
  SELECT dept_id, COUNT(*) OVER (PARTITION BY dept_id) AS emp_count
  FROM employees
)
SELECT DISTINCT dept_id, emp_count
FROM counted
WHERE emp_count > 3;`,
    explanation:
      'Computes the department headcount on every employee row using a window COUNT(*), then keeps distinct departments with more than 3 employees.',
    differences:
      'Avoids GROUP BY collapse inside the CTE while demonstrating how window counts mirror HAVING thresholds.',
    edgeCases:
      'Uses DISTINCT to collapse repeated department rows back to one row per department.',
  },
];

export function getAlternativesForQuestion(questionId: string): AlternativeSolution[] {
  return ALTERNATIVE_SOLUTIONS.filter((alt) => alt.questionId === questionId);
}
