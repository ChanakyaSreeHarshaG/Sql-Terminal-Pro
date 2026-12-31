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
  {
    id: 'pat-5-1-subquery',
    questionId: 'pat-5-1',
    approachName: 'Correlated manager lookup',
    sql: `SELECT
  e.first_name || ' ' || e.last_name AS employee_name,
  e.salary AS employee_salary,
  (SELECT m.first_name || ' ' || m.last_name FROM employees m WHERE m.emp_id = e.manager_id) AS manager_name,
  (SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id) AS manager_salary,
  e.salary - (SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id) AS salary_above_manager,
  ROUND(((e.salary - (SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id)) * 100.0) / (SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id), 2) AS pct_above_manager
FROM employees e
WHERE (SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id) > 0
  AND e.salary > (
    SELECT m.salary FROM employees m WHERE m.emp_id = e.manager_id
  );`,
    explanation:
      'Looks up each employee’s manager name and salary using scalar subqueries without writing an explicit self JOIN, then derives the gap and percentage premium.',
    differences:
      'Demonstrates the relational equivalence between self joins and correlated scalar lookups.',
    edgeCases:
      'Employees with NULL manager_id or zero manager salary are excluded cleanly.',
  },
  {
    id: 'pat-6-1-correlated-sum',
    questionId: 'pat-6-1',
    approachName: 'Correlated running total',
    sql: `SELECT
  d1.metric_date,
  d1.revenue,
  (
    SELECT SUM(d2.revenue)
    FROM daily_metrics d2
    WHERE d2.metric_date <= d1.metric_date
  ) AS running_revenue
FROM daily_metrics d1
ORDER BY d1.metric_date ASC;`,
    explanation:
      'Sums all revenue rows dated on or before each row’s metric_date using a correlated subquery.',
    differences:
      'Produces the exact same peer semantics as the default RANGE window SUM() OVER (ORDER BY metric_date).',
    edgeCases:
      'Duplicate metric_date rows are summed together in both this query and default RANGE mode.',
  },
  {
    id: 'pat-7-1-self-join-rn',
    questionId: 'pat-7-1',
    approachName: 'ROW_NUMBER() + LEFT JOIN',
    sql: `WITH Ordered AS (
  SELECT
    metric_date,
    revenue,
    ROW_NUMBER() OVER (ORDER BY metric_date) AS rn
  FROM daily_metrics
)
SELECT
  cur.metric_date,
  cur.revenue,
  cur.revenue - prev.revenue AS dod_revenue_change
FROM Ordered cur
LEFT JOIN Ordered prev ON cur.rn = prev.rn + 1
ORDER BY cur.metric_date;`,
    explanation:
      'Assigns sequential row numbers ordered by date, then joins each row to row rn - 1 to compute the day-over-day difference.',
    differences:
      'Replaces LAG() with an explicit relational self join so you can inspect both current and prior rows side by side.',
    edgeCases:
      'LEFT JOIN preserves the first date row with NULL change, matching LAG() behavior.',
  },
  {
    id: 'pat-9-1-filter-clause',
    questionId: 'pat-9-1',
    approachName: 'SQLite FILTER (WHERE ...)',
    sql: `SELECT
  COUNT(*) FILTER (WHERE status = 'Completed') AS completed_orders,
  COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled_orders
FROM orders;`,
    explanation:
      'Uses the SQL-standard aggregate FILTER clause (supported in SQLite 3.30+) instead of CASE WHEN inside COUNT().',
    differences:
      'Reads concisely when computing multiple conditional metrics in one scan.',
    edgeCases:
      'Not available in older MySQL or SQL Server versions, where SUM(CASE WHEN ...) is more portable.',
  },
  {
    id: 'pat-10-1-subquery-filter',
    questionId: 'pat-10-1',
    approachName: 'CTE + WHERE filter',
    sql: `WITH DeptCounts AS (
  SELECT dept_id, COUNT(*) AS employee_count
  FROM employees
  GROUP BY dept_id
)
SELECT dept_id, employee_count
FROM DeptCounts
WHERE employee_count > 3;`,
    explanation:
      'Computes the headcount per department in a CTE first, then filters the aliased aggregate column using WHERE.',
    differences:
      'Avoids repeating COUNT(*) > 3 in HAVING and works identically across all SQL engines.',
    edgeCases:
      'Returns the exact same grouped rows as HAVING COUNT(*) > 3.',
  },
  {
    id: 'pat-11-1-window-total',
    questionId: 'pat-11-1',
    approachName: 'Window SUM(SUM()) OVER ()',
    sql: `SELECT
  dept_id,
  SUM(salary) AS dept_payroll,
  ROUND(100.0 * SUM(salary) / SUM(SUM(salary)) OVER (), 2) AS payroll_pct
FROM employees
GROUP BY dept_id
ORDER BY payroll_pct DESC;`,
    explanation:
      'Computes the grand payroll total directly from the already-grouped department sums using an empty OVER () window.',
    differences:
      'Eliminates the separate scalar subquery scan over the employees table.',
    edgeCases:
      'If a filter is added to WHERE later, the window total automatically reflects the filtered rows—unlike an unfiltered subquery.',
  },
  {
    id: 'pat-13-1-strftime',
    questionId: 'pat-13-1',
    approachName: 'strftime() formatting',
    sql: `SELECT
  strftime('%Y-%m', order_date) AS order_month,
  COUNT(*) AS order_count
FROM orders
GROUP BY order_month
ORDER BY order_month;`,
    explanation:
      'Extracts the YYYY-MM month key using SQLite’s built-in strftime() date formatter instead of string slicing.',
    differences:
      'Clearly expresses date intent and gracefully validates ISO-formatted dates.',
    edgeCases:
      'Returns NULL for malformed date strings instead of silently returning arbitrary characters.',
  },
  {
    id: 'pat-14-1-row-number',
    questionId: 'pat-14-1',
    approachName: 'ROW_NUMBER() = 1',
    sql: `WITH FirstLogin AS (
  SELECT
    user_id,
    login_date AS first_login_date,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date ASC) AS rn
  FROM user_logins
)
SELECT user_id, first_login_date
FROM FirstLogin
WHERE rn = 1
ORDER BY user_id;`,
    explanation:
      'Ranks each user’s logins chronologically and selects only the earliest row per user.',
    differences:
      'Easily extends when you later need extra columns from the first login event (like device or IP).',
    edgeCases:
      'When only the date column itself is needed, MIN(login_date) + GROUP BY is shorter.',
  },
  {
    id: 'pat-15-1-sum-case',
    questionId: 'pat-15-1',
    approachName: 'SUM(CASE WHEN ... 1 ELSE 0 END)',
    sql: `SELECT
  customer_id,
  SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_orders,
  SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_orders
FROM orders
GROUP BY customer_id
ORDER BY customer_id;`,
    explanation:
      'Maps matching statuses to 1 and non-matching statuses to 0, then sums them inside each customer group.',
    differences:
      'Produces explicit 0 instead of NULL even on older SQL engines and documents the boolean count clearly.',
    edgeCases:
      'Be careful never to write COUNT(CASE WHEN ... THEN 1 ELSE 0 END), which would count 0s too!',
  },
  {
    id: 'pat-17-1-inline-subquery',
    questionId: 'pat-17-1',
    approachName: 'Derived table + AVG window',
    sql: `WITH CustSpend AS (
  SELECT customer_id, SUM(total_amount) AS total_spend
  FROM orders
  WHERE status = 'Completed'
  GROUP BY customer_id
),
WithAvg AS (
  SELECT
    customer_id,
    total_spend,
    AVG(total_spend) OVER () AS avg_spend
  FROM CustSpend
)
SELECT c.customer_name, w.total_spend
FROM WithAvg w
JOIN customers c ON w.customer_id = c.customer_id
WHERE w.total_spend > w.avg_spend;`,
    explanation:
      'Attaches the overall average customer spend onto every customer row using AVG() OVER (), then compares directly.',
    differences:
      'Replaces the correlated/scalar subquery reference to CustSpend with a reusable window stage.',
    edgeCases:
      'Because AVG() runs over CustSpend, customers with zero completed orders are excluded from the average.',
  },
  {
    id: 'pat-19-1-count-window',
    questionId: 'pat-19-1',
    approachName: 'Symmetric count difference',
    sql: `WITH Ordered AS (
  SELECT
    salary,
    ROW_NUMBER() OVER (ORDER BY salary ASC, emp_id ASC) AS rn_asc,
    ROW_NUMBER() OVER (ORDER BY salary DESC, emp_id DESC) AS rn_desc
  FROM employees
)
SELECT ROUND(AVG(salary), 2) AS median_salary
FROM Ordered
WHERE ABS(rn_asc - rn_desc) <= 1;`,
    explanation:
      'Numbers salaries forward and backward; the middle row (odd count) or middle pair (even count) always satisfies |rn_asc - rn_desc| <= 1.',
    differences:
      'Avoids integer division math for odd/even midpoints completely.',
    edgeCases:
      'Include a deterministic tiebreaker (emp_id) so duplicate salaries never swap positions between the two orders.',
  },
  {
    id: 'pat-8-1-gaps-islands',
    questionId: 'pat-8-1',
    approachName: 'Gaps & islands (ROW_NUMBER date offset)',
    sql: `WITH DistinctLogins AS (
  SELECT DISTINCT user_id, login_date
  FROM user_logins
),
Grouped AS (
  SELECT
    user_id,
    login_date,
    date(login_date, '-' || ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date) || ' days') AS island_key
  FROM DistinctLogins
)
SELECT DISTINCT user_id
FROM Grouped
GROUP BY user_id, island_key
HAVING COUNT(*) >= 3;`,
    explanation:
      'Subtracts each login’s sequential row number (in days) from the login date. Consecutive calendar days share the exact same island_key.',
    differences:
      'Scales cleanly to any streak length (e.g. 7 or 30 consecutive days) without chaining extra LEAD() columns.',
    edgeCases:
      'Deduplicating user_id + login_date first ensures multiple logins on the same calendar day do not inflate the streak count.',
  },
  {
    id: 'pat-12-1-exists',
    questionId: 'pat-12-1',
    approachName: 'Correlated EXISTS check',
    sql: `WITH DayLogins AS (
  SELECT DISTINCT user_id, login_date
  FROM user_logins
)
SELECT
  ROUND(
    100.0 * SUM(
      CASE WHEN EXISTS (
        SELECT 1
        FROM DayLogins l2
        WHERE l2.user_id = l1.user_id
          AND l2.login_date = date(l1.login_date, '+1 day')
      ) THEN 1 ELSE 0 END
    ) / COUNT(*),
    1
  ) AS day_1_retention_pct
FROM DayLogins l1;`,
    explanation:
      'Checks whether each distinct (user_id, login_date) has a matching row on login_date + 1 day using EXISTS instead of a LEFT JOIN.',
    differences:
      'Guarantees zero row multiplication even if raw login logs contain multiple same-day events.',
    edgeCases:
      'Returns NULL only when the login table is completely empty (division by zero).',
  },
  {
    id: 'pat-16-5-not-exists',
    questionId: 'pat-16-5',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT DISTINCT t1.account_id
FROM transactions t1
WHERE t1.txn_type = 'Deposit'
  AND NOT EXISTS (
    SELECT 1
    FROM transactions t2
    WHERE t2.account_id = t1.account_id
      AND t2.txn_type = 'Withdrawal'
  );`,
    explanation:
      'Selects distinct accounts with a Deposit transaction where no Withdrawal row exists for the same account_id.',
    differences:
      'Replaces EXCEPT with an explicit anti-join predicate—useful when you also want to return non-key columns alongside account_id.',
    edgeCases:
      'Safer than NOT IN if account_id could ever be NULL in the transactions table.',
  },
  {
    id: 'pat-20-1-pre-aggregate',
    questionId: 'pat-20-1',
    approachName: 'Pre-aggregated CTEs',
    sql: `WITH OrdCount AS (
  SELECT customer_id, COUNT(*) AS total_orders
  FROM orders
  GROUP BY customer_id
),
ProdCount AS (
  SELECT o.customer_id, COUNT(DISTINCT oi.product_id) AS distinct_products_bought
  FROM orders o
  JOIN order_items oi ON o.order_id = oi.order_id
  GROUP BY o.customer_id
)
SELECT
  c.customer_id,
  c.customer_name,
  COALESCE(oc.total_orders, 0) AS total_orders,
  COALESCE(pc.distinct_products_bought, 0) AS distinct_products_bought
FROM customers c
LEFT JOIN OrdCount oc ON c.customer_id = oc.customer_id
LEFT JOIN ProdCount pc ON c.customer_id = pc.customer_id
ORDER BY total_orders DESC;`,
    explanation:
      'Aggregates order counts and distinct products separately at customer_id grain before joining back to customers.',
    differences:
      'Eliminates the join fan-out completely—safe even if you later add SUM(total_amount) alongside item metrics.',
    edgeCases:
      'COALESCE(..., 0) guarantees customers who have never ordered report 0 rather than NULL.',
  },
  {
    id: 'pat-1-8-subquery-rank',
    questionId: 'pat-1-8',
    approachName: 'Pre-aggregated CTE + inline subquery filter',
    sql: `WITH ps AS (
  SELECT p.category_id, p.product_name, SUM(oi.quantity) AS total_qty
  FROM products p
  JOIN order_items oi ON p.product_id = oi.product_id
  GROUP BY p.product_id, p.category_id, p.product_name
)
SELECT category_id, product_name, total_qty
FROM (
  SELECT
    category_id,
    product_name,
    total_qty,
    ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY total_qty DESC) AS rn
  FROM ps
) t
WHERE rn <= 2
ORDER BY category_id, total_qty DESC;`,
    explanation:
      'Aggregates quantity sold per product in a CTE, then computes the per-category rank inside a derived table and keeps the top two.',
    differences:
      'Uses one named CTE plus an inline subquery instead of two chained CTEs.',
    edgeCases:
      'ROW_NUMBER() returns at most 2 products per category; if ties must all be included, use DENSE_RANK() instead.',
  },
  {
    id: 'pat-2-7-cte',
    questionId: 'pat-2-7',
    approachName: 'DENSE_RANK() CTE + MAX() NULL fallback',
    sql: `WITH ranked AS (
  SELECT DISTINCT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS dr
  FROM employees
)
SELECT MAX(salary) AS nth_highest_salary
FROM ranked
WHERE dr = 10;`,
    explanation:
      'Assigns dense ranks to distinct salaries and wraps the filtered value in MAX() so SQL returns a single NULL row when fewer than 10 distinct salaries exist.',
    differences:
      'Portable across PostgreSQL, SQL Server, Oracle, and SQLite without relying on OFFSET syntax or scalar subquery edge cases.',
    edgeCases:
      'Returns exactly one row containing NULL when no row satisfies dr = 10.',
  },
  {
    id: 'pat-3-2-subquery',
    questionId: 'pat-3-2',
    approachName: 'Inline derived table + WHERE filter',
    sql: `SELECT country, customer_count
