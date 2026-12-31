import type { SqlQuestion } from '@/data/sqlPracticeData';
import { compareQueryResults, type VerificationDiff } from '@/lib/sqlUtils';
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
    const diff = compareQueryResults(
      actual.columns,
      actual.values,
      expected.columns,
      expected.values,
      question.solutionSql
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
