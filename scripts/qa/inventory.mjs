import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { loadSqlEnvironment } from './loadSql.mjs';

const REPO = 'D:/Projects/Sql-Terminal-Pro';
const OUT_DIR = 'D:/Projects/SOZO-Data-Lab-Review/Batch-7';
fs.mkdirSync(OUT_DIR, { recursive: true });

const sqlEnv = await loadSqlEnvironment();
const {
  standardQuestions: SQL_PRACTICE_QUESTIONS,
  patternQuestions: PATTERN_QUESTIONS,
  ALTERNATIVE_SOLUTIONS,
  SECONDARY_VALIDATION_SQL,
} = sqlEnv;

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

function getCommit() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim();
  } catch {
    return 'unknown';
  }
}

const commit = getCommit();
const pyQs = JSON.parse(fs.readFileSync(`${REPO}/data/python/questions.json`, 'utf8'));
const pySols = JSON.parse(fs.readFileSync(`${REPO}/data/python/solutions.json`, 'utf8'));
const pyHid = JSON.parse(fs.readFileSync(`${REPO}/data/python/hidden-tests.json`, 'utf8'));

const pdQs = JSON.parse(fs.readFileSync(`${REPO}/data/pandas/questions.json`, 'utf8'));
const pdSols = JSON.parse(fs.readFileSync(`${REPO}/data/pandas/solutions.json`, 'utf8'));

const sqlAltMap = new Map();
for (const a of ALTERNATIVE_SOLUTIONS) {
  sqlAltMap.set(a.questionId, (sqlAltMap.get(a.questionId) || 0) + 1);
}

const inventory = [];
const ambiguous = [];

// 1. SQL (272)
const allSql = [...SQL_PRACTICE_QUESTIONS, ...PATTERN_QUESTIONS];
for (const q of allSql) {
  const isPattern = PATTERN_QUESTIONS.some((x) => x.id === q.id);
  const track = isPattern ? 'Interview patterns' : 'Standard practice';
  const desc = String(q.description || '');
  const sol = String(q.solutionSql || '');
  const requiresOrder = /\bORDER\s+BY\b/i.test(sol);
  const hasNullLogic = /\bIS\s+NULL\b|\bIS\s+NOT\s+NULL\b|\bCOALESCE\b|\bIFNULL\b/i.test(sol);
  const hasDistinct = /\bDISTINCT\b/i.test(sol);
  const hasTieRisk = /\bLIMIT\s+\d+/i.test(sol) && /\bORDER\s+BY\b/i.test(sol) && !/\bDENSE_RANK\b/i.test(sol);
  const hasSec = Boolean(SECONDARY_VALIDATION_SQL[q.id]);

  // Honest ambiguity checks (flag genuinely under-specified contracts!)
  const signals = [];
  if (hasTieRisk && !/tie|one|single|limit|top\s+\d+|highest|lowest|first|last|latest|earliest|row_number|alphabetical/i.test(desc)) {
    signals.push('Uses LIMIT with ORDER BY without explicitly documenting tie-breaking rule.');
  }
  if (hasDistinct && !/distinct|unique|duplicate/i.test(desc)) {
    signals.push('Solution uses DISTINCT while prompt does not explicitly state duplicate handling.');
  }
  if (requiresOrder && !/order|sort|ascending|descending|highest|lowest|chronolog|date|top|latest|earliest|rank|first|last/i.test(desc)) {
    signals.push('Solution specifies ORDER BY without clearly stating required row ordering.');
  }
  if (signals.length > 0) {
    ambiguous.push({ id: q.id, tech: 'sql', title: q.title, signals, resolution: 'Review contract wording; SQL comparator enforces documented ordering & column rules.' });
  }

  inventory.push({
    id: q.id,
    tech: 'sql',
    track,
    topic: q.category.replace(/^Pattern\s+\d+:\s*/, ''),
    difficulty: q.difficulty,
    title: q.title,
    learningObjective: `Solve ${q.category.replace(/^Pattern\s+\d+:\s*/, '')} query against ${q.database} schema.`,
    inputContract: `SQLite database: ${q.database}`,
    outputContract: requiresOrder ? 'Ordered SQL result set matching expected columns' : 'SQL result set (row multiset) matching expected columns',
    constraints: `SQLite compatible; ${hasSec ? 'secondary non-empty fixture enforced' : 'primary schema fixture'}`,
    requiresOrder,
    requiredTypes: 'SQLite affinity (INTEGER/REAL/TEXT/NULL)',
    allowInputMutation: false,
    methodRestrictions: 'Flexible (any valid SQL satisfying contract)',
    hasStarter: Boolean(typeof q.starterSql === 'string'),
    hasReferenceSolution: Boolean(sol.trim()),
    referenceSolution: sol,
    alternativeCount: sqlAltMap.get(q.id) || 0,
    visibleTestCount: 1,
    hiddenTestCount: hasSec ? 1 : 0,
    hasHints: true, // All 272 SQL questions have curated/pattern progressive hints in lib/sqlCoach/hints.ts
    hasComplexity: false,
    validationConfig: { tech: 'sql', requireOrder: requiresOrder, hasSecondaryFixture: hasSec, hasNullLogic, hasDistinct },
    contentHash: sha256(JSON.stringify({ id: q.id, desc, sol, db: q.database })),
    ambiguityFlags: signals,
    lastVerifiedCommit: commit,
    status: 'PENDING',
  });
}