FROM (
  SELECT country, COUNT(*) AS customer_count
  FROM customers
  GROUP BY country
) sub
WHERE customer_count > 1
ORDER BY customer_count DESC;`,
    explanation:
      'Groups customers by country inside a derived table, then filters the aliased count with WHERE in the outer query.',
    differences:
      'Separates the grouping step from the threshold filter without repeating COUNT(*) in HAVING.',
    edgeCases:
      'Produces identical output to GROUP BY country HAVING COUNT(*) > 1.',
  },
  {
    id: 'pat-4-3-not-exists',
    questionId: 'pat-4-3',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT c.customer_id, c.customer_name
FROM customers c
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.customer_id = c.customer_id
);`,
    explanation:
      'Selects customers for whom no matching row exists in orders.',
    differences:
      'Avoids the NULL trap of NOT IN and prevents row multiplication from joins.',
    edgeCases:
      'Even if orders.customer_id contains NULLs, NOT EXISTS still returns unmatched customers accurately.',
  },
  {
    id: 'pat-4-6-not-exists',
    questionId: 'pat-4-6',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT e.emp_id, e.first_name, e.last_name
FROM employees e
WHERE NOT EXISTS (
  SELECT 1
  FROM employees r
  WHERE r.manager_id = e.emp_id
);`,
    explanation:
      'Retains each employee who is not referenced as manager_id by any other employee row.',
    differences:
      'Does not need an explicit manager_id IS NOT NULL guard inside the subquery.',
    edgeCases:
      'Safe against NULL manager_id values at the top of the org chart.',
  },
  {
    id: 'pat-4-7-not-exists',
    questionId: 'pat-4-7',
    approachName: 'NOT EXISTS completed orders check',
    sql: `SELECT c.customer_id, c.customer_name
FROM customers c
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.customer_id = c.customer_id
    AND o.status = 'Completed'
);`,
    explanation:
      'Keeps customers who have no Completed order—covering both customers with zero orders and those with only Cancelled/Pending orders.',
    differences:
      'Filters status inside the EXISTS predicate rather than post-filtering after a LEFT JOIN.',
    edgeCases:
      'Putting status = "Completed" in the outer WHERE of a LEFT JOIN would mistakenly drop customers with no orders at all.',
  },
  {
    id: 'pat-4-8-not-exists',
    questionId: 'pat-4-8',
    approachName: 'NOT EXISTS high earners check',
    sql: `SELECT d.dept_name
