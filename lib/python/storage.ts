/**
 * Independent browser-local storage for SOZO Data Lab Python module.
 * Uses strictly separate `sozo_*` keys so ALL existing SQL keys
 * (`sql_terminal_*`) remain completely untouched.
 */
export const SOZO_MODULE_KEY = 'sozo_active_module';
export const PY_SOLVED_KEY = 'sozo_python_solved_v1';
export const PY_DRAFTS_KEY = 'sozo_python_drafts_v1';
export const PY_BOOKMARKS_KEY = 'sozo_python_bookmarks_v1';
export const PY_ACTIVE_Q_KEY = 'sozo_python_active_qid_v1';

export type LabModule = 'sql' | 'python' | 'pandas';

export function loadActiveModule(): LabModule {
  if (typeof window === 'undefined') return 'sql';
  try {
    const v = window.localStorage.getItem(SOZO_MODULE_KEY);
    return v === 'python' ? 'python' : v === 'pandas' ? 'pandas' : 'sql'; // Existing users ALWAYS start in SQL!
  } catch {
    return 'sql';
  }
}

export function saveActiveModule(mod: LabModule): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOZO_MODULE_KEY, mod);
  } catch {
    // noop
  }
}

export function loadPythonStringSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

export function savePythonStringSet(key: string, set: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // noop
  }
}

export function loadPythonDrafts(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PY_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function savePythonDrafts(drafts: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PY_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // noop
  }
}

export function loadPythonActiveQId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(PY_ACTIVE_Q_KEY);
  } catch {
    return null;
  }
}

export function savePythonActiveQId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PY_ACTIVE_Q_KEY, id);
  } catch {
    // noop
  }
}