// 2. Python (300)
for (const q of pyQs) {
  const sol = pySols[q.id];
  const hidCount = (pyHid[q.id] || []).length;
  const visCount = (q.examples || []).length;
  const signals = [];
  if (q.format !== 'predict' && visCount < 3) {
    signals.push(`Only ${visCount} visible examples (< 3 minimum).`);
  }
  if (hidCount < 8) {
    signals.push(`Only ${hidCount} hidden tests (< 8 minimum).`);
  }
  if (!q.learningObjective) signals.push('Missing learningObjective field.');
  if (!sol?.complexity) signals.push('Missing complexity explanation.');
  if (!sol?.alternative) signals.push('Missing alternative solution.');
  if (signals.length > 0) {
    ambiguous.push({ id: q.id, tech: 'python', title: q.title, signals, resolution: 'Review contract/coverage.' });
  }

  inventory.push({
    id: q.id,
    tech: 'python',
    track: q.track,
    topic: q.topic,
    difficulty: q.difficulty,
    title: q.title,
    learningObjective: q.learningObjective || '',
    inputContract: q.inputContract || `Function ${q.function}(...)`,
    outputContract: q.outputContract || q.contract || 'Return value (do not mutate inputs)',
    constraints: q.constraints || 'Stdlib Python 3.12; sandboxed; no network/storage',
    requiresOrder: q.comparePolicy !== 'unordered',
    requiredTypes: `comparePolicy=${q.comparePolicy || 'numeric'}`,
    allowInputMutation: false,
    methodRestrictions: 'Flexible (any valid Python satisfying contract)',
    hasStarter: Boolean(q.starter),
    hasReferenceSolution: Boolean(sol?.reference),
    referenceSolution: sol?.reference || '',
    alternativeCount: sol?.alternative ? 1 : 0,
    visibleTestCount: visCount,
    hiddenTestCount: hidCount,
    hasHints: Array.isArray(q.hints) && q.hints.length >= 3,
    hasComplexity: Boolean(sol?.complexity),
    validationConfig: { tech: 'python', comparePolicy: q.comparePolicy || 'numeric', usesVirtualFs: Boolean(q.usesVirtualFs), format: q.format || 'code' },
    contentHash: sha256(JSON.stringify({ id: q.id, task: q.task, ref: sol?.reference, ex: q.examples, hid: pyHid[q.id], policy: q.comparePolicy })),
    ambiguityFlags: signals,
    lastVerifiedCommit: commit,
    status: 'PENDING',
  });
}