FROM departments d
WHERE NOT EXISTS (
  SELECT 1
  FROM employees e
  WHERE e.dept_id = d.dept_id
    AND e.salary > 200000
);`,
    explanation:
      'Returns department names where no employee earns strictly above 200,000.',
    differences:
      'Explicitly correlates on dept_id so departments with zero employees are also retained.',
    edgeCases:
      'Safe even if an employee row has a NULL dept_id.',
  },
  {
    id: 'pat-4-9-not-exists',
    questionId: 'pat-4-9',
    approachName: 'NOT EXISTS withdrawals check',
    sql: `SELECT DISTINCT t.account_id
FROM transactions t
WHERE NOT EXISTS (
  SELECT 1
  FROM transactions w
  WHERE w.account_id = t.account_id
    AND w.txn_type = 'Withdrawal'
);`,
    explanation:
      'Finds distinct accounts that appear in transactions without any Withdrawal row for the same account_id.',
    differences:
      'Replaces NOT IN with a NULL-safe correlated anti-join.',
    edgeCases:
      'Returns zero rows on the default seed if all accounts have withdrawals; verified on the isolated secondary validation fixture.',
  },
  {
    id: 'pat-13-3-strftime',
    questionId: 'pat-13-3',
    approachName: 'strftime() year grouping',
    sql: `SELECT strftime('%Y', hire_date) AS hire_year, COUNT(*) AS hires
