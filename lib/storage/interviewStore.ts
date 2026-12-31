import type { InterviewSession, ReplayEvent } from '@/lib/interview/types';

const DB_NAME = 'sql_terminal_interviews_v1';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
const ACTIVE_KEY = 'sql_terminal_active_interview_id';
const MAX_SESSIONS = 50;
const MAX_EVENTS_PER_SESSION = 300;
const MAX_SQL_CHARS = 15000;

// Safe in-memory fallback when IndexedDB is unavailable (private mode / SSR / restricted tests)
const memoryFallback = new Map<string, InterviewSession>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function sanitizeSession(session: InterviewSession): InterviewSession {
  const seenEvents = new Set<string>();
  const events: ReplayEvent[] = [];
  for (const ev of session.events) {
    if (!ev || !ev.id || seenEvents.has(ev.id)) continue;
    seenEvents.add(ev.id);
    events.push({
      ...ev,
      sqlSnapshot: ev.sqlSnapshot ? ev.sqlSnapshot.slice(0, MAX_SQL_CHARS) : undefined,
    });
  }
  const trimmedDrafts: Record<string, string> = {};
  for (const [k, v] of Object.entries(session.drafts)) {
    if (typeof v === 'string') trimmedDrafts[k] = v.slice(0, MAX_SQL_CHARS);
  }
  return {
    ...session,
    drafts: trimmedDrafts,
    events: events.slice(-MAX_EVENTS_PER_SESSION),
  };
}

export function getActiveInterviewId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setActiveInterviewId(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(ACTIVE_KEY, id);
    else window.localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // noop
  }
}

export async function saveInterviewSession(session: InterviewSession): Promise<{ ok: boolean; error?: string }> {
  const clean = sanitizeSession(session);
  memoryFallback.set(clean.id, clean);
  const db = await openDb();
  if (!db) return { ok: true };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(clean);
      tx.oncomplete = () => {
        db.close();
        // Keep bounded retention asynchronously
        void enforceRetention();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, error: 'IndexedDB quota or write error saving interview session.' });
      };
    } catch (err) {
      db.close();
      resolve({ ok: false, error: err instanceof Error ? err.message : 'Could not persist interview session.' });
    }
  });
}

export async function loadAllInterviewSessions(): Promise<{ sessions: InterviewSession[]; corrupted: boolean }> {
  const db = await openDb();
  if (!db) {
    return {
      sessions: Array.from(memoryFallback.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      corrupted: false,
    };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        db.close();
        const raw = Array.isArray(req.result) ? req.result : [];
        let corrupted = false;
        const valid = raw.filter((s) => {
          const ok = s && typeof s.id === 'string' && Array.isArray(s.questionIds) && typeof s.deadlineAt === 'number';
          if (!ok) corrupted = true;
          return ok;
        }) as InterviewSession[];
        resolve({
          sessions: valid.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
          corrupted,
        });
      };
      req.onerror = () => {
        db.close();
        resolve({ sessions: Array.from(memoryFallback.values()), corrupted: true });
      };
    } catch {
      db.close();
      resolve({ sessions: Array.from(memoryFallback.values()), corrupted: true });
    }
  });
}

export async function loadInterviewSession(id: string): Promise<InterviewSession | null> {
  const db = await openDb();
  if (!db) return memoryFallback.get(id) ?? null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        const s = req.result as InterviewSession | undefined;
        if (!s || typeof s.id !== 'string' || !Array.isArray(s.questionIds)) {
          resolve(null);
          return;
        }
        resolve(s);
      };
      req.onerror = () => {
        db.close();
        resolve(memoryFallback.get(id) ?? null);
      };
    } catch {
      db.close();
      resolve(memoryFallback.get(id) ?? null);
    }
  });
}

export async function deleteInterviewSession(id: string): Promise<void> {
  memoryFallback.delete(id);
  if (getActiveInterviewId() === id) setActiveInterviewId(null);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearAllInterviewSessions(): Promise<void> {
  memoryFallback.clear();
  setActiveInterviewId(null);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function enforceRetention(): Promise<void> {
  const { sessions } = await loadAllInterviewSessions();
  if (sessions.length <= MAX_SESSIONS) return;
  const toDelete = sessions.slice(MAX_SESSIONS).filter((s) => s.status !== 'active');
  for (const s of toDelete) {
    await deleteInterviewSession(s.id);
  }
}
