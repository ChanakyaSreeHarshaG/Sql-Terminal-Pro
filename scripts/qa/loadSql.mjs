import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = 'D:/Projects/Sql-Terminal-Pro';

export async function loadSqlEnvironment() {
  const initSqlJs = require(`${REPO}/public/vendor/sqljs/sql-wasm.js`);
  const wasmBin = fs.readFileSync(`${REPO}/public/vendor/sqljs/sql-wasm.wasm`);
  const SQL = await initSqlJs({ wasmBinary: wasmBin });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sozo-qa-'));
  const loadTs = async (srcPath, outName) => {
    const src = fs
      .readFileSync(srcPath, 'utf8')
      .replace(/import\s+type\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
      .replace(/import\s+\{[^}]*\}\s+from\s+['"][^'"]+['"];?/g, '')
      .replace(/:\s*SqlQuestion\[\]/g, '')
      .replace(/:\s*SqlTableSchema\[\]/g, '')
      .replace(/:\s*SqlPatternDefinition\[\]/g, '')
      .replace(/:\s*DatabaseDefinition/g, '')
      .replace(/:\s*AlternativeSolution\[\]/g, '')
      .replace(/:\s*Record<[^>]+>/g, '')
      .replace(/\((\w+):\s*string\)/g, '($1)')
      .replace(/:\s*AlternativeSolution\[\]/g, '')
      .replace(/export\s+interface\s+\w+\s*\{[\s\S]*?\}/g, '');
    const outPath = path.join(tmpDir, outName);
    fs.writeFileSync(outPath, src, 'utf8');
    return import(pathToFileURL(outPath).href);
  };

  const { HOSPITAL_QUESTIONS } = await loadTs(`${REPO}/data/sqlPractice/hospitalQuestions.ts`, 'h.mjs');
  const { NORTHWIND_QUESTIONS } = await loadTs(`${REPO}/data/sqlPractice/northwindQuestions.ts`, 'n.mjs');
  const { PATTERN_QUESTIONS } = await loadTs(`${REPO}/data/sqlPractice/patternQuestions.ts`, 'p.mjs');
  const { PATTERNS_INIT_SQL } = await loadTs(`${REPO}/data/sqlPractice/patternsData.ts`, 'pd.mjs');
  const { ALTERNATIVE_SOLUTIONS } = await loadTs(`${REPO}/lib/sqlCoach/alternatives.ts`, 'alt.mjs');

  const rawSec = fs.readFileSync(`${REPO}/lib/validation/secondaryFixtures.ts`, 'utf8');
  const secMatch = rawSec.match(/export const SECONDARY_VALIDATION_SQL[^=]*=\s*(\{[\s\S]*?\n\});/);
  let SECONDARY_VALIDATION_SQL = {};
  if (secMatch) {
    const secPath = path.join(tmpDir, 'sec.mjs');
    fs.writeFileSync(secPath, `export const SECONDARY_VALIDATION_SQL = ${secMatch[1]};\n`, 'utf8');
    SECONDARY_VALIDATION_SQL = (await import(pathToFileURL(secPath).href)).SECONDARY_VALIDATION_SQL;
  }

  const rawMain = fs.readFileSync(`${REPO}/data/sqlPracticeData.ts`, 'utf8');
  const HOSPITAL_INIT_SQL = rawMain.match(/const HOSPITAL_INIT_SQL\s*=\s*`([\s\S]*?)`;/)?.[1] || '';
  const NORTHWIND_INIT_SQL = rawMain.match(/const NORTHWIND_INIT_SQL\s*=\s*`([\s\S]*?)`;/)?.[1] || '';

  const sqlUtilsPath = path.join(tmpDir, 'sqlUtils.ts');
  fs.copyFileSync(`${REPO}/lib/sqlUtils.ts`, sqlUtilsPath);
  const { compareQueryResults } = await import(pathToFileURL(sqlUtilsPath).href);

  const initSqlByDb = {
    hospital: HOSPITAL_INIT_SQL,
    northwind: NORTHWIND_INIT_SQL,
    enterprise: PATTERNS_INIT_SQL,
    patterns: PATTERNS_INIT_SQL,
  };

  return {
    SQL,
    tmpDir,
    standardQuestions: [...HOSPITAL_QUESTIONS, ...NORTHWIND_QUESTIONS],
    patternQuestions: PATTERN_QUESTIONS,
    allSqlQuestions: [...HOSPITAL_QUESTIONS, ...NORTHWIND_QUESTIONS, ...PATTERN_QUESTIONS],
    ALTERNATIVE_SOLUTIONS,
    SECONDARY_VALIDATION_SQL,
    initSqlByDb,
    compareQueryResults,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}
