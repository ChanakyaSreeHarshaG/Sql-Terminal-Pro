export interface WorkerExecResult {
  ok: true;
  columns: string[];
  values: (string | number | null)[][];
  totalRows: number;
  truncated: boolean;
  executionTimeMs: number;
}

export interface WorkerExecError {
  ok: false;
  cancelled?: boolean;
  timedOut?: boolean;
  error: string;
}

type PendingEntry = {
  resolve: (val: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * Isolated same-origin SQLite Web Worker client with:
 * - Zero blob URLs or CDN origins (strictly loads /vendor/sqljs/sql-worker.js).
 * - Clean query cancellation by terminating and respawning the worker.
 * - Configurable hard timeout preventing infinite recursive CTEs from hanging the browser.
 */
export class SqlWorkerClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, PendingEntry>();
  private cachedInitSql = new Map<string, string>();
  private disposed = false;

  static isSupported(): boolean {
    return typeof window !== 'undefined' && typeof Worker !== 'undefined';
  }

  private ensureWorker(): Worker | null {
    if (this.disposed || !SqlWorkerClient.isSupported()) return null;
    if (this.worker) return this.worker;
    try {
      const w = new Worker('/vendor/sqljs/sql-worker.js');
      w.onmessage = (ev: MessageEvent) => {
        const data = ev.data as Record<string, unknown>;
        const id = typeof data?.id === 'number' ? data.id : -1;
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        if (entry.timer) clearTimeout(entry.timer);
        entry.resolve(data);
      };
      w.onerror = (ev) => {
        const msg = ev.message || 'SQLite worker crashed unexpectedly.';
        this.flushPending({ ok: false, error: msg });
        this.restartWorkerOnly();
      };
      this.worker = w;
      return w;
    } catch {
      return null;
    }
  }

  private flushPending(payload: Record<string, unknown>) {
    for (const [, entry] of this.pending) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.resolve(payload);
    }
    this.pending.clear();
  }

  private restartWorkerOnly() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
  }

  async initDatabase(dbId: string, initSql: string): Promise<boolean> {
    this.cachedInitSql.set(dbId, initSql);
    const w = this.ensureWorker();
    if (!w) return false;
    const id = this.seq++;
    const res = await new Promise<Record<string, unknown>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, timedOut: true, error: 'Worker initialization timed out.' });
      }, 15000);
      this.pending.set(id, { resolve, timer });
      w.postMessage({ type: 'init', id, dbId, initSql });
    });
    return res.ok === true;
  }

  async exec(
    dbId: string,
    sql: string,
    opts?: { timeoutMs?: number; maxRows?: number }
  ): Promise<WorkerExecResult | WorkerExecError> {
    const w = this.ensureWorker();
    if (!w) {
      return { ok: false, error: 'Web Worker unavailable in this browser environment.' };
    }
    const id = this.seq++;
    const timeoutMs = opts?.timeoutMs ?? 8000;
    const initSql = this.cachedInitSql.get(dbId);

    const res = await new Promise<Record<string, unknown>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        // Hard-terminate runaway query & recover cleanly
        this.restartWorkerOnly();
        resolve({
          ok: false,
          timedOut: true,
          error: `Query exceeded the ${Math.round(timeoutMs / 1000)}s execution limit and was stopped.`,
        });
      }, timeoutMs);
      this.pending.set(id, { resolve, timer });
      w.postMessage({
        type: 'exec',
        id,
        dbId,
        initSql,
        sql,
        maxRows: opts?.maxRows ?? 1000,
      });
    });

    if (res.ok === true) {
      return {
        ok: true,
        columns: Array.isArray(res.columns) ? (res.columns as string[]) : [],
        values: Array.isArray(res.values) ? (res.values as (string | number | null)[][]) : [],
        totalRows: typeof res.totalRows === 'number' ? res.totalRows : 0,
        truncated: Boolean(res.truncated),
        executionTimeMs: typeof res.executionTimeMs === 'number' ? res.executionTimeMs : 0,
      };
    }

    return {
      ok: false,
      cancelled: Boolean(res.cancelled),
      timedOut: Boolean(res.timedOut),
      error: typeof res.error === 'string' ? res.error : 'SQL execution failed.',
    };
  }

  /** Immediately cancel any running query by terminating the worker and restoring state */
  cancel(): void {
    this.flushPending({ ok: false, cancelled: true, error: 'Query cancelled.' });
    this.restartWorkerOnly();
  }

  dispose(): void {
    this.disposed = true;
    this.flushPending({ ok: false, cancelled: true, error: 'Worker disposed.' });
    this.restartWorkerOnly();
  }
}
