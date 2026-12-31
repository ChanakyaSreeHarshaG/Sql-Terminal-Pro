import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, firefox, webkit } = require('C:/Users/chana/.gemini/antigravity/brain/552ffe93-f47c-47b1-b96a-033fa896d2d2/scratch/qa-runner/node_modules/playwright-core');

const BASE_URL = 'http://127.0.0.1:3102';
const OUT = 'D:/Projects/SOZO-Data-Lab-Review/Batch-7/firefox-performance-report.json';

function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  return { runs: s, medianMs: median, minMs: s[0], maxMs: s[s.length - 1] };
}

async function measureBrowser(name, launcher, opts = {}, coldRuns = 2) {
  const pyInit = [];
  const pdLoad = [];
  const firstOp = [];
  const warmPy = [];
  let wasmReused = false;
  let errors = 0;

  for (let i = 0; i < coldRuns; i++) {
    const b = await launcher.launch({ headless: true, ...opts });
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await c.newPage();
    p.on('pageerror', () => errors++);
    await p.goto(BASE_URL, { waitUntil: 'networkidle' });
    const timing = await p.evaluate(async () => {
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
      const send = (m) => new Promise((r) => { const id = seq++; pending.set(id, r); iframe.contentWindow.postMessage({ ...m, protocol: PROTOCOL, id }, '*'); });

      const t0 = performance.now();
      const ir = await send({ type: 'init', baseUrl: window.location.origin });
      const pyMs = Math.round(performance.now() - t0);

      const t1 = performance.now();
      await send({ type: 'load_pandas' });
      const pdMs = Math.round(performance.now() - t1);

      const t2 = performance.now();
      await send({
        type: 'pandas_eval', timeoutMs: 12000,
        payload: {
          code: 'def solve(df): return len(df)',
          refCode: 'def solve(df): return len(df)',
          functionName: 'solve',
          inputs: { df: { __df__: true, columns: ['a'], rows: [[1],[2]] } },
          altInputs: [], compareOptions: {}, mode: 'run',
        },
      });
      const opMs = Math.round(performance.now() - t2);
      iframe.remove();
      return { pyMs, pdMs, opMs, wasmReused: Boolean(ir.metrics?.wasmReused) };
    });
    pyInit.push(timing.pyMs);
    pdLoad.push(timing.pdMs);
    firstOp.push(timing.opMs);
    wasmReused = timing.wasmReused;

    // Warm run in same browser context (browser HTTP cache warm!)
    const p2 = await c.newPage();
    await p2.goto(BASE_URL, { waitUntil: 'networkidle' });
    const wMs = await p2.evaluate(async () => {
      const PROTOCOL = 'sozo-py-sandbox-v1';
      const iframe = document.createElement('iframe');
      iframe.src = '/sandbox/python-runner.html';
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.style.display = 'none';
      let seq = 1; const pending = new Map(); let rr; const rp = new Promise((r) => (rr = r));
      window.addEventListener('message', (ev) => {
        if (ev.source !== iframe.contentWindow) return;
        const d = ev.data; if (!d || d.protocol !== PROTOCOL) return;
        if (d.type === 'ready' && d.id === 0) return rr(true);
        const fn = pending.get(d.id); if (fn) { pending.delete(d.id); fn(d); }
      });
      document.body.appendChild(iframe); await rp;
      const send = (m) => new Promise((r) => { const id = seq++; pending.set(id, r); iframe.contentWindow.postMessage({ ...m, protocol: PROTOCOL, id }, '*'); });
      const t0 = performance.now();
      await send({ type: 'init', baseUrl: window.location.origin });
      const ms = Math.round(performance.now() - t0);
      iframe.remove();
      return ms;
    });
    warmPy.push(wMs);
    await b.close();
  }

  return {
    browser: name,
    wasmReused,
    pageErrors: errors,
    coldPythonInit: stats(pyInit),
    warmPythonInit: stats(warmPy),
    coldPandasWheelLoad: stats(pdLoad),
    firstPandasOp: stats(firstOp),
  };
}

async function main() {
  const results = [];
  results.push(await measureBrowser('chromium', chromium, { channel: 'chrome' }, 2));
  results.push(await measureBrowser('webkit', webkit, {}, 2));
  results.push(await measureBrowser('firefox', firefox, {}, 2));
  const report = {
    generatedAt: new Date().toISOString(),
    batch6FirefoxPandasMs: 44086,
    note: 'Measured directly under equivalent headless conditions with isolated fresh contexts per cold run and same-context warm Python reload.',
    browsers: results,
  };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
