import type {
  PythonEvalError,
  PythonEvalResult,
  PythonRunMode,
  PythonTestCase,
  PythonTraceError,
  PythonTraceResult,
} from './types';

const PROTOCOL = 'sozo-py-sandbox-v1';

type PendingResolver = (val: Record<string, unknown>) => void;

/**
 * Parent-side client for the opaque-origin sandboxed Python iframe.
 * - Lazy-mounts `<iframe sandbox="allow-scripts" src="/sandbox/python-runner.html">`
 *   ONLY when the user selects Python.
 * - Zero access to parent localStorage, IndexedDB, cookies, credentials, or DOM.
 * - Validates every message by protocol tag and request id.
 */
export class PythonSandboxClient {
  private iframe: HTMLIFrameElement | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private readyResolve: ((ok: boolean) => void) | null = null;
  private initialized = false;
  private seq = 1;
  private pending = new Map<number, PendingResolver>();
  private messageHandler: ((ev: MessageEvent) => void) | null = null;

  private ensureIframe(): Promise<boolean> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise<boolean>((resolve) => {
      this.readyResolve = resolve;
      const frame = document.createElement('iframe');
      frame.src = '/sandbox/python-runner.html';
      frame.title = 'Isolated Python execution sandbox';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.display = 'none';
      frame.onerror = () => resolve(false);

      this.messageHandler = (ev: MessageEvent) => {
        if (!this.iframe || ev.source !== this.iframe.contentWindow) return;
        const data = ev.data as Record<string, unknown>;
        if (!data || data.protocol !== PROTOCOL || typeof data.id !== 'number') return;

        if (data.type === 'ready' && data.id === 0) {
          this.readyResolve?.(true);
          this.readyResolve = null;
          return;
        }
        const resolver = this.pending.get(data.id);
        if (resolver) {
          this.pending.delete(data.id);
          resolver(data);
        }
      };

      window.addEventListener('message', this.messageHandler);
      document.body.appendChild(frame);
      this.iframe = frame;

      // Safety timeout if sandbox iframe fails to load offline
      window.setTimeout(() => {
        if (this.readyResolve) {
          this.readyResolve(false);
          this.readyResolve = null;
        }
      }, 15000);
    });
    return this.readyPromise;
  }

  async init(): Promise<{ ok: boolean; error?: string }> {
    if (this.initialized) return { ok: true };
    const loaded = await this.ensureIframe();
    if (!loaded || !this.iframe?.contentWindow) {
      return { ok: false, error: 'Could not load isolated Python sandbox. Check your connection and retry.' };
    }
    const id = this.seq++;
    const baseUrl = window.location.origin;
    const res = await new Promise<Record<string, unknown>>((resolve) => {
      this.pending.set(id, resolve);
      this.iframe!.contentWindow!.postMessage({ protocol: PROTOCOL, type: 'init', id, baseUrl }, '*');
    });
    if (res.ok === true) {
      this.initialized = true;
      return { ok: true };
    }
    return {
      ok: false,
      error: typeof res.error === 'string' ? res.error : 'Pyodide initialization failed.',
    };
  }

  async evaluate(params: {
    code: string;
    functionName: string;
    examples: PythonTestCase[];
    hidden: PythonTestCase[];
    vfs?: Record<string, string>;
    mode: PythonRunMode;
    timeoutMs?: number;
  }): Promise<PythonEvalResult | PythonEvalError> {
    if (!this.initialized) {
      const initRes = await this.init();
      if (!initRes.ok) {
        return { ok: false, error: initRes.error ?? 'Python runtime failed to start.' };
      }
    }
    if (!this.iframe?.contentWindow) {
      return { ok: false, error: 'Python sandbox is unavailable.' };
    }

    const id = this.seq++;
    const res = await new Promise<Record<string, unknown>>((resolve) => {
      this.pending.set(id, resolve);
      this.iframe!.contentWindow!.postMessage(
        {
          protocol: PROTOCOL,
          type: 'eval',
          id,
          timeoutMs: params.timeoutMs ?? 5000,
          payload: {
            code: params.code,
            functionName: params.functionName,
            examples: params.examples,
            hidden: params.mode === 'check' ? params.hidden : [],
            vfs: params.vfs,
            mode: params.mode,
          },
        },
        '*'
      );
    });

    // If worker terminated on timeout or crash, mark uninitialized so next Run respawns cleanly!
    if (res.timedOut || res.cancelled || (res.ok === false && res.type === 'error')) {
      this.initialized = false;
    }

    if (res.ok === true) {
      return {
        ok: true,
        mode: (res.mode as PythonRunMode) ?? params.mode,
        passedAll: Boolean(res.passedAll),
        examplesPassed: Number(res.examplesPassed ?? 0),
        examplesTotal: Number(res.examplesTotal ?? params.examples.length),
        hiddenPassed: Number(res.hiddenPassed ?? 0),
        hiddenTotal: Number(res.hiddenTotal ?? 0),
        firstExampleFailure: (res.firstExampleFailure as PythonEvalResult['firstExampleFailure']) ?? null,
        hiddenFailureSummary: (res.hiddenFailureSummary as string | null) ?? null,
        stdout: String(res.stdout ?? ''),
        stdoutTruncated: Boolean(res.stdoutTruncated),
        executionMs: Number(res.executionMs ?? 0),
      };
    }

    return {
      ok: false,
      cancelled: Boolean(res.cancelled),
      timedOut: Boolean(res.timedOut),
      error: typeof res.error === 'string' ? res.error : 'Python execution failed.',
      stdout: typeof res.stdout === 'string' ? res.stdout : undefined,
    };
  }

  async trace(params: {
    code: string;
    vfs?: Record<string, string>;
    timeoutMs?: number;
  }): Promise<PythonTraceResult | PythonTraceError> {
    if (!this.initialized) {
      const initRes = await this.init();
      if (!initRes.ok) {
        return { ok: false, error: initRes.error ?? 'Python runtime failed to start.' };
      }
    }
    if (!this.iframe?.contentWindow) {
      return { ok: false, error: 'Python sandbox is unavailable.' };
    }

    const id = this.seq++;
    const res = await new Promise<Record<string, unknown>>((resolve) => {
      this.pending.set(id, resolve);
      this.iframe!.contentWindow!.postMessage(
        {
          protocol: PROTOCOL,
          type: 'trace',
          id,
          timeoutMs: params.timeoutMs ?? 5000,
          payload: { code: params.code, vfs: params.vfs },
        },
        '*'
      );
    });

    if (res.timedOut || res.cancelled || (res.ok === false && res.type === 'error')) {
      this.initialized = false;
    }

    if (res.ok === true && Array.isArray(res.steps)) {
      return {
        ok: true,
        steps: res.steps as PythonTraceResult['steps'],
        truncated: Boolean(res.truncated),
        totalCaptured: Number(res.totalCaptured ?? res.steps.length),
        executionMs: Number(res.executionMs ?? 0),
      };
    }

    return {
      ok: false,
      cancelled: Boolean(res.cancelled),
      timedOut: Boolean(res.timedOut),
      error: typeof res.error === 'string' ? res.error : 'Could not trace Python execution.',
    };
  }

  cancel(): void {
    if (!this.iframe?.contentWindow) return;
    const id = this.seq++;
    this.initialized = false;
    this.iframe.contentWindow.postMessage({ protocol: PROTOCOL, type: 'cancel', id }, '*');
    for (const [, resolve] of this.pending) {
      resolve({ ok: false, cancelled: true, error: 'Execution cancelled.' });
    }
    this.pending.clear();
  }

  dispose(): void {
    if (this.messageHandler) {
      window.removeEventListener('message', this.messageHandler);
      this.messageHandler = null;
    }
    if (this.iframe) {
      this.iframe.remove();
      this.iframe = null;
    }
    this.readyPromise = null;
    this.initialized = false;
    this.pending.clear();
  }
}
