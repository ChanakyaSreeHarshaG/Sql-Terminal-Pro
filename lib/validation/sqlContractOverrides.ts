/**
 * Single shared SQL Contract Policy Overrides (Batch 8.5 — Phase 20.3).
 *
 * Shared across Practice Check, Secondary Fixture verification, Interview Scoring,
 * and scripts/qa/verify-sql.mjs so validation rules never drift between surfaces.
 *
 * Every decision for the 55 previously flagged SQL Practice items is explicitly
 * authored based on whether row order, duplicate handling, or tie-breaking is
 * educationally required by the business question — NEVER mechanically copied
 * from the canonical reference SQL.
 */

export interface SqlContractOverride {
  requireOrder: boolean;
  distinctPolicy: 'pk_unique_entity' | 'distinct_values_required' | 'group_unique' | 'scalar_single_value' | 'allow_multiset';
  contractVersion: 'v1' | 'v2';
  rationale: string;
}

export const SQL_CONTRACT_OVERRIDES: Record<string, SqlContractOverride> = {
  // --- Entity / Distinct-related (14 + 1 mixed) ---
  'hosp-med-38': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'patients.patient_id is a PRIMARY KEY; anti-join (LEFT JOIN ... IS NULL or NOT EXISTS) returns one row per never-admitted patient in any order.',
  },
  'hosp-med-40': {
    requireOrder: true,
    distinctPolicy: 'distinct_values_required',
    contractVersion: 'v2',
    rationale: 'Requires the 3 longest DISTINCT diagnosis names ordered by LENGTH(diagnosis) DESC, diagnosis ASC for deterministic last-place tie-breaking.',
  },
  'hosp-hard-52': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'Returns one portal password per distinct admitted patient (patient_id unique); any row order accepted.',
  },
  'ent-med-12': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'employees.employee_id is unique; anti-join returns each unallocated employee once in any order.',
  },
  'pat-2-1': {
    requireOrder: false,
    distinctPolicy: 'scalar_single_value',
    contractVersion: 'v2',
    rationale: 'Returns the single 2nd highest DISTINCT salary value across employees (1 row).',
  },
  'pat-2-6': {
    requireOrder: false,
    distinctPolicy: 'scalar_single_value',
    contractVersion: 'v2',
    rationale: 'Returns the single 2nd largest DISTINCT deposit transaction amount (1 row).',
  },
  'pat-2-8': {
    requireOrder: false,
    distinctPolicy: 'scalar_single_value',
    contractVersion: 'v2',
    rationale: 'Returns the single 2nd highest DISTINCT total_amount among Completed orders (1 row).',
  },
  'pat-3-7': {
    requireOrder: false,
    distinctPolicy: 'distinct_values_required',
    contractVersion: 'v2',
    rationale: 'Counts COUNT(DISTINCT order_id) per product_id (> 1); any row order accepted.',
  },
  'pat-4-3': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'customers.customer_id is unique; anti-join returns each never-ordered customer once in any order.',
  },
  'pat-4-6': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'employees.emp_id is unique; returns each non-manager employee once in any order.',
  },
  'pat-4-7': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'customers.customer_id is unique; returns each customer with zero Completed orders once in any order.',
  },
  'pat-4-9': {
    requireOrder: false,
    distinctPolicy: 'distinct_values_required',
    contractVersion: 'v2',
    rationale: 'Returns each distinct account_id with deposits and zero withdrawals once in any order.',
  },
  'pat-12-3': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'One row per qualifying customer whose first completed order occurred in signup month; any order accepted.',
  },
  'pat-16-6': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'UNION of Active Buyer and Prospect customer sets yields one labeled row per customer_id in any order.',
  },
  'pat-16-10': {
    requireOrder: false,
    distinctPolicy: 'distinct_values_required',
    contractVersion: 'v2',
    rationale: 'INTERSECT returns distinct customer_ids who ordered both Category 1 and Category 2 in any order.',
  },

  // --- Time-series / Sequential Display Order Required (9 items) ---
  'pat-6-2': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: '3-day moving average is a chronological time-series; order by metric_date ASC.' },
  'pat-6-5': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: '3-day rolling sum is a chronological time-series; order by metric_date ASC.' },
  'pat-6-7': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: '7-day rolling revenue average is a chronological time-series; order by metric_date ASC.' },
  'pat-6-9': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Centered 3-day moving average is a chronological time-series; order by metric_date ASC.' },
  'pat-7-1': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Daily LAG revenue change is chronological; order by metric_date ASC.' },
  'pat-7-2': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Daily revenue growth rate is chronological; order by metric_date ASC.' },
  'pat-7-5': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Day-over-day visit diff is chronological; order by metric_date ASC.' },
  'pat-7-8': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Account 9001 transaction LEAD sequence is chronological; order by txn_date ASC, txn_id ASC.' },
  'pat-7-9': { requireOrder: true, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Department hire-date gap sequence; order by dept_id ASC, hire_date ASC.' },

  // --- Unordered Analytical / Aggregation / CTE Results (31 items -> multiset compare!) ---
  'hosp-hard-50': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Grouped by doctor & admission year; outer sort is presentation-only, accept any order.' },
  'ent-med-10': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Direct report count per manager; any row order accepted.' },
  'ent-med-13': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Employee counts per salary tier; any row order accepted.' },
  'ent-hard-15': { requireOrder: false, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Window LEAD computes gap per row; final display order not business-critical.' },
  'ent-hard-19': { requireOrder: false, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Employee share of department payroll; final display order not required.' },
  'ent-hard-20': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Fan-out-safe project headcount & hours; any row order accepted.' },
  'pat-5-5': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'LEFT JOIN across all employees including 0-report ICs with is_manager flag; any row order accepted.' },
  'pat-5-7': { requireOrder: false, distinctPolicy: 'distinct_values_required', contractVersion: 'v2', rationale: 'Unique customer pairs per country (c1.customer_id < c2.customer_id); any order accepted.' },
  'pat-7-3': { requireOrder: false, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Department salary LEAD gap per employee; any display order accepted.' },
  'pat-8-4': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Max consecutive login streak per user; any order accepted.' },
  'pat-8-5': { requireOrder: false, distinctPolicy: 'distinct_values_required', contractVersion: 'v2', rationale: 'Adjacent free cinema seat pairs; any display order accepted.' },
  'pat-8-8': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Login islands per user with streak length; any order accepted.' },
  'pat-11-1': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Department share of company payroll; any order accepted.' },
  'pat-11-3': { requireOrder: false, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Daily signup conversion rate; any row order accepted unless trend requested.' },
  'pat-11-4': { requireOrder: false, distinctPolicy: 'allow_multiset', contractVersion: 'v2', rationale: 'Daily checkout conversion rate; any row order accepted.' },
  'pat-11-6': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'Side-by-side dept_share_pct and company_share_pct per employee; any display order accepted.' },
  'pat-11-8': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Customer spend share within country; any display order accepted.' },
  'pat-11-9': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Category share of total catalog value; any order accepted.' },
  'pat-12-2': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Monthly signup cohort sizes; any order accepted.' },
  'pat-13-3': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Hires count per year; any order accepted.' },
  'pat-13-6': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Hires count per year/quarter; any order accepted.' },
  'pat-15-3': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Pivoted salary tier counts per dept_id; any order accepted.' },
  'pat-18-2': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'Subordinates reporting to Satya Nadella with level; any display order accepted.' },
  'pat-18-3': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'Management tree path per employee; any display order accepted.' },
  'pat-18-4': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'Upward reporting chain from Jeff Dean with step; any display order accepted.' },
  'pat-18-8': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Employee counts per depth level; any order accepted.' },
  'pat-18-10': { requireOrder: false, distinctPolicy: 'pk_unique_entity', contractVersion: 'v2', rationale: 'Leaf-node employees with zero subordinates; any order accepted.' },
  'pat-20-3': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Pre-aggregated dept stats joined with departments; any order accepted.' },
  'pat-20-6': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Pre-aggregated category stats joined with categories; any order accepted.' },
  'pat-20-8': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Pre-aggregated login counts per customer; any order accepted.' },
  'pat-20-9': { requireOrder: false, distinctPolicy: 'group_unique', contractVersion: 'v2', rationale: 'Account transaction counts and net balance; any order accepted.' },

  // --- Explicitly reviewed pat-17-2 (unordered multiset, math-distinguishable 20% premium!) ---
  'pat-17-2': {
    requireOrder: false,
    distinctPolicy: 'pk_unique_entity',
    contractVersion: 'v2',
    rationale: 'Returns emp_id, first_name, salary, dept_id, peer_avg_salary, pct_above_peer_avg for employees earning >= 20% above their OTHER peers; excludes singletons and NULL/non-positive peer averages.',
  },
};

export function getSqlRequireOrderOverride(questionId: string): boolean | undefined {
  return SQL_CONTRACT_OVERRIDES[questionId]?.requireOrder;
}
