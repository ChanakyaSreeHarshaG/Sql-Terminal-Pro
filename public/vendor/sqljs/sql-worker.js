/* Same-origin SQLite WebAssembly Worker for SQL Terminal Pro.
 * Executes user SQL off the main UI thread so heavy queries can be cancelled cleanly.
 * Zero external network requests, zero CDN dependencies, zero eval/blob URLs.
 */
'use strict';

let sqlModulePromise = null;
const databases = new Map();
const DEFAULT_MAX_ROWS = 1000;

function ensureSqlModule() {
  if (!sqlModulePromise) {
    importScripts('/vendor/sqljs/sql-wasm.js');
    sqlModulePromise = self.initSqlJs({
      locateFile: function (file) {
        return '/vendor/sqljs/' + file;
      },
    });
  }
  return sqlModulePromise;
}

self.onmessage = async function (event) {
  const msg = event.data;
  if (!msg || typeof msg.id !== 'number') return;

  try {
    const SQL = await ensureSqlModule();

    if (msg.type === 'init') {
      if (databases.has(msg.dbId)) {
        try {
          databases.get(msg.dbId).close();
        } catch (_e) {
          // ignore close errors
        }
      }
      const db = new SQL.Database();
      db.run(String(msg.initSql || ''));
      databases.set(msg.dbId, db);
      self.postMessage({ id: msg.id, ok: true, type: 'init', dbId: msg.dbId });
      return;
    }

    if (msg.type === 'exec') {
      let db = databases.get(msg.dbId);
      if (!db && msg.initSql) {
        db = new SQL.Database();
        db.run(String(msg.initSql));
        databases.set(msg.dbId, db);
      }
      if (!db) {
        self.postMessage({
          id: msg.id,
          ok: false,
          error: 'Database is not initialized in worker.',
        });
        return;
      }

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const rawRes = db.exec(String(msg.sql || ''));
      const elapsed = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      );

      const first = rawRes && rawRes.length > 0 ? rawRes[0] : null;
      let columns = first ? first.columns : [];
      const allValues = first ? first.values : [];
      // sql.js omits column names on 0-row result sets; inspect prepared statement metadata cleanly.
      if (!first && typeof db.prepare === 'function') {
        try {
          const stmt = db.prepare(String(msg.sql || ''));
          columns = stmt.getColumnNames();
          stmt.free();
        } catch (_e) {
          columns = [];
        }
      }
      const cap = typeof msg.maxRows === 'number' && msg.maxRows > 0 ? msg.maxRows : DEFAULT_MAX_ROWS;
      const truncated = allValues.length > cap;

      self.postMessage({
        id: msg.id,
        ok: true,
        type: 'exec',
        columns: columns,
        values: truncated ? allValues.slice(0, cap) : allValues,
        totalRows: allValues.length,
        truncated: truncated,
        executionTimeMs: elapsed,
      });
      return;
    }

    self.postMessage({ id: msg.id, ok: false, error: 'Unsupported worker message type.' });
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err && err.message ? String(err.message) : 'SQL execution failed in worker.',
    });
  }
};
