import type { SqlQuestion } from '@/data/sqlPracticeData';
import { compareQueryResults, type VerificationDiff } from '@/lib/sqlUtils';
import { getSqlRequireOrderOverride } from './sqlContractOverrides';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';

/**
 * Isolated secondary validation datasets for canonical questions whose bundled
 * seed databases either return 0 rows (10 questions) or contain order ties that
 * mask reversed ORDER BY mutations (pat-1-8, pat-3-2, pat-20-4).
 *
 * These SQL inserts run strictly inside a disposable, ephemeral in-memory
 * SQLite instance during Practice Check and Interview scoring — the visible
 * practice database is NEVER mutated.
 */
export const SECONDARY_VALIDATION_SQL: Record<string, string> = {
  'hosp-med-19': `
    INSERT INTO patients (patient_id, first_name, last_name, gender, birth_date, city, province_id, allergies, height, weight)
    VALUES (99901, 'Socrates', 'Test', 'M', '1990-01-01', 'Toronto', 'ON', NULL, 175, 72);
  `,
  'pat-3-6': `
    INSERT INTO employees (emp_id, first_name, last_name, email, dept_id, manager_id, salary, hire_date)
    VALUES (991, 'Dup', 'One', 'dup1@x.test', 1, 101, 120000, '2024-01-01'),
           (992, 'Dup', 'Two', 'dup2@x.test', 1, 101, 120000, '2024-01-02');
  `,
  'pat-3-7': `
    INSERT INTO order_items (order_id, product_id, quantity, unit_price)
    VALUES (1001, 501, 1, 10.0), (1002, 501, 2, 10.0);
  `,
  'pat-3-10': `
    INSERT INTO employees (emp_id, first_name, last_name, email, dept_id, manager_id, salary, hire_date)
    VALUES (993, 'Mail', 'A', 'twin@corp.test', 2, 101, 70000, '2024-02-01'),
           (994, 'Mail', 'B', 'twin@corp.test', 2, 101, 71000, '2024-02-02');
  `,
  'pat-4-9': `
    INSERT INTO transactions (txn_id, account_id, txn_date, txn_type, amount)
    VALUES (9901, 99001, '2024-06-01', 'Deposit', 500.0);
  `,
  'pat-8-6': `
    INSERT INTO orders (order_id, customer_id, order_date, status, total_amount)
    VALUES (9990, 1, '2024-07-01', 'Completed', 100.0), (9995, 1, '2024-07-02', 'Completed', 200.0);
  `,
  'pat-12-3': `
    INSERT INTO customers (customer_id, customer_name, email, country, signup_date)
    VALUES (999, 'Cohort Test', 'c999@x.test', 'India', '2024-08-03');
    INSERT INTO orders (order_id, customer_id, order_date, status, total_amount)
    VALUES (9999, 999, '2024-08-19', 'Completed', 150.0);
  `,
  'pat-16-5': `
    INSERT INTO transactions (txn_id, account_id, txn_date, txn_type, amount)
    VALUES (9902, 99002, '2024-09-01', 'Deposit', 800.0);
  `,
  'pat-16-8': `
    INSERT INTO orders (order_id, customer_id, order_date, status, total_amount)
    VALUES (9998, 88888, '2024-10-01', 'Completed', 99.0);
  `,
  'pat-17-10': `
    INSERT INTO user_logins (login_id, user_id, login_date)
    VALUES (9901, 7777, '2024-11-01');
  `,
  // Batch 8.1: Secondary datasets breaking seed-data ties so reversed ORDER BY fails!
  'pat-1-8': `
    INSERT INTO order_items (order_id, product_id, quantity, unit_price)
    VALUES (1001, 201, 5, 3499.0),
           (1002, 202, 2, 2499.0),
           (1003, 203, 9, 2199.0),
           (1004, 205, 4, 1399.0);
  `,
  'pat-3-2': `
    INSERT INTO customers (customer_id, customer_name, email, country, signup_date)
    VALUES (991, 'Sec A', 'seca@x.test', 'India', '2024-05-01'),
           (992, 'Sec B', 'secb@x.test', 'India', '2024-05-02'),
           (993, 'Sec C', 'secc@x.test', 'USA', '2024-05-03');
  `,
  'pat-20-4': `
    INSERT INTO order_items (order_id, product_id, quantity, unit_price)
    VALUES (1001, 201, 7, 3499.0),
           (1002, 202, 3, 2499.0);
  `,
  // Batch 8.3: Mandatory counterexample fixtures from SOZO-Curriculum-Audit.xlsx
  'pat-13-9': `
    INSERT INTO transactions (txn_id, account_id, txn_date, txn_type, amount)
    VALUES (9951, 9001, '2023-10-01', 'Deposit', 9000.0);
  `,
  'pat-1-7': `
    INSERT INTO transactions (txn_id, account_id, txn_date, txn_type, amount)
    VALUES (9952, 9001, '2023-10-05', 'Deposit', 9500.0);
  `,
  'pat-14-10': `
    INSERT INTO transactions (txn_id, account_id, txn_date, txn_type, amount)
    VALUES (9953, 9001, '2023-10-05', 'Deposit', 9500.0);
  `,
  'ent-easy-5': `
    INSERT INTO employees (emp_id, first_name, last_name, email, dept_id, manager_id, salary, hire_date)
    VALUES (995, 'External', 'Contractor', 'other@example.org', 1, 101, 90000, '2024-06-01');
  `,
  'hosp-med-18': `
    INSERT INTO patients (patient_id, first_name, last_name, gender, birth_date, city, province_id, allergies, height, weight)
    VALUES (99911, 'DupName', 'One', 'F', '1992-01-01', 'Toronto', 'ON', NULL, 165, 60),
           (99912, 'DupName', 'Two', 'M', '1993-02-02', 'Toronto', 'ON', NULL, 178, 75);
  `,
  // Batch 8.4: Tie-breaking fixture proving DENSE_RANK (100, 100, 90, 80 -> 3 products)
  // vs ROW_NUMBER (2 products) vs RANK (2 products, skips rank 2)
  'pat-1-2': `
    INSERT INTO categories (category_id, category_name)
    VALUES (99, 'TieCheck Gear');
    INSERT INTO products (product_id, product_name, category_id, price)
    VALUES (9901, 'Apex Alpha', 99, 100.00),
           (9902, 'Apex Beta', 99, 100.00),
           (9903, 'Tier Two Item', 99, 90.00),
           (9904, 'Tier Three Item', 99, 80.00);
  `,
  // Batch 8.5: Mathematically discriminating fixture for pat-17-2 (20% premium over peer avg)
  // Dept 98: 100,000 and 125,000 -> exclusive peer avg for 125,000 is 100,000 (+25% -> QUALIFIES!).
  // Inclusive avg would be 112,500 (20% threshold = 135,000 -> FAILS!).
  // Dept 99: Solo employee (500,000) MUST be excluded (no peers).
  'pat-17-2': `
    INSERT INTO departments (dept_id, dept_name, location)
    VALUES (98, 'PeerTest', 'Remote'),
           (99, 'SoloTest', 'Remote');
    INSERT INTO employees (emp_id, first_name, last_name, email, salary, dept_id, manager_id, hire_date)
    VALUES (981, 'SoloLead', 'Only', 'solo@x.test', 500000, 99, NULL, '2024-01-01'),
           (982, 'PeerBase', 'A', 'p1@x.test', 100000, 98, NULL, '2024-01-01'),
           (983, 'PeerHigh', 'B', 'p2@x.test', 125000, 98, 982, '2024-01-02');
  `,
};

