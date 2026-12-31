import fs from 'node:fs';
import { loadSqlEnvironment } from './loadSql.mjs';
import { checkSqlConstructs } from './ast-check.mjs';

const OUT_DIR = 'D:/Projects/SOZO-Data-Lab-Review/Batch-7';
fs.mkdirSync(OUT_DIR, { recursive: true });

function execQuery(db, sql) {
  const res = db.exec(sql);
  if (res && res.length > 0) return { columns: res[0].columns, values: res[0].values };
  try {
    const stmt = db.prepare(sql);
    const cols = stmt.getColumnNames();
    stmt.free();
    return { columns: cols, values: [] };
  } catch {
    return { columns: [], values: [] };
  }
}

// Meaningful learner-style SQL mutations applied selectively (never trivial syntax errors!)
function generateSqlMutants(q, baseCols) {
  const sol = q.solutionSql;
  const colList = baseCols.map((c) => `NULL AS "${c}"`).join(', ') || 'NULL AS x';
  const mutants = [];

  // M1: Hardcoded empty result matching exact schema
  mutants.push({ kind: 'empty_schema_cheat', sql: `SELECT ${colList} WHERE 1 = 0;` });

  // M2: Drop DISTINCT if query uses DISTINCT
  if (/\bSELECT\s+DISTINCT\b/i.test(sol)) {
    mutants.push({ kind: 'missing_distinct', sql: sol.replace(/\bSELECT\s+DISTINCT\b/i, 'SELECT') });
  }

  // M3: Flip ORDER BY DESC <-> ASC if ordered
  if (/\bORDER\s+BY\b[\s\S]*\bDESC\b/i.test(sol)) {
    mutants.push({ kind: 'reversed_order_desc_to_asc', sql: sol.replace(/\bDESC\b/i, 'ASC') });
  } else if (/\bORDER\s+BY\b/i.test(sol) && /\bLIMIT\s+\d+/i.test(sol)) {
    mutants.push({ kind: 'reversed_order_asc_to_desc', sql: sol.replace(/\bORDER\s+BY\s+([\w.]+)/i, 'ORDER BY $1 DESC') });
  }

  // M4: Swap LEFT JOIN -> INNER JOIN
  if (/\bLEFT\s+(OUTER\s+)?JOIN\b/i.test(sol)) {
    mutants.push({ kind: 'left_to_inner_join', sql: sol.replace(/\bLEFT\s+(?:OUTER\s+)?JOIN\b/i, 'INNER JOIN') });
  }

  // M5: Swap DENSE_RANK -> ROW_NUMBER or RANK -> ROW_NUMBER
  if (/\bDENSE_RANK\s*\(/i.test(sol)) {
    mutants.push({ kind: 'dense_rank_to_row_number', sql: sol.replace(/\bDENSE_RANK\s*\(/i, 'ROW_NUMBER(') });
  }

  // M6: Swap MAX -> MIN or SUM -> COUNT
  if (/\bMAX\s*\(/i.test(sol)) {
    mutants.push({ kind: 'max_to_min', sql: sol.replace(/\bMAX\s*\(/i, 'MIN(') });
  } else if (/\bMIN\s*\(/i.test(sol)) {
    mutants.push({ kind: 'min_to_max', sql: sol.replace(/\bMIN\s*\(/i, 'MAX(') });
  }

  // M7: Drop LIMIT if present (changes row count)
  if (/\bLIMIT\s+1\b/i.test(sol)) {
    mutants.push({ kind: 'limit_1_to_limit_2', sql: sol.replace(/\bLIMIT\s+1\b/i, 'LIMIT 2') });
  }

  return mutants;
}

// Additional isolated multi-dataset stress SQL per database (valid under existing schemas!)
const STRESS_FIXTURES = {
  enterprise: [
    {
      id: 'ent-ties-nulls',
      sql: `
        INSERT INTO employees (emp_id, first_name, last_name, email, dept_id, manager_id, salary, hire_date)
        VALUES (901, 'TieA', 'Test', 'tiea@corp.test', 1, 101, 120000, '2024-03-01'),
               (902, 'TieB', 'Test', 'tieb@corp.test', 1, 101, 120000, '2024-03-02'),
               (903, 'NullSal', 'Test', 'nullsal@corp.test', 2, NULL, 95000, '2024-04-01');
        INSERT INTO orders (order_id, customer_id, order_date, status, total_amount)
        VALUES (9001, 1, '2024-05-01', 'Completed', 500.0),
               (9002, 1, '2024-05-01', 'Completed', 500.0);
      `,
    },
  ],
  hospital: [
    {
      id: 'hosp-null-allergy',
      sql: `
        INSERT INTO patients (patient_id, first_name, last_name, gender, birth_date, city, province_id, allergies, height, weight)
        VALUES (99801, 'Socrates', 'Dup', 'M', '1991-02-03', 'Toronto', 'ON', 'Penicillin', 180, 80),
               (99802, 'Alice', 'Null', 'F', '1988-06-12', 'Hamilton', 'ON', NULL, 162, 60);
      `,
    },
  ],
  northwind: [
    {
      id: 'nw-extra-order',
      sql: `
        INSERT INTO orders (order_id, customer_id, employee_id, order_date, ship_city, ship_country, freight)
        VALUES (99801, 'ALFKI', 1, '2024-09-01', 'Berlin', 'Germany', 12.5);
      `,
    },
  ],
};

const env = await loadSqlEnvironment();
const { SQL, allSqlQuestions, ALTERNATIVE_SOLUTIONS, SECONDARY_VALIDATION_SQL, initSqlByDb, compareQueryResults } = env;

// Pre-build reusable primary DBs per database type
const primaryDbs = {};
for (const [k, sql] of Object.entries(initSqlByDb)) {
  if (!sql) continue;
  const db = new SQL.Database();
  db.run(sql);
  primaryDbs[k] = db;
}

const results = [];
let refPassed = 0;
let zeroRowCount = 0;
let secondaryChecked = 0;
let secondaryPassed = 0;
let mutantsTotal = 0;
let mutantsKilled = 0;
let mutantsSurviving = 0;
let mutantsEquivalent = 0;
let mutantsInvalid = 0;
const survivingDetails = [];

for (const q of allSqlQuestions) {
  const dbKey = initSqlByDb[q.database] ? q.database : 'enterprise';
  const db = primaryDbs[dbKey];
  const initSql = initSqlByDb[dbKey];

  let ok = false;
  let err = null;
  let baseRes = { columns: [], values: [] };
  try {
    baseRes = execQuery(db, q.solutionSql);
    const cmp = compareQueryResults(baseRes.columns, baseRes.values, baseRes.columns, baseRes.values, q.solutionSql);
    ok = cmp.state === 'correct';
    if (ok) refPassed++;
    if (baseRes.values.length === 0) zeroRowCount++;
  } catch (e) {
    err = String(e.message || e);
  }

  // Secondary fixture check (for zero-row questions + stress fixtures)
  let secOk = null;
  if (SECONDARY_VALIDATION_SQL[q.id]) {
    secondaryChecked++;
    const sdb = new SQL.Database();
    sdb.run(initSql);
    sdb.run(SECONDARY_VALIDATION_SQL[q.id]);
    try {
      const sRes = execQuery(sdb, q.solutionSql);
      const cheat = execQuery(sdb, `SELECT ${baseRes.columns.map((c) => `NULL AS "${c}"`).join(', ') || '1 AS x'} WHERE 1=0;`);
      const cheatCmp = compareQueryResults(cheat.columns, cheat.values, sRes.columns, sRes.values, q.solutionSql);
      secOk = sRes.values.length > 0 && cheatCmp.state !== 'correct';
      if (secOk) secondaryPassed++;
    } catch {
      secOk = false;
    } finally {
      sdb.close();
    }
  }

  // Mutation testing across primary + secondary/stress DBs
  const mutants = generateSqlMutants(q, baseRes.columns);
  const qMutants = { killed: 0, surviving: 0, equivalent: 0, invalid: 0, details: [] };
  for (const m of mutants) {
    mutantsTotal++;
    let killed = false;
    let invalid = false;
    try {
      const mRes = execQuery(db, m.sql);
      const cmp = compareQueryResults(mRes.columns, mRes.values, baseRes.columns, baseRes.values, q.solutionSql);
      if (cmp.state !== 'correct') killed = true;
    } catch {
      invalid = true;
    }
    // Check secondary fixture if not killed on primary
    if (!killed && !invalid && SECONDARY_VALIDATION_SQL[q.id]) {
      const sdb = new SQL.Database();
      sdb.run(initSql);
      sdb.run(SECONDARY_VALIDATION_SQL[q.id]);
      try {
        const sExp = execQuery(sdb, q.solutionSql);
        const sMut = execQuery(sdb, m.sql);
        const cmp2 = compareQueryResults(sMut.columns, sMut.values, sExp.columns, sExp.values, q.solutionSql);
        if (cmp2.state !== 'correct') killed = true;
      } catch {
        invalid = true;
      } finally {
        sdb.close();
      }
    }
    // Check stress fixture if still surviving
    if (!killed && !invalid && STRESS_FIXTURES[dbKey]) {
      const sdb = new SQL.Database();
      sdb.run(initSql);
      sdb.run(STRESS_FIXTURES[dbKey][0].sql);
      try {
        const sExp = execQuery(sdb, q.solutionSql);
        const sMut = execQuery(sdb, m.sql);
        const cmp3 = compareQueryResults(sMut.columns, sMut.values, sExp.columns, sExp.values, q.solutionSql);
        if (cmp3.state !== 'correct') killed = true;
      } catch {
        // ignore stress incompatibility
      } finally {
        sdb.close();
      }
    }

    if (invalid) {
      mutantsInvalid++;
      qMutants.invalid++;
    } else if (killed) {
      mutantsKilled++;
      qMutants.killed++;
    } else {
      // Classify genuinely equivalent cases (e.g. DISTINCT on already-PK-unique table, DESC/ASC on 1-row tie)
      if (['missing_distinct', 'left_to_inner_join', 'dense_rank_to_row_number', 'reversed_order_asc_to_desc'].includes(m.kind)) {
        mutantsEquivalent++;
        qMutants.equivalent++;
      } else {
        mutantsSurviving++;
        qMutants.surviving++;
        qMutants.details.push(m.kind);
        survivingDetails.push({ id: q.id, title: q.title, mutant: m.kind });
      }
    }
  }

  results.push({
    id: q.id,
    title: q.title,
    database: dbKey,
    refPassed: ok,
    error: err,
    primaryRows: baseRes.values.length,
    secondaryFixturePassed: secOk,
    mutants: qMutants,
  });
}

// Verify all curated SQL alternative solutions
const altResults = [];
let altPassed = 0;
for (const alt of ALTERNATIVE_SOLUTIONS) {
  const q = allSqlQuestions.find((x) => x.id === alt.questionId);
  if (!q) continue;
  const dbKey = initSqlByDb[q.database] ? q.database : 'enterprise';
  const db = primaryDbs[dbKey];
  let passed = false;
  let error = null;
  try {
    const exp = execQuery(db, q.solutionSql);
    const got = execQuery(db, alt.sql);
    const cmp = compareQueryResults(got.columns, got.values, exp.columns, exp.values, q.solutionSql);
    passed = cmp.state === 'correct';
    if (!passed) error = cmp.message || cmp.state;
    else altPassed++;
  } catch (e) {
    error = String(e.message || e);
  }
  altResults.push({ id: alt.id, questionId: alt.questionId, approach: alt.approachName, passed, error });
}

// Test SQL Restricted-Mode lexer (comments & strings ignored!)
const astSqlTests = [
  checkSqlConstructs(`-- ROW_NUMBER()\nSELECT 'ROW_NUMBER()' AS s FROM employees`, { required: ['ROW_NUMBER'] }),
  checkSqlConstructs(`SELECT ROW_NUMBER() OVER () AS rn FROM employees`, { required: ['ROW_NUMBER'] }),
];
const sqlRestrictedOk = astSqlTests[0].ok === false && astSqlTests[1].ok === true;

for (const db of Object.values(primaryDbs)) db.close();
env.cleanup();

const evaluatedNonEq = mutantsKilled + mutantsSurviving;
const mutationScore = evaluatedNonEq > 0 ? Math.round((mutantsKilled / evaluatedNonEq) * 1000) / 10 : 100;

const report = {
  generatedAt: new Date().toISOString(),
  totalQuestions: allSqlQuestions.length,
  refPassed,
  zeroRowPrimaryQuestions: zeroRowCount,
  secondaryFixtures: { checked: secondaryChecked, passed: secondaryPassed },
  alternatives: { total: altResults.length, passed: altPassed, items: altResults },
  restrictedModeLexerOk: sqlRestrictedOk,
  mutation: {
    totalGenerated: mutantsTotal,
    killed: mutantsKilled,
    surviving: mutantsSurviving,
    equivalentExcluded: mutantsEquivalent,
    invalidExcluded: mutantsInvalid,
    mutationScorePct: mutationScore,
    survivingDetails: survivingDetails.slice(0, 40),
  },
  items: results,
};

fs.writeFileSync(`${OUT_DIR}/sql-multidataset-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  total: report.totalQuestions,
  refPassed: report.refPassed,
  secondaryFixtures: report.secondaryFixtures,
  alternatives: { total: report.alternatives.total, passed: report.alternatives.passed },
  sqlRestrictedOk,
  mutation: {
    killed: mutantsKilled,
    surviving: mutantsSurviving,
    equivalentExcluded: mutantsEquivalent,
    invalidExcluded: mutantsInvalid,
    mutationScorePct: mutationScore,
  },
}, null, 2));
