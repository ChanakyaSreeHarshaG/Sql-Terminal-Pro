/**
 * Isolated demo fixture matching Phase-2-Reference/samples.sql exactly.
 * Used ONLY in a separate ephemeral SQLite Database instance for Guided Examples
 * and automated tests — NEVER loaded into or overwriting any practice database.
 */
export const DEMO_FIXTURE_SQL = `
BEGIN TRANSACTION;
CREATE TABLE employees(name,dept,salary);
INSERT INTO "employees" VALUES('Ana','Data',74000);
INSERT INTO "employees" VALUES('Ben','Sales',65000);
INSERT INTO "employees" VALUES('Mia','Data',92000);
INSERT INTO "employees" VALUES('Kai','Sales',81000);
INSERT INTO "employees" VALUES('Jay','Data',68000);
INSERT INTO "employees" VALUES('Zoe','Sales',57000);
CREATE TABLE logins(day);
INSERT INTO "logins" VALUES(1);
INSERT INTO "logins" VALUES(2);
INSERT INTO "logins" VALUES(3);
INSERT INTO "logins" VALUES(6);
INSERT INTO "logins" VALUES(7);
INSERT INTO "logins" VALUES(10);
CREATE TABLE sales(seq,day,revenue);
INSERT INTO "sales" VALUES(1,'Mon',120);
INSERT INTO "sales" VALUES(2,'Tue',80);
INSERT INTO "sales" VALUES(3,'Wed',150);
INSERT INTO "sales" VALUES(4,'Thu',50);
CREATE TABLE staff(name,team_id);
INSERT INTO "staff" VALUES('Ana',10);
INSERT INTO "staff" VALUES('Ben',20);
INSERT INTO "staff" VALUES('Mia',10);
INSERT INTO "staff" VALUES('Kai',30);
CREATE TABLE teams(id,team);
INSERT INTO "teams" VALUES(10,'Data');
INSERT INTO "teams" VALUES(20,'Sales');
-- Isolated teaching table demonstrating ROW_NUMBER vs RANK vs DENSE_RANK ties (NEVER used in grading!)
CREATE TABLE rank_tie_demo(item,price);
INSERT INTO "rank_tie_demo" VALUES('Item A',100);
INSERT INTO "rank_tie_demo" VALUES('Item B',100);
INSERT INTO "rank_tie_demo" VALUES('Item C',90);
INSERT INTO "rank_tie_demo" VALUES('Item D',80);
COMMIT;
`;

export interface GuidedExample {
  id: string;
  shortLabel: string;
  title: string;
  task: string;
  sql: string;
}

export const GUIDED_EXAMPLES: GuidedExample[] = [
  {
    id: 'row-number',
    shortLabel: 'ROW_NUMBER',
    title: 'Highest salary in each department',
    task: 'Find one top earner per department. Break salary ties by name.',
    sql: `WITH ranked AS (
  SELECT name, dept, salary,
    ROW_NUMBER() OVER (
      PARTITION BY dept
      ORDER BY salary DESC, name
    ) AS rn
  FROM employees
)
SELECT name, dept, salary
FROM ranked
WHERE rn = 1
ORDER BY dept;`,
  },
  {
    id: 'left-join',
    shortLabel: 'LEFT JOIN',
    title: 'Match employees to teams',
    task: 'Keep every employee, including those without a matching team.',
    sql: `SELECT e.name, e.team_id, t.team
FROM staff e
LEFT JOIN teams t
  ON e.team_id = t.id
ORDER BY e.name;`,
  },
  {
    id: 'group-by',
    shortLabel: 'GROUP BY',
    title: 'Departments above 70,000',
    task: 'Find departments whose average salary exceeds 70,000.',
    sql: `SELECT dept, AVG(salary) AS avg_pay
FROM employees
GROUP BY dept
HAVING AVG(salary) > 70000
ORDER BY dept;`,
  },
  {
    id: 'running-total',
    shortLabel: 'Running total',
    title: 'Revenue through each day',
    task: 'Accumulate daily revenue in calendar order.',
    sql: `SELECT day, revenue,
  SUM(revenue) OVER (
    ORDER BY seq
    ROWS UNBOUNDED PRECEDING
  ) AS total
FROM sales
ORDER BY seq;`,
  },
  {
    id: 'cte-benchmark',
    shortLabel: 'CTE',
    title: 'Above the company average',
    task: 'Use a named intermediate result to filter employees.',
    sql: `WITH benchmark AS (
  SELECT AVG(salary) AS mean_pay
  FROM employees
)
SELECT name, dept, salary
FROM employees
WHERE salary > (
  SELECT mean_pay FROM benchmark
)
ORDER BY salary DESC;`,
  },
  {
    id: 'gaps-islands',
    shortLabel: 'Gaps & islands',
    title: 'Consecutive login streaks',
    task: 'Find uninterrupted runs of distinct login day numbers.',
    sql: `WITH numbered AS (
  SELECT day, day -
    ROW_NUMBER() OVER (ORDER BY day)
    AS grp
  FROM logins
)
SELECT MIN(day) AS start_day,
  MAX(day) AS end_day, COUNT(*) AS days
FROM numbered
GROUP BY grp
ORDER BY start_day;`,
  },
  {
    id: 'ranking-ties',
    shortLabel: 'Ranking ties',
    title: 'ROW_NUMBER vs RANK vs DENSE_RANK on ties',
    task: 'Isolated teaching example (prices 100, 100, 90, 80) showing how tied prices diverge across the three ranking functions.',
    sql: `SELECT item, price,
  ROW_NUMBER() OVER (ORDER BY price DESC) AS row_num,
  RANK() OVER (ORDER BY price DESC) AS rnk,
  DENSE_RANK() OVER (ORDER BY price DESC) AS dense_rnk
FROM rank_tie_demo
ORDER BY price DESC, item ASC;`,
  },
];
