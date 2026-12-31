# SOZO Data Lab

A distraction-free, privacy-first **SQL, Python, and Pandas** learning, practice, and timed mock interview environment that runs entirely inside your browser using self-hosted **SQLite WebAssembly**, **Pyodide CPython**, and **Pandas 2.2.3**.

## Curriculum Inventory (`922` Total Exercises)

| Technology | Beginner Lessons | Learning Exercises | Practice Exercises | Total |
| :--- | :---: | :---: | :---: | :---: |
| **SQL** | 20 | 100 | 272 | **372** |
| **Python** | 22 | 150 | 300 | **450** |
| **Pandas** | — | — | 100 | **100** |
| **Combined** | **42** | **250** | **672** | **922** |

- **Learn from Zero:** Staged collapsible roadmaps for Python (6 stages, real stdin/stdout **Program Mode**) and SQL (6 stages, small readable HR/orders tables), with worked examples, `Try example` draft-safe sandboxes, Beginner Error Coach, and step-by-step execution visualizers.
- **Practice:** Independent coding labs across SQL (Standard + 20 Interview Patterns), Python (Fundamentals, Interview Patterns, Data Engineering), and Pandas (10 topics).
- **Mock Interviews & Replay:** Timed client-side assessments gated strictly to `VERIFIED` practice items (`600 / 672` currently eligible; `72` SQL contract/mutant items honestly retained as non-verified), full snapshot replay, and zero auto-execution of stored code.
- **Progress & Saved:** Unified browser-local tracking (`localStorage` + `IndexedDB`), honest `<1%` progress indicators, bookmarks, and backward-compatible JSON export/import.

## Navigation Architecture (3 Levels)

1. **Level 1 — Global Home (`#home`):** Minimal header (`Home | Progress | Saved`, Theme), greeting, Resume/Start hero card, 3 live-count technology cards, genuine recent activity when available.
2. **Level 2 — Technology Hub (`#hub/{sql|python|pandas}`):** Collapsible keyboard-accessible sidebar rail, overview metrics, Continue/Start card, Learning Modes, and personalized next steps.
3. **Level 3 — Focused Coding Workspace:** Clean distraction-free coding chrome with contextual `Back`, mode pill, editor, execution controls, and compact navigation menu.

## Privacy, Security & Lazy Runtime Isolation

- **Zero backend, zero accounts, zero paid APIs, zero external telemetry.**
- **Strict lazy loading:** Zero SQLite WASM, Pyodide, or Pandas wheel downloads on Home, Hubs, Saved, Progress, or while reading Learn lessons.
- **Sandboxed execution:** Same-origin SQLite Web Worker (`sql.js 1.12.0`) and opaque-origin `sandbox="allow-scripts"` Pyodide iframe with network globals locked, strict timeouts, and cancellation recovery.
- **Enforced HTTP headers (`next.config.ts`):** CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## Local Development & Verification

```bash
npm install
npm run dev
```

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run qa:all
```

## Known Limitations

- **Unresolved SQL practice findings:** `72` SQL practice items remain honestly classified as non-verified (`68` contract-wording ambiguities on `ORDER BY` / `DISTINCT`, `3` surviving mutants on the small seed dataset, `1` SQLite scalar-subquery `LIMIT` quirk) and are excluded from scored mock interviews.
- **Client-side interviews:** Designed for honest self-practice rather than tamper-proof proctoring.
- **SQLite dialect:** Queries run on SQLite `3.x`; vendor-specific syntax differences are flagged by the Coach.
- **Visualizer caps:** Python Program Mode tracer captures up to 250 steps; SQL beginner visualizer handles single straightforward `SELECT` queries.