/**
 * Isolated secondary validation fixtures for SQL Learn (Batch 8.3 — Phase 31.1).
 * Executed strictly inside a disposable in-memory SQLite instance during Learn Check;
 * the visible learner database is NEVER mutated.
 */
export const LEARN_SQL_SECONDARY_FIXTURES: Record<string, string> = {
  'learn-sql-064': `
    INSERT INTO orders (order_id, employee_id, customer_name, category, amount, order_date, status)
    VALUES (901, 1, 'Boundary Buyer', 'Other', 25000, '2026-02-01', 'Completed'),
           (902, 1, 'Low Buyer', 'Supplies', 12000, '2026-02-02', 'Completed');
  `,
  'learn-sql-079': `
    UPDATE employees SET department = 'UnknownDept' WHERE employee_id = 1;
  `,
};

export type EphemeralDbModule = {
  Database: new () => SqliteLikeDb & {
    run: (sql: string) => void;
    prepare?: (sql: string) => { getColumnNames: () => string[]; free: () => void };
    close?: () => void;
  };
};

function readColumns(
  db: { exec: (sql: string) => { columns: string[]; values: (string | number | null)[][] }[]; prepare?: (sql: string) => { getColumnNames: () => string[]; free: () => void } },
  sql: string
): { columns: string[]; values: (string | number | null)[][] } {
  const res = db.exec(sql);
  if (res && res.length > 0) return { columns: res[0].columns, values: res[0].values };
  if (typeof db.prepare === 'function') {
    try {
      const stmt = db.prepare(sql);
      const cols = stmt.getColumnNames();
      stmt.free();
      return { columns: cols, values: [] };
    } catch {
      return { columns: [], values: [] };
    }
  }
  return { columns: [], values: [] };
}

/**
 * Re-verify a query against an isolated non-empty validation fixture when the
 * primary seed dataset returns 0 rows. Never modifies the visible database.
 */
export function verifyAgainstSecondaryFixture(
  sqlModule: EphemeralDbModule | null | undefined,
  baseInitSql: string | undefined,
  question: SqlQuestion,
  userSql: string
): VerificationDiff | null {
  const fixtureSql = SECONDARY_VALIDATION_SQL[question.id];
  if (!fixtureSql || !sqlModule || !baseInitSql) return null;

  let tmpDb: (SqliteLikeDb & {
    run: (sql: string) => void;
    prepare?: (sql: string) => { getColumnNames: () => string[]; free: () => void };
    close?: () => void;
  }) | null = null;

  try {
    tmpDb = new sqlModule.Database();
    tmpDb.run(baseInitSql);
    tmpDb.run(fixtureSql);

    const expected = readColumns(tmpDb, question.solutionSql);
    const actual = readColumns(tmpDb, userSql);
    const reqOrder = getSqlRequireOrderOverride(question.id);
    const diff = compareQueryResults(
      actual.columns,
      actual.values,
      expected.columns,
      expected.values,
      question.solutionSql,
      typeof reqOrder === 'boolean' ? { requireOrder: reqOrder } : undefined
    );

    if (diff.state === 'correct') return diff;

    return {
      ...diff,
      message:
        actual.values.length === 0 && expected.values.length > 0
          ? `Query returned 0 rows on the hidden validation dataset (expected ${expected.values.length}). Verify your logic rather than returning an empty result.`
          : `Failed hidden validation dataset check: ${diff.message ?? 'Output mismatch.'}`,
    };
  } catch (err) {
    return {
      state: 'error',
      message: err instanceof Error ? err.message : 'Secondary validation execution failed.',
    };
  } finally {
    try {
      tmpDb?.close?.();
    } catch {
      // ignore close errors
    }
  }
}