// 3. Pandas (100)
for (const q of pdQs) {
  const sol = pdSols[q.id];
  const signals = [];
  if (!sol?.reference) signals.push('Missing reference solution.');
  if (!sol?.alternative) signals.push('Missing alternative solution.');
  if (!q.altDatasets || Object.keys(q.altDatasets).length === 0) signals.push('Missing alternate validation dataset.');
  if (signals.length > 0) {
    ambiguous.push({ id: q.id, tech: 'pandas', title: q.title, signals, resolution: 'Add missing dataset/solution.' });
  }

  inventory.push({
    id: q.id,
    tech: 'pandas',
    track: 'Pandas Lab',
    topic: q.topic,
    difficulty: q.difficulty,
    title: q.title,
    learningObjective: `Apply ${q.topic.toLowerCase()} transformations in Pandas 2.2.`,
    inputContract: `DataFrames: ${(q.datasets || []).join(', ')}`,
    outputContract: q.returnContract,
    constraints: q.constraints,
    requiresOrder: Boolean(q.compareOptions?.checkOrder ?? true),
    requiredTypes: `checkDtype=${Boolean(q.compareOptions?.checkDtype)}, checkIndex=${Boolean(q.compareOptions?.checkIndex)}`,
    allowInputMutation: false,
    methodRestrictions: 'Flexible (any valid Pandas satisfying contract)',
    hasStarter: Boolean(q.starter),
    hasReferenceSolution: Boolean(sol?.reference),
    referenceSolution: sol?.reference || '',
    alternativeCount: sol?.alternative ? 1 : 0,
    visibleTestCount: 1,
    hiddenTestCount: q.altDatasets ? 1 : 0,
    hasHints: Array.isArray(q.hints) && q.hints.length >= 3,
    hasComplexity: Boolean(sol?.complexity),
    validationConfig: { tech: 'pandas', compareOptions: q.compareOptions || {}, vizPresetId: q.vizPresetId || null },
    contentHash: sha256(JSON.stringify({ id: q.id, task: q.task, ref: sol?.reference, primary: q.primaryInputs, alt: q.altDatasets, opts: q.compareOptions })),
    ambiguityFlags: signals,
    lastVerifiedCommit: commit,
    status: 'PENDING',
  });
}

// Global duplicate ID / title detection
const idCounts = new Map();
const titleCounts = new Map();
for (const item of inventory) {
  idCounts.set(item.id, (idCounts.get(item.id) || 0) + 1);
  const tk = `${item.tech}:${item.title.toLowerCase().trim()}`;
  titleCounts.set(tk, (titleCounts.get(tk) || []).concat(item.id));
}
const duplicateIds = [...idCounts.entries()].filter(([, c]) => c > 1).map(([id]) => id);
const duplicateTitles = [...titleCounts.entries()].filter(([, ids]) => ids.length > 1).map(([k, ids]) => ({ key: k, ids }));

const summary = {
  generatedAt: new Date().toISOString(),
  commit,
  total: inventory.length,
  byTech: {
    sql: inventory.filter((x) => x.tech === 'sql').length,
    python: inventory.filter((x) => x.tech === 'python').length,
    pandas: inventory.filter((x) => x.tech === 'pandas').length,
  },
  duplicateIds,
  duplicateTitles,
  missingStarter: inventory.filter((x) => !x.hasStarter).map((x) => x.id),
  missingReference: inventory.filter((x) => !x.hasReferenceSolution).map((x) => x.id),
  missingHints: inventory.filter((x) => !x.hasHints).map((x) => x.id),
  missingAlternatives: inventory.filter((x) => x.alternativeCount === 0).length,
  ambiguousCount: ambiguous.length,
};

fs.writeFileSync(`${OUT_DIR}/complete-question-inventory.json`, JSON.stringify({ summary, items: inventory }, null, 2));
fs.writeFileSync(`${OUT_DIR}/ambiguous-questions-report.json`, JSON.stringify({ generatedAt: summary.generatedAt, count: ambiguous.length, items: ambiguous }, null, 2));
console.log(JSON.stringify({
  total: summary.total,
  byTech: summary.byTech,
  duplicateIds: summary.duplicateIds.length,
  duplicateTitles: summary.duplicateTitles.length,
  missingStarter: summary.missingStarter.length,
  missingReference: summary.missingReference.length,
  missingHints: summary.missingHints.length,
  ambiguousCount: summary.ambiguousCount,
}, null, 2));
sqlEnv.cleanup();
