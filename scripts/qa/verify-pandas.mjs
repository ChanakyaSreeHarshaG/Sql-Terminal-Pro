import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/chana/.gemini/antigravity/brain/552ffe93-f47c-47b1-b96a-033fa896d2d2/scratch/qa-runner/node_modules/playwright-core');

const BASE_URL = 'http://127.0.0.1:3102';
const REPO = 'D:/Projects/Sql-Terminal-Pro';
const OUT_DIR = 'D:/Projects/SOZO-Data-Lab-Review/Batch-7';
fs.mkdirSync(OUT_DIR, { recursive: true });

const pdQs = JSON.parse(fs.readFileSync(`${REPO}/data/pandas/questions.json`, 'utf8'));
const pdSols = JSON.parse(fs.readFileSync(`${REPO}/data/pandas/solutions.json`, 'utf8'));
const pdViz = JSON.parse(fs.readFileSync(`${REPO}/data/pandas/viz-presets.json`, 'utf8'));

async function main() {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
  } catch {
    browser = await chromium.launch({ headless: true });
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });

  const out = await page.evaluate(
    async ({ pdQs, pdSols, pdViz }) => {
      const PROTOCOL = 'sozo-py-sandbox-v1';
      const iframe = document.createElement('iframe');
      iframe.src = '/sandbox/python-runner.html';
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.style.display = 'none';
      let seq = 1;
      const pending = new Map();
      let readyRes;
      const readyP = new Promise((r) => (readyRes = r));
      window.addEventListener('message', (ev) => {
        if (ev.source !== iframe.contentWindow) return;
        const d = ev.data;
        if (!d || d.protocol !== PROTOCOL) return;
        if (d.type === 'ready' && d.id === 0) return readyRes(true);
        const fn = pending.get(d.id);
        if (fn) { pending.delete(d.id); fn(d); }
      });
      document.body.appendChild(iframe);
      await readyP;

      const send = (msg) => new Promise((r) => {
        const id = seq++;
        pending.set(id, r);
        iframe.contentWindow.postMessage({ ...msg, protocol: PROTOCOL, id }, '*');
      });

      await send({ type: 'init', baseUrl: window.location.origin });
      const pdInit = await send({ type: 'load_pandas' });

      let refPassed = 0;
      let altPassed = 0;
      let mutKilled = 0;
      let mutSurviving = 0;
      let mutEquiv = 0;
      const items = [];
      const failures = [];

      for (const q of pdQs) {
        const refRes = await send({
          type: 'pandas_eval', timeoutMs: 12000,
          payload: {
            code: pdSols[q.id].reference, refCode: pdSols[q.id].reference,
            functionName: q.function, inputs: q.primaryInputs,
            altInputs: [q.altDatasets], compareOptions: q.compareOptions, mode: 'check',
          },
        });
        const altRes = await send({
          type: 'pandas_eval', timeoutMs: 12000,
          payload: {
            code: pdSols[q.id].alternative, refCode: pdSols[q.id].reference,
            functionName: q.function, inputs: q.primaryInputs,
            altInputs: [q.altDatasets], compareOptions: q.compareOptions, mode: 'check',
          },
        });
        const rOk = Boolean(refRes.ok && refRes.passedAll);
        const aOk = Boolean(altRes.ok && altRes.passedAll);
        if (rOk) refPassed++;
        else failures.push({ id: q.id, kind: 'ref', error: refRes.error || refRes.primaryError || refRes.altError });
        if (aOk) altPassed++;
        else failures.push({ id: q.id, kind: 'alt', error: altRes.error || altRes.primaryError || altRes.altError });

        // 3 meaningful Pandas learner mutants per question
        const mutants = [
          ['return_none', `def solve(*args, **kwargs):\n    return None\n`],
          ['empty_df', `import pandas as pd\ndef solve(*args, **kwargs):\n    return pd.DataFrame()\n`],
          ['wrong_column', `import pandas as pd\ndef solve(*args, **kwargs):\n    return pd.DataFrame({'__wrong__': [1]})\n`],
        ];
        let qk = 0, qs = 0;
        for (const [, mCode] of mutants) {
          const mr = await send({
            type: 'pandas_eval', timeoutMs: 8000,
            payload: {
              code: mCode, refCode: pdSols[q.id].reference,
              functionName: q.function, inputs: q.primaryInputs,
              altInputs: [q.altDatasets], compareOptions: q.compareOptions, mode: 'check',
            },
          });
          if (!mr.ok || !mr.passedAll) { mutKilled++; qk++; }
          else { mutSurviving++; qs++; }
        }
        items.push({ id: q.id, topic: q.topic, difficulty: q.difficulty, refPassed: rOk, altPassed: aOk, mutants: { killed: qk, surviving: qs } });
      }

      // Hardcoded cheat check on pd-001 (returns 8 -> primary=8, alt=5)
      const cheat = await send({
        type: 'pandas_eval', timeoutMs: 8000,
        payload: {
          code: 'def solve(df):\n    return 8\n', refCode: pdSols['pd-001'].reference,
          functionName: 'solve', inputs: pdQs[0].primaryInputs,
          altInputs: [pdQs[0].altDatasets], compareOptions: pdQs[0].compareOptions, mode: 'check',
        },
      });

      // Visualizer preset verification
      const vizResults = [];
      for (const p of pdViz) {
        const vr = await send({ type: 'pandas_viz', timeoutMs: 12000, payload: { stages: p.stages, inputs: p.inputs } });
        vizResults.push({ id: p.id, ok: Boolean(vr.ok), steps: Array.isArray(vr.steps) ? vr.steps.length : 0 });
      }

      iframe.remove();
      const nonEq = mutKilled + mutSurviving;
      return {
        versions: pdInit.versions,
        totalQuestions: pdQs.length,
        refPassed,
        altPassed,
        failures,
        hardcodedRejected: Boolean(cheat.ok && cheat.primaryMatched && !cheat.passedAll),
        viz: { total: vizResults.length, passed: vizResults.filter((x) => x.ok).length, items: vizResults },
        mutation: {
          killed: mutKilled,
          surviving: mutSurviving,
          equivalentExcluded: mutEquiv,
          mutationScorePct: nonEq ? Math.round((mutKilled / nonEq) * 1000) / 10 : 100,
        },
        items,
      };
    },
    { pdQs, pdSols, pdViz }
  );

  await browser.close();
  out.generatedAt = new Date().toISOString();
  fs.writeFileSync(`${OUT_DIR}/pandas-validation-report.json`, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    versions: out.versions,
    total: out.totalQuestions,
    refPassed: out.refPassed,
    altPassed: out.altPassed,
    hardcodedRejected: out.hardcodedRejected,
    viz: { total: out.viz.total, passed: out.viz.passed },
    mutation: out.mutation,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