FROM employees
GROUP BY hire_year
ORDER BY hire_year;`,
    explanation:
      'Extracts the four-digit hire year using SQLite strftime() rather than substring slicing.',
    differences:
      'Expresses calendar-year extraction explicitly.',
    edgeCases:
      'Returns NULL for invalid date strings instead of slicing arbitrary text.',
  },
  {
    id: 'pat-18-10-not-exists',
    questionId: 'pat-18-10',
    approachName: 'NOT EXISTS leaf employees',
    sql: `SELECT e.emp_id, e.first_name, e.last_name
FROM employees e
WHERE NOT EXISTS (
  SELECT 1
  FROM employees s
  WHERE s.manager_id = e.emp_id
);`,
    explanation:
      'Identifies leaf nodes in the org hierarchy by selecting employees whom no other employee reports to.',
    differences:
      'Avoids NOT IN NULL pitfalls when top-level employees have manager_id IS NULL.',
    edgeCases:
      'Works reliably even with disconnected hierarchy roots.',
  },
  {
    id: 'pat-20-3-cte-join',
    questionId: 'pat-20-3',
    approachName: 'Pre-aggregated department stats CTE',
    sql: `WITH stats AS (
  SELECT dept_id, COUNT(*) AS emp_count, SUM(salary) AS total_payroll
  FROM employees
  GROUP BY dept_id
)
SELECT d.dept_id, d.dept_name, s.emp_count, s.total_payroll
FROM departments d
JOIN stats s ON d.dept_id = s.dept_id
ORDER BY s.total_payroll DESC;`,
    explanation:
      'Aggregates headcount and payroll once per department before joining department metadata.',
    differences:
      'Keeps department-level aggregates decoupled from dimension attributes.',
    edgeCases:
      'Use LEFT JOIN with COALESCE if departments with zero employees must appear.',
  },
  {
    id: 'pat-20-4-cte-agg',
    questionId: 'pat-20-4',
    approachName: 'Pre-aggregated order_items CTE',
    sql: `WITH qty AS (
  SELECT product_id, SUM(quantity) AS total_units_sold
  FROM order_items
  GROUP BY product_id
)
SELECT p.product_id, p.product_name, p.price, q.total_units_sold
FROM products p
JOIN qty q ON p.product_id = q.product_id
ORDER BY q.total_units_sold DESC;`,
    explanation:
      'Computes total units sold per product inside a CTE prior to joining product price and name.',
    differences:
      'Eliminates needing to list every product attribute in GROUP BY.',
    edgeCases:
      'Prevents price duplication across multi-row order_items joins.',
  },
  {
    id: 'ent-med-12-not-exists',
    questionId: 'ent-med-12',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT e.employee_id, e.first_name, e.last_name
FROM employees e
WHERE NOT EXISTS (
  SELECT 1
  FROM employee_projects ep
  WHERE ep.employee_id = e.employee_id
);`,
    explanation:
      'Selects employees with zero matching assignment rows in employee_projects.',
    differences:
      'NULL-safe alternative to NOT IN.',
    edgeCases:
      'Retains employees accurately even if employee_projects contains NULL employee_id values.',
  },
  {
    id: 'hosp-med-38-not-exists',
    questionId: 'hosp-med-38',
    approachName: 'NOT EXISTS anti-join',
    sql: `SELECT p.patient_id, p.first_name, p.last_name
FROM patients p
WHERE NOT EXISTS (
  SELECT 1
  FROM admissions a
  WHERE a.patient_id = p.patient_id
);`,
    explanation:
      'Returns patients who have no matching record in the admissions table.',
    differences:
      'Safer than NOT IN if admissions.patient_id is nullable.',
    edgeCases:
      'Avoids duplicate rows if a patient has multiple admissions (unlike ungrouped JOINs).',
  },
];

export function getAlternativesForQuestion(questionId: string): AlternativeSolution[] {
  return ALTERNATIVE_SOLUTIONS.filter((alt) => alt.questionId === questionId);
}
