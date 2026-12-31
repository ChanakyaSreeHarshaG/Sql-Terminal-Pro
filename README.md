# SQL Terminal Pro

A distraction-free, privacy-first SQL practice IDE and timed mock interview environment that runs entirely inside your browser using self-hosted **SQLite WebAssembly**.

**Live site:** [https://sql-terminal-pro.vercel.app/](https://sql-terminal-pro.vercel.app/)

## Verified Capabilities

- **272 SQL Challenges** (`72` Standard Practice across Hospital & Northwind + `200` Interview Pattern questions across `20` core patterns).
- **Zero-Dependency Focus Edition IDE:** Graphite Dark (`#121417`) and Warm Porcelain Light (`#FFFFFF`) themes, synchronized syntax highlighting, indentation guides, matching parentheses, schema-aware autocomplete, mobile-default word wrap, and draggable split panes.
- **Same-Origin SQLite Web Worker (`sql.js 1.12.0`):** Self-hosted under `public/vendor/sqljs/` with zero CDN dependencies, enforced `Content-Security-Policy` (`worker-src 'self'`), row capping (`1,000` rows), live query cancellation, and hard execution timeout recovery.
- **Visual SQL Execution (`6` Curated Templates):** Real SQLite-backed intermediate snapshots for `ROW_NUMBER`, `LEFT JOIN`, `GROUP BY + HAVING`, running `SUM` (`RANGE` vs `ROWS`), scalar CTEs, and gaps & islands—with an honest fallback when a query cannot be step-planned.
- **Deterministic SQL Coach:** `272/272` 3-level progressive hints (`THINK → APPROACH → STRUCTURE`), rule-based A–E diagnostics (`confirmed` / `likely` / `suggestion`), `10` concept primers, and **`22` SQLite-verified alternative solutions across `19/20` patterns** (Pattern 18 arbitrary-depth org hierarchy uses `WITH RECURSIVE` directly; no external LLM/API calls).
- **Smart Revision & Local Analytics:** Spaced-revision queue (`1d → 3d → 7d → 14d → 30d`), 12-week calendar heatmap, daily goals, mistake history, bookmarks, blank retry mode, lifetime totals preserved past 1,000 attempts, and JSON backup Export/Import with Merge or Replace preview.
- **Timed Mock SQL Interviews & Replay (Lazy-Loaded):**
  - `5` modes: **Quick Assessment** (`3 Qs / 15m`), **Data Analyst** (`5 Qs / 30m`), **Data Engineer** (`5 Qs / 45m`), **Advanced SQL** (`6 Qs / 60m`), and **Custom Interview**.
  - Deterministic Mulberry32 question selection with pool validation, duplicate prevention, and concept diversity.
  - Persisted UTC `deadlineAt` timer (zero background-tab drift, refresh recovery, finalize-once guard, accessible threshold announcements).
  - Assessment isolation hides Hints, Solutions, Coach, Visualize, Check, Expected Output, and saved practice drafts.
  - **Interview Replay:** Event timeline persisted in IndexedDB (`sql_terminal_interviews_v1`), playback controls starting paused (`0.5x–2x`, skip idle, jump to attempt), LCS SQL diffs, recorded output snapshots, Coach notes, and explicit isolated `Run again` (never auto-executes stored SQL).

## Architecture

```mermaid
flowchart TD
    UI["Next.js App Router (Practice | Interview | Progress)"]
    Practice["Practice IDE (FocusSqlEditor + FocusResultsPanel)"]
    Interview["Lazy InterviewShell (Setup / Active / Report / Replay / History)"]
    Progress["Lazy ProgressDashboard (Heatmap / Revision / Backup)"]
    Worker["Same-Origin SQLite Worker (/vendor/sqljs/sql-worker.js)"]
    WASM["Self-Hosted sql.js WASM (/vendor/sqljs/sql-wasm.wasm)"]
    LS["localStorage (legacy keys + sql_terminal_learning_v1)"]
    IDB["IndexedDB (sql_terminal_interviews_v1)"]

    UI --> Practice
    UI --> Interview
    UI --> Progress
    Practice --> Worker
    Worker --> WASM
    Practice --> LS
    Progress --> LS
    Interview --> IDB
```

## Privacy & Security Model

- **Zero backend, zero accounts, zero analytics, zero external SQL transmission.** All SQL queries, progress, drafts, and interview recordings remain strictly in browser `localStorage` and `IndexedDB`.
- **Self-hosted runtime:** No third-party CDNs or `blob:` workers.
- **Enforced HTTP security headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`, and `Content-Security-Policy` (`default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'`).
- **Safe import/replay:** Imported JSON backups are schema-validated, capped at `2 MB`, and never executed. Replay never auto-runs stored SQL on load.

## Local Development

```bash
npm install
npm run dev
```

Visit `http://localhost:3000`.

### Production Build & Verification

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run start
```

## Project Structure

- `app/` — App Router entry (`page.tsx`, `layout.tsx`, `globals.css`, `robots.ts`, `sitemap.ts`).
- `components/focus/` — Core Practice IDE, syntax editor, results diff, visualizer, settings, question drawer.
- `components/interview/` — Lazy-loaded Mock Interview setup, active workspace, report, replay, and history.
- `components/progress/` — Lazy-loaded Progress Dashboard, heatmap, revision queue, and JSON backup manager.
- `data/sqlPractice/` — All `272` questions, `20` interview patterns, and Hospital/Enterprise SQLite seed schemas.
- `lib/engine/` — Same-origin Web Worker client with cancellation and timeout recovery.
- `lib/interview/` — Deterministic selector, transparent `1/0` scorer, and LCS SQL diffing.
- `lib/sqlCoach/` — Progressive hints, A–E diagnostics, concepts, and verified alternatives.
- `lib/sqlVisualizer/` — Dynamic SQLite execution planner and curated demo fixtures.
- `lib/storage/` — Versioned `localStorage` learning store and `IndexedDB` interview store.
- `public/vendor/sqljs/` — Self-hosted `sql-wasm.js`, `sql-wasm.wasm`, and `sql-worker.js`.

## Known Limitations

- **Client-side only:** Mock interview mode is designed for honest self-practice rather than tamper-proof proctored testing.
- **SQLite dialect:** Queries execute against SQLite (`3.x` via `sql.js 1.12.0`); vendor-specific syntax like `TOP`, `ILIKE`, or `QUALIFY` is flagged by the SQL Coach.
- **Visualizer scope:** Step-by-step visualization supports `6` curated logical patterns and honestly falls back for unsupported queries.
- **Seed dataset empty outputs:** All `272/272` canonical solutions execute without SQL errors; `10` questions legitimately return `0` rows against the bundled seed data (`hosp-med-19`, `pat-3-6`, `pat-3-7`, `pat-3-10`, `pat-4-9`, `pat-8-6`, `pat-12-3`, `pat-16-5`, `pat-16-8`, `pat-17-10`). During Practice `Check` and Interview scoring, these `10` questions automatically re-validate against isolated ephemeral non-empty fixtures (`lib/validation/secondaryFixtures.ts`) without modifying the visible practice databases.
- **Local storage limits:** Clearing browser site data removes local progress unless backed up via Progress → Export JSON.
