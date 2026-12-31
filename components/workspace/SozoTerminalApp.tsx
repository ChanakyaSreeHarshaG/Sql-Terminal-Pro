'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, BarChart3, Bookmark, ChevronDown, Home, Menu, Moon, PanelLeftOpen, Sun } from 'lucide-react';
import {
  DATABASES,
  PATTERN_QUESTIONS,
  SQL_PATTERNS,
  SQL_PRACTICE_QUESTIONS,
  type DatabaseDefinition,
  type SqlQuestion,
} from '@/data/sqlPracticeData';
import { compareQueryResults, type VerificationDiff } from '@/lib/sqlUtils';
import FocusProblemPanel, { FocusProblemSkeleton, type ProblemLeftTab } from '@/components/focus/FocusProblemPanel';
import FocusSqlEditor from '@/components/focus/FocusSqlEditor';
import FocusResultsPanel, { type QueryResult } from '@/components/focus/FocusResultsPanel';
import FocusQuestionDrawer from '@/components/focus/FocusQuestionDrawer';
import FocusSettingsMenu from '@/components/focus/FocusSettingsMenu';
import SqlVisualizerPanel, { type VisualizerMode } from '@/components/focus/SqlVisualizerPanel';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import { verifyAgainstSecondaryFixture } from '@/lib/validation/secondaryFixtures';
import { SqlWorkerClient } from '@/lib/engine/sqlWorkerClient';
import { loadActiveModule, loadPythonStringSet, PY_BOOKMARKS_KEY, PY_SOLVED_KEY, saveActiveModule, savePythonActiveQId, type LabModule } from '@/lib/python/storage';
import { loadLearnProgress } from '@/lib/learn/storage';
import { CURRICULUM_COUNTS, loadLastActivity, type MeaningfulActivity } from '@/lib/learn/format';
import { loadLastPrimaryNav, saveLastPrimaryNav } from '@/lib/learn/storage';
import type { AppPrimaryNav } from '@/lib/learn/types';
import { SozoLogoMark } from '@/components/shell/SozoBrandMarks';
import SozoHomeView from '@/components/shell/SozoHomeView';
import { SozoHubView, SozoSavedView, type SavedBookmarkItem } from '@/components/shell/SozoHubView';
import ReportProblemDialog from '@/components/feedback/ReportProblemDialog';
import pyQuestionsListRaw from '@/data/python/questions.json';
import pdQuestionsListRaw from '@/data/pandas/questions.json';
import pyLearnLessonsRaw from '@/data/learn/python/lessons.json';
import sqlLearnLessonsRaw from '@/data/learn/sql/lessons.json';
import { diagnoseSqlAttempt, type SqlDiagnosis } from '@/lib/sqlCoach/diagnostics';
import {
  createEmptyLearningStore,
  loadLearningStore,
  saveLearningStore,
  toLocalDateKey,
  type ExportBackupPayload,
  type LearningStoreV1,
} from '@/lib/storage/learningStore';
import { computeNextRevision, postponeRevisionEntry } from '@/lib/revision/scheduler';

const LearnShell = dynamic(() => import('@/components/learn/LearnShell'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading learning workspace…
    </div>
  ),
});

const ProgressDashboard = dynamic(() => import('@/components/progress/ProgressDashboard'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading progress dashboard…
    </div>
  ),
});

const InterviewShell = dynamic(() => import('@/components/interview/InterviewShell'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading interview simulator…
    </div>
  ),
});

const PythonWorkspace = dynamic(() => import('@/components/python/PythonWorkspace'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading Python lab…
    </div>
  ),
});

const PythonInterviewShell = dynamic(() => import('@/components/python/PythonInterviewShell'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading Python mock interviews…
    </div>
  ),
});

const PandasWorkspace = dynamic(() => import('@/components/pandas/PandasWorkspace'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading Pandas Lab…
    </div>
  ),
});

const PandasInterviewShell = dynamic(() => import('@/components/pandas/PandasInterviewShell'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      Loading Pandas mock interviews…
    </div>
  ),
});

const DEFAULT_LAYOUT = { leftPct: 31, editorPct: 60 };

export interface WorkspaceRouteOverride {
  shellView: 'home' | 'hub' | 'saved' | 'workspace';
  module?: LabModule;
  nav?: AppPrimaryNav;
  sqlTrack?: 'standard' | 'patterns';
  patternId?: string;
  questionId?: string;
  lessonId?: string;
  backToListHref?: string;
}

export default function SqlTerminalFocusPage({
  routeOverride,
}: {
  routeOverride?: WorkspaceRouteOverride;
} = {}) {
  // Core curriculum state — seeded directly from routeOverride when rendered by a native Next.js route!
  const initialSqlTrack: 'standard' | 'patterns' = routeOverride?.sqlTrack ?? 'patterns';
  const initialPatternId = routeOverride?.patternId ?? 'all';
  const initialQuestionIdx = (() => {
    if (!routeOverride?.questionId) return 0;
    const pool = initialSqlTrack === 'standard' ? SQL_PRACTICE_QUESTIONS : PATTERN_QUESTIONS;
    const filtered = initialSqlTrack === 'patterns' && initialPatternId !== 'all'
      ? pool.filter((q) => {
          const p = SQL_PATTERNS.find((item) => item.id === initialPatternId);
          return p ? q.category.startsWith(`Pattern ${p.number}:`) : true;
        })
      : pool;
    const idx = filtered.findIndex((q) => q.id === routeOverride.questionId);
    return idx >= 0 ? idx : 0;
  })();

  const [practiceMode, setPracticeMode] = useState<'standard' | 'patterns'>(initialSqlTrack);
  const [selectedPatternId, setSelectedPatternId] = useState<string>(initialPatternId);
  const [selectedDifficulty, setSelectedDifficulty] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');
  const [questionIndex, setQuestionIndex] = useState<number>(initialQuestionIdx);

  // UI chrome state
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [fontSize, setFontSize] = useState<number>(16);
  const [userWordWrapPref, setUserWordWrapPref] = useState<boolean | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(false);
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);
  const [resultsExpanded, setResultsExpanded] = useState(false);
  const [visTempEditorPct, setVisTempEditorPct] = useState<number | null>(null);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeModule, setActiveModule] = useState<LabModule>(routeOverride?.module ?? 'sql');
  const [pyProgress, setPyProgress] = useState<{ solved: number; total: number }>({ solved: 0, total: 300 });
  const [pdProgress, setPdProgress] = useState<{ solved: number; total: number }>({ solved: 0, total: 100 });
  const [pyRuntime, setPyRuntime] = useState<{ state: 'loading' | 'ready' | 'error'; label: string }>({
    state: 'loading',
    label: 'Initializing Pyodide runtime…',
  });
  const [pdRuntime, setPdRuntime] = useState<{ state: 'loading' | 'ready' | 'error'; label: string }>({
    state: 'loading',
    label: 'Preparing Pandas runtime…',
  });
  const [activeNav, setActiveNavState] = useState<AppPrimaryNav>(routeOverride?.nav ?? 'practice');
  const [shellView, setShellView] = useState<'home' | 'hub' | 'saved' | 'workspace'>(routeOverride?.shellView ?? 'home');
  const [mobileBrowseMenu, setMobileBrowseMenu] = useState(false);
  const [sqlReportOpen, setSqlReportOpen] = useState(false);
  const [learnSolvedIds, setLearnSolvedIds] = useState<Set<string>>(new Set());
  const [pySolvedReal, setPySolvedReal] = useState<number>(0);
  const [pdSolvedReal, setPdSolvedReal] = useState<number>(0);
  const [savedItemsList, setSavedItemsList] = useState<SavedBookmarkItem[]>([]);
  const [lastHashOrigin, setLastHashOrigin] = useState<'home' | 'hub'>('home');
  const [lastActivity, setLastActivity] = useState<MeaningfulActivity | null>(null);
  const setActiveNav = useCallback((v: AppPrimaryNav | ((cur: AppPrimaryNav) => AppPrimaryNav)) => {
    setActiveNavState((cur) => {
      const next = typeof v === 'function' ? v(cur) : v;
      saveLastPrimaryNav(next);
      return next;
    });
  }, []);
  const [interviewLocked, setInterviewLocked] = useState(false);
  const progressOpen = activeNav === 'progress';
  const interviewOpen = activeNav === 'interview';
  const setProgressOpen = useCallback((v: boolean | ((p: boolean) => boolean)) => {
    setActiveNav((cur) => {
      const next = typeof v === 'function' ? v(cur === 'progress') : v;
      return next ? 'progress' : 'practice';
    });
  }, [setActiveNav]);
  const [blankRetryQId, setBlankRetryQId] = useState<string | null>(null);
  const [visualizeOpen, setVisualizeOpen] = useState(false);
  const [visLaunchConfig, setVisLaunchConfig] = useState<{
    mode?: VisualizerMode;
    exampleId?: string;
    nonce: number;
  }>({ nonce: 0 });
  const [requestedProblemTab, setRequestedProblemTab] = useState<{
    tab: ProblemLeftTab;
    nonce: number;
  } | null>(null);
  const [focusLineReq, setFocusLineReq] = useState<{ line: number; nonce: number } | null>(null);
  const [diagnoses, setDiagnoses] = useState<SqlDiagnosis[]>([]);
  const [trackMenuOpen, setTrackMenuOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'problem' | 'editor' | 'results'>('problem');
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  // SQLite engine state
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [sqlCode, setSqlCode] = useState('');
  const [lastExecutedSql, setLastExecutedSql] = useState<string | null>(null);
  const [isResultPreview, setIsResultPreview] = useState(false);
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [expectedResult, setExpectedResult] = useState<QueryResult | null>(null);
  const [verification, setVerification] = useState<VerificationDiff>({ state: 'idle' });

  // Persistent state (backwards-compatible localStorage keys!)
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [savedUserCode, setSavedUserCode] = useState<Record<string, string>>({});
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [learningStore, setLearningStore] = useState<LearningStoreV1>(() => createEmptyLearningStore());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [corruptedWarning, setCorruptedWarning] = useState(false);
  // Session-only hint/solution tracking per question (never counts as solved!)
  const sessionHintRef = useRef<Record<string, 0 | 1 | 2 | 3>>({});
  const sessionSolutionRef = useRef<Record<string, boolean>>({});

  type SqlCtorModule = {
    Database: new () => SqliteLikeDb & { run: (sql: string) => void; close?: () => void };
  };
  const [sqlModuleState, setSqlModuleState] = useState<SqlCtorModule | null>(null);
  const [practiceDbState, setPracticeDbState] = useState<SqliteLikeDb | null>(null);
  const sqlModuleRef = useRef<SqlCtorModule | null>(null);
  const dbRef = useRef<(SqliteLikeDb & { run: (sql: string) => void; close?: () => void }) | null>(null);
  const workerClientRef = useRef<SqlWorkerClient | null>(null);
  const savedCodeRef = useRef<Record<string, string>>({});
  const workspaceRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const questionsBtnRef = useRef<HTMLButtonElement>(null);
  const visualizeBtnDeskRef = useRef<HTMLButtonElement>(null);
  const visualizeBtnMobRef = useRef<HTMLButtonElement>(null);
  const trackMenuRef = useRef<HTMLDivElement>(null);

  // Hydrate persisted preferences & progress safely after mount (prevents SSR hydration mismatches!)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const savedSolved = localStorage.getItem('sql_terminal_solved_ids');
        if (savedSolved) setSolvedIds(new Set(JSON.parse(savedSolved)));

        const savedCode = localStorage.getItem('sql_terminal_saved_code');
        if (savedCode) {
          const parsed = JSON.parse(savedCode);
          setSavedUserCode(parsed);
          savedCodeRef.current = parsed;
          const initialPool = initialSqlTrack === 'standard' ? SQL_PRACTICE_QUESTIONS : PATTERN_QUESTIONS;
          const initialQ = (routeOverride?.questionId && initialPool.find((q) => q.id === routeOverride.questionId)) || initialPool[0];
          if (initialQ && typeof parsed[initialQ.id] === 'string' && parsed[initialQ.id].trim()) {
            setSqlCode(parsed[initialQ.id]);
          }
        }

        const savedBookmarks = localStorage.getItem('sql_terminal_bookmarks');
        if (savedBookmarks) setBookmarkedIds(new Set(JSON.parse(savedBookmarks)));

        const savedTheme = localStorage.getItem('sql_terminal_theme');
        if (savedTheme === 'light' || savedTheme === 'dark') {
          setTheme(savedTheme);
        }

        const savedFont = Number(localStorage.getItem('sql_terminal_font_size'));
        if ([14, 15, 16, 17, 18].includes(savedFont)) setFontSize(savedFont);

        const savedWrap = localStorage.getItem('sql_terminal_word_wrap');
        if (savedWrap === 'true') setUserWordWrapPref(true);
        else if (savedWrap === 'false') setUserWordWrapPref(false);

        setIsMobileViewport(window.innerWidth < 768);

        const savedLayout = localStorage.getItem('sql_terminal_layout');
        if (savedLayout) {
          const l = JSON.parse(savedLayout);
          if (typeof l.leftPct === 'number' && typeof l.editorPct === 'number') {
            setLayout({
              leftPct: Math.min(48, Math.max(22, l.leftPct)),
              editorPct: Math.min(78, Math.max(30, l.editorPct)),
            });
          }
        }

        const { store, corrupted } = loadLearningStore();
        setLearningStore(store);
        if (corrupted) setCorruptedWarning(true);

        // Honor native App Router routeOverride (fixes refresh/draft/track reset bug!)
        if (routeOverride) {
          if (routeOverride.module) {
            setActiveModule(routeOverride.module);
            saveActiveModule(routeOverride.module);
          }
          if (routeOverride.module === 'python' && routeOverride.questionId) {
            savePythonActiveQId(routeOverride.questionId);
          }
          if (routeOverride.module === 'pandas' && routeOverride.questionId) {
            try { localStorage.setItem('sozo_pandas_active_qid_v1', routeOverride.questionId); } catch { /* noop */ }
          }
          if (routeOverride.nav) setActiveNavState(routeOverride.nav);
          setShellView(routeOverride.shellView);
        } else {
          // Restore last active SOZO Data Lab module (existing SQL users always default to 'sql')
          setActiveModule(loadActiveModule());
          const savedNav = loadLastPrimaryNav();
          if (savedNav) setActiveNavState(savedNav);
        }

        // Read real completed counts & bookmarks for Home / Hub / Saved (ZERO demo data!)
        const refreshShellCounts = () => {
          setLastActivity(loadLastActivity());
          const learnStore = loadLearnProgress();
          setLearnSolvedIds(new Set(learnStore.completedIds));
          const pySolvedSet = loadPythonStringSet(PY_SOLVED_KEY);
          setPySolvedReal(pySolvedSet.size);
          let pdSolvedSet = new Set<string>();
          let pdBmSet = new Set<string>();
          try {
            const rawPdS = localStorage.getItem('sozo_pandas_solved_v1');
            if (rawPdS) pdSolvedSet = new Set(JSON.parse(rawPdS));
            const rawPdB = localStorage.getItem('sozo_pandas_bookmarks_v1');
            if (rawPdB) pdBmSet = new Set(JSON.parse(rawPdB));
          } catch { /* noop */ }
          setPdSolvedReal(pdSolvedSet.size);

          const pyBmSet = loadPythonStringSet(PY_BOOKMARKS_KEY);
          const sqlBmSet = savedBookmarks ? new Set<string>(JSON.parse(savedBookmarks)) : new Set<string>();
          const items: SavedBookmarkItem[] = [];
          for (const q of [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS]) {
            if (sqlBmSet.has(q.id)) items.push({ id: q.id, tech: 'sql', title: q.title, subtitle: q.category.replace(/^Pattern \d+:\s*/, '') });
          }
          for (const q of pyQuestionsListRaw as Array<{ id: string; title: string; topic: string }>) {
            if (pyBmSet.has(q.id)) items.push({ id: q.id, tech: 'python', title: q.title, subtitle: q.topic });
          }
          for (const q of pdQuestionsListRaw as Array<{ id: string; title: string; topic: string }>) {
            if (pdBmSet.has(q.id)) items.push({ id: q.id, tech: 'pandas', title: q.title, subtitle: q.topic });
          }
          setSavedItemsList(items);
        };
        refreshShellCounts();

        // Sync hash routes ONLY on root '/' when no native App Router routeOverride is active!
        if (!routeOverride) {
          const applyHash = (rawHash: string) => {
            const h = rawHash.replace(/^#/, '').trim().toLowerCase();
            if (!h || h === 'home') {
              refreshShellCounts();
              setShellView('home');
              return;
            }
            if (h === 'saved') {
              refreshShellCounts();
              setShellView('saved');
              return;
            }
            if (h === 'progress') {
              setActiveNavState('progress');
              setShellView('workspace');
              return;
            }
            const m = h.match(/^(hub|learn|practice|interview)\/(sql|python|pandas)$/);
            if (m) {
              const [, kind, mod] = m;
              // Never silently open Python Learn for legacy #learn/pandas!
              if (kind === 'learn' && mod === 'pandas') {
                setActiveModule('pandas');
                saveActiveModule('pandas');
                refreshShellCounts();
                setShellView('hub');
                return;
              }
              setActiveModule(mod as LabModule);
              saveActiveModule(mod as LabModule);
              if (kind === 'hub') {
                refreshShellCounts();
                setShellView('hub');
              } else {
                setActiveNavState(kind as AppPrimaryNav);
                setShellView('workspace');
              }
            }
          };
          applyHash(window.location.hash);
          window.addEventListener('hashchange', () => applyHash(window.location.hash));
        }
      } catch {
        // Ignore corrupt localStorage entries safely
      }
    });
  }, []);

  // Track mobile viewport + virtual keyboard resize using visualViewport when available
  useEffect(() => {
    const onViewportChange = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileViewport(mobile);
      if (mobile && window.visualViewport) {
        setViewportHeight(Math.round(window.visualViewport.height));
      } else {
        setViewportHeight(null);
      }
    };
    onViewportChange();
    window.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
    };
  }, []);

  // Apply theme attribute cleanly
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('sql_terminal_theme', theme);
    } catch {
      // noop
    }
  }, [theme]);

  // Persist font size, word wrap, and panel dimensions
  useEffect(() => {
    try {
      localStorage.setItem('sql_terminal_font_size', String(fontSize));
    } catch {
      // noop
    }
  }, [fontSize]);

  // Effective word wrap: explicit saved preference overrides responsive default (mobile ON, desktop OFF)
  const wordWrap = userWordWrapPref ?? isMobileViewport;

  const handleToggleWordWrap = useCallback(() => {
    const next = !(userWordWrapPref ?? isMobileViewport);
    setUserWordWrapPref(next);
    try {
      localStorage.setItem('sql_terminal_word_wrap', String(next));
    } catch {
      // noop
    }
  }, [userWordWrapPref, isMobileViewport]);

  useEffect(() => {
    try {
      localStorage.setItem('sql_terminal_layout', JSON.stringify(layout));
    } catch {
      // noop
    }
  }, [layout]);

  const filteredQuestions = useMemo(() => {
    if (practiceMode === 'patterns') {
      return PATTERN_QUESTIONS.filter((q) => {
        const matchPattern =
          selectedPatternId === 'all' ||
          (() => {
            const p = SQL_PATTERNS.find((item) => item.id === selectedPatternId);
            return p ? q.category.startsWith(`Pattern ${p.number}:`) : true;
          })();
        return matchPattern && (selectedDifficulty === 'All' || q.difficulty === selectedDifficulty);
      });
    }
    return SQL_PRACTICE_QUESTIONS.filter(
      (q) => selectedDifficulty === 'All' || q.difficulty === selectedDifficulty
    );
  }, [practiceMode, selectedPatternId, selectedDifficulty]);

  const currentQuestion: SqlQuestion | undefined =
    filteredQuestions[questionIndex] ?? filteredQuestions[0];

  const activeDb: DatabaseDefinition = useMemo(() => {
    const dbId =
      currentQuestion?.database ?? (practiceMode === 'patterns' ? 'enterprise' : 'hospital');
    return DATABASES.find((d) => d.id === dbId) ?? DATABASES[0];
  }, [currentQuestion?.database, practiceMode]);

  // Init SQLite DB instance helper
  const initDb = useCallback((dbDef: DatabaseDefinition, sqlMod?: typeof sqlModuleRef.current) => {
    const mod = sqlMod ?? sqlModuleRef.current;
    if (!mod) return;
    try {
      const db = new mod.Database();
      db.run(dbDef.initSql);
      dbRef.current = db;
      setPracticeDbState(db);
      if (workerClientRef.current) {
        void workerClientRef.current.initDatabase(dbDef.id, dbDef.initSql);
      }
    } catch (err) {
      console.error('Failed to init SQLite schema:', err);
    }
  }, []);

  // Load SELF-HOSTED SQLite WebAssembly lazily ONLY when entering a SQL coding/interview workspace!
  const needsSqlEngine =
    shellView === 'workspace' &&
    activeModule === 'sql' &&
    (activeNav === 'practice' || activeNav === 'interview');

  useEffect(() => {
    if (!needsSqlEngine || engineReady) return;
    let mounted = true;
    const workerClient = SqlWorkerClient.isSupported() ? new SqlWorkerClient() : null;
    workerClientRef.current = workerClient;

    const load = async () => {
      try {
        const win = window as unknown as {
          initSqlJs?: (opts: { locateFile: (f: string) => string }) => Promise<typeof sqlModuleRef.current>;
        };
        if (!win.initSqlJs) {
          const script = document.createElement('script');
          script.src = '/vendor/sqljs/sql-wasm.js';
          script.async = true;
          document.body.appendChild(script);
          await new Promise<void>((resolve, reject) => {
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load local SQLite WebAssembly runtime.'));
          });
        }
        const SQL = await win.initSqlJs!({
          locateFile: (file: string) => `/vendor/sqljs/${file}`,
        });
        if (!mounted || !SQL) return;
        sqlModuleRef.current = SQL;
        setSqlModuleState(SQL);
        const target = DATABASES.find((d) => d.id === 'enterprise') ?? DATABASES[1];
        initDb(target, SQL);
        setEngineReady(true);
      } catch (err) {
        if (!mounted) return;
        setEngineError(err instanceof Error ? err.message : 'Unable to load SQLite engine.');
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [needsSqlEngine, engineReady, initDb]);

  useEffect(() => {
    return () => {
      workerClientRef.current?.dispose();
      workerClientRef.current = null;
    };
  }, []);

  // Sync active SQLite DB instance whenever active database ID changes
  useEffect(() => {
    if (!engineReady) return;
    initDb(activeDb);
  }, [activeDb, engineReady, initDb]);

  // Restore saved draft for active question
  useEffect(() => {
    if (!currentQuestion) return;
    const qId = currentQuestion.id;
    const qDb = currentQuestion.database;
    const qStarter = currentQuestion.starterSql;

    queueMicrotask(() => {
      const saved = savedCodeRef.current[qId];
      const isOldHospitalStarter =
        qDb === 'hospital' && Boolean(qStarter) && saved === qStarter;
      if (blankRetryQId === qId) {
        setSqlCode('');
      } else if (saved && saved.trim() !== '' && !isOldHospitalStarter) {
        setSqlCode(saved);
      } else {
        setSqlCode('');
      }
      setQueryResult(null);
      setLastExecutedSql(null);
      setIsResultPreview(false);
      setVerification({ state: 'idle' });
      setDiagnoses([]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestion?.id]);

  // Compute expected output for active question (preserving column names even on 0-row queries!)
  useEffect(() => {
    if (!currentQuestion || !engineReady || !dbRef.current) {
      setExpectedResult(null);
      return;
    }
    try {
      const db = dbRef.current;
      const res = db.exec(currentQuestion.solutionSql);
      if (res && res.length > 0) {
        setExpectedResult({ columns: res[0].columns, values: res[0].values });
      } else {
        let cols: string[] = [];
        const maybePrep = db as SqliteLikeDb & {
          prepare?: (sql: string) => { getColumnNames: () => string[]; free: () => void };
        };
        if (typeof maybePrep.prepare === 'function') {
          try {
            const stmt = maybePrep.prepare(currentQuestion.solutionSql);
            cols = stmt.getColumnNames();
            stmt.free();
          } catch {
            cols = [];
          }
        }
        setExpectedResult({ columns: cols, values: [] });
      }
    } catch {
      setExpectedResult(null);
    }
  }, [currentQuestion, engineReady, activeDb.id]);

  // Close track dropdown on outside click
  useEffect(() => {
    if (!trackMenuOpen) return undefined;
    const onClick = (e: MouseEvent) => {
      if (!trackMenuRef.current?.contains(e.target as Node)) setTrackMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrackMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [trackMenuOpen]);

  // Global keyboard shortcuts (Ctrl+K drawer disabled during active mock interviews)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!interviewLocked) setDrawerOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && isFocusMode && !drawerOpen && !trackMenuOpen && !visualizeOpen) {
        setIsFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFocusMode, drawerOpen, trackMenuOpen, visualizeOpen, interviewLocked]);

  const handleSqlChange = useCallback(
    (code: string) => {
      setSqlCode(code);
      if (!currentQuestion) return;
      setSavedUserCode((prev) => {
        const next = { ...prev };
        if (code.trim()) next[currentQuestion.id] = code;
        else delete next[currentQuestion.id];
        savedCodeRef.current = next;
        try {
          localStorage.setItem('sql_terminal_saved_code', JSON.stringify(next));
        } catch {
          // noop
        }
        return next;
      });
    },
    [currentQuestion]
  );

  const markSolved = useCallback((id: string) => {
    setSolvedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      try {
        localStorage.setItem('sql_terminal_solved_ids', JSON.stringify(Array.from(next)));
      } catch {
        // noop
      }
      return next;
    });
  }, []);

  const persistLearning = useCallback((updater: (prev: LearningStoreV1) => LearningStoreV1) => {
    setLearningStore((prev) => {
      const next = updater(prev);
      const res = saveLearningStore(next);
      if (!res.ok) setStorageError(res.error ?? 'Storage quota error.');
      else setStorageError(null);
      return next;
    });
  }, []);

  const recordLearningAttempt = useCallback(
    (
      questionId: string,
      passed: boolean,
      diagnosis?: SqlDiagnosis
    ) => {
      const now = new Date();
      const dateKey = toLocalDateKey(now);
      const nowIso = now.toISOString();
      const usedHints = (sessionHintRef.current[questionId] ?? 0) > 1;
      const viewedSolution = Boolean(sessionSolutionRef.current[questionId]);

      persistLearning((prev) => {
        const oldMeta = prev.questionMeta[questionId];
        const isRevisionAttempt = Boolean(prev.revisionQueue[questionId]);
        const nextMeta = {
          questionId,
          attemptCount: (oldMeta?.attemptCount ?? 0) + 1,
          correctCount: (oldMeta?.correctCount ?? 0) + (passed ? 1 : 0),
          firstAttemptPassed:
            oldMeta && oldMeta.firstAttemptPassed !== null
              ? oldMeta.firstAttemptPassed
              : passed,
          maxHintLevelUsed: Math.max(
            oldMeta?.maxHintLevelUsed ?? 0,
            sessionHintRef.current[questionId] ?? 0
          ) as 0 | 1 | 2 | 3,
          viewedSolutionBeforeSolve:
            Boolean(oldMeta?.viewedSolutionBeforeSolve) || (viewedSolution && !passed),
          lastAttemptDate: dateKey,
          lastAttemptIso: nowIso,
          lastMistakeCategory: passed ? oldMeta?.lastMistakeCategory : diagnosis?.category,
          lastMistakeTitle: passed ? oldMeta?.lastMistakeTitle : diagnosis?.title,
          lastConceptId: passed ? oldMeta?.lastConceptId : diagnosis?.conceptId,
          mistakeResolved: passed ? true : false,
        };

        const nextRev = computeNextRevision(prev.revisionQueue[questionId], {
          questionId,
          passed,
          usedHints,
          viewedSolution,
          mistakeTitle: diagnosis?.title,
          now,
        });

        const attempt = {
          id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
          questionId,
          timestamp: nowIso,
          localDate: dateKey,
          passed,
          usedHints,
          viewedSolution,
          mistakeCategory: passed ? undefined : diagnosis?.category,
          mistakeTitle: passed ? undefined : diagnosis?.title,
          conceptId: passed ? undefined : diagnosis?.conceptId,
        };

        const isNewFirstAttempt = !oldMeta || oldMeta.firstAttemptPassed === null;
        const prevLifetime = prev.lifetimeTotals ?? {
          totalAttempts: prev.attempts.length,
          totalPassed: prev.attempts.filter((a) => a.passed).length,
          firstAttemptCount: Object.values(prev.questionMeta).filter((m) => m.firstAttemptPassed !== null).length,
          firstAttemptHits: Object.values(prev.questionMeta).filter((m) => m.firstAttemptPassed === true).length,
        };

        return {
          ...prev,
          lastActiveQuestionId: questionId,
          attempts: [...prev.attempts, attempt].slice(-1000),
          questionMeta: { ...prev.questionMeta, [questionId]: nextMeta },
          revisionQueue: { ...prev.revisionQueue, [questionId]: nextRev },
          activeDays: {
            ...prev.activeDays,
            [dateKey]: (prev.activeDays[dateKey] ?? 0) + 1,
          },
          revisionsCompleted:
            prev.revisionsCompleted + (isRevisionAttempt && passed ? 1 : 0),
          lifetimeTotals: {
            totalAttempts: prevLifetime.totalAttempts + 1,
            totalPassed: prevLifetime.totalPassed + (passed ? 1 : 0),
            firstAttemptCount: prevLifetime.firstAttemptCount + (isNewFirstAttempt ? 1 : 0),
            firstAttemptHits: prevLifetime.firstAttemptHits + (isNewFirstAttempt && passed ? 1 : 0),
          },
        };
      });
    },
    [persistLearning]
  );

  const handleHintRevealed = useCallback(
    (level: 1 | 2 | 3) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      sessionHintRef.current[qid] = Math.max(sessionHintRef.current[qid] ?? 0, level) as 0 | 1 | 2 | 3;
      persistLearning((prev) => {
        const oldMeta = prev.questionMeta[qid];
        if (!oldMeta) return { ...prev, lastActiveQuestionId: qid };
        return {
          ...prev,
          lastActiveQuestionId: qid,
          questionMeta: {
            ...prev.questionMeta,
            [qid]: {
              ...oldMeta,
              maxHintLevelUsed: Math.max(oldMeta.maxHintLevelUsed, level) as 0 | 1 | 2 | 3,
            },
          },
        };
      });
    },
    [currentQuestion, persistLearning]
  );

  const handleSolutionViewed = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    sessionSolutionRef.current[qid] = true;
    const alreadySolved = solvedIds.has(qid);
    persistLearning((prev) => {
      const oldMeta = prev.questionMeta[qid];
      return {
        ...prev,
        lastActiveQuestionId: qid,
        questionMeta: oldMeta
          ? {
              ...prev.questionMeta,
              [qid]: {
                ...oldMeta,
                viewedSolutionBeforeSolve: oldMeta.viewedSolutionBeforeSolve || !alreadySolved,
              },
            }
          : prev.questionMeta,
      };
    });
  }, [currentQuestion, solvedIds, persistLearning]);

  const handleToggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem('sql_terminal_bookmarks', JSON.stringify(Array.from(next)));
      } catch {
        // noop
      }
      return next;
    });
  }, []);

  const handleCancelQuery = useCallback(() => {
    workerClientRef.current?.cancel();
    setIsRunning(false);
    setQueryResult({
      columns: [],
      values: [],
      error: 'Query cancelled.',
    });
  }, []);

  // Execute user query off main thread in same-origin SQLite Web Worker (with Cancel & timeout)
  const executeQuery = useCallback(
    (shouldVerify: boolean) => {
      const db = dbRef.current;
      if (!db && !workerClientRef.current) return;
      if (!sqlCode.trim()) {
        setQueryResult({
          columns: [],
          values: [],
          error: 'Enter an SQL query before running.',
        });
        setIsResultPreview(false);
        setLastExecutedSql(null);
        setVerification({ state: 'error' });
        if (window.innerWidth < 768) setMobileTab('results');
        return;
      }

      handleSqlChange(sqlCode);
      setIsRunning(true);
      setIsResultPreview(false);
      const executed = sqlCode;

      const finishWithResult = (
        uCols: string[],
        uRows: (string | number | null)[][],
        elapsed: number
      ) => {
        setQueryResult({
          columns: uCols,
          values: uRows,
          executionTimeMs: elapsed,
        });
        setLastExecutedSql(executed);

        if (shouldVerify && currentQuestion && db) {
          const expRes = db.exec(currentQuestion.solutionSql);
          let eCols = expRes?.[0]?.columns ?? [];
          const eRows = expRes?.[0]?.values ?? [];
          if ((!expRes || expRes.length === 0) && typeof (db as unknown as { prepare?: unknown }).prepare === 'function') {
            try {
              const stmt = (db as unknown as { prepare: (s: string) => { getColumnNames: () => string[]; free: () => void } }).prepare(currentQuestion.solutionSql);
              eCols = stmt.getColumnNames();
              stmt.free();
            } catch {
              eCols = [];
            }
          }
          let diff = compareQueryResults(
            uCols,
            uRows,
            eCols,
            eRows,
            currentQuestion.solutionSql
          );
          // Re-verify against isolated secondary validation fixtures when defined
          // (prevents 0-row exploits AND tie-breaking ordering blind spots)
          if (diff.state === 'correct') {
            const sec = verifyAgainstSecondaryFixture(
              sqlModuleRef.current,
              activeDb.initSql,
              currentQuestion,
              executed
            );
            if (sec) diff = sec;
          }
          setVerification(diff);
          if (diff.state === 'correct') {
            setDiagnoses([]);
            markSolved(currentQuestion.id);
            recordLearningAttempt(currentQuestion.id, true);
          } else if (diff.state === 'mismatch') {
            const diagList = diagnoseSqlAttempt({
              userSql: executed,
              question: currentQuestion,
              activeDb,
              verification: diff,
              actualRows: uRows.length,
              expectedRows: eRows.length,
            });
            setDiagnoses(diagList);
            recordLearningAttempt(currentQuestion.id, false, diagList[0]);
          }
        } else {
          setVerification({ state: 'idle' });
          setDiagnoses([]);
        }
        if (window.innerWidth < 768) setMobileTab('results');
      };

      const finishWithError = (msg: string, isCancelledOrTimeout = false) => {
        setQueryResult({ columns: [], values: [], error: msg });
        if (!isCancelledOrTimeout) setLastExecutedSql(executed);
        setVerification({ state: 'error', message: msg });
        if (!isCancelledOrTimeout && currentQuestion) {
          const diagList = diagnoseSqlAttempt({
            userSql: executed,
            question: currentQuestion,
            activeDb,
            sqliteError: msg,
          });
          setDiagnoses(diagList);
          if (shouldVerify) recordLearningAttempt(currentQuestion.id, false, diagList[0]);
        }
        if (window.innerWidth < 768) setMobileTab('results');
      };

      const client = workerClientRef.current;
      if (client) {
        void client.exec(activeDb.id, executed, { timeoutMs: 8000, maxRows: 1000 }).then((res) => {
          setIsRunning(false);
          if (res.ok) {
            finishWithResult(res.columns, res.values, res.executionTimeMs);
          } else {
            finishWithError(res.error, Boolean(res.cancelled || res.timedOut));
          }
        });
      } else {
        requestAnimationFrame(() => {
          const t0 = performance.now();
          try {
            const userRes = db!.exec(executed);
            const elapsed = Math.round(performance.now() - t0);
            finishWithResult(userRes?.[0]?.columns ?? [], userRes?.[0]?.values ?? [], elapsed);
          } catch (err) {
            finishWithError(err instanceof Error ? err.message : 'SQL execution failed.');
          } finally {
            setIsRunning(false);
          }
        });
      }
    },
    [sqlCode, currentQuestion, activeDb, handleSqlChange, markSolved, recordLearningAttempt]
  );

  // Preview top rows of any table without overwriting user draft or failing question check
  const handlePreviewTable = useCallback((tableName: string) => {
    const db = dbRef.current;
    if (!db) return;
    const t0 = performance.now();
    try {
      const res = db.exec(`SELECT * FROM ${tableName} LIMIT 8;`);
      const elapsed = Math.round(performance.now() - t0);
      setQueryResult({
        columns: res?.[0]?.columns ?? [],
        values: res?.[0]?.values ?? [],
        executionTimeMs: elapsed,
      });
      setIsResultPreview(true);
      setLastExecutedSql(null);
      setVerification({ state: 'idle' });
      if (window.innerWidth < 768) setMobileTab('results');
    } catch (err) {
      setQueryResult({
        columns: [],
        values: [],
        error: err instanceof Error ? err.message : 'Could not preview table.',
      });
      setIsResultPreview(true);
    }
  }, []);

  const handleSwitchMode = (mode: 'standard' | 'patterns') => {
    setPracticeMode(mode);
    setSelectedPatternId('all');
    setQuestionIndex(0);
    setQueryResult(null);
    setLastExecutedSql(null);
    setIsResultPreview(false);
    setVerification({ state: 'idle' });
    setTrackMenuOpen(false);
    const targetDb =
      mode === 'patterns'
        ? DATABASES.find((d) => d.id === 'enterprise') ?? DATABASES[1]
        : DATABASES[0];
    initDb(targetDb);
  };

  const handleOpenQuestionFromProgress = useCallback(
    (questionId: string, opts?: { blankRetry?: boolean }) => {
      const inPat = PATTERN_QUESTIONS.findIndex((q) => q.id === questionId);
      if (inPat !== -1) {
        setPracticeMode('patterns');
        setSelectedPatternId('all');
        setSelectedDifficulty('All');
        setQuestionIndex(inPat);
      } else {
        const inStd = SQL_PRACTICE_QUESTIONS.findIndex((q) => q.id === questionId);
        if (inStd !== -1) {
          setPracticeMode('standard');
          setSelectedPatternId('all');
          setSelectedDifficulty('All');
          setQuestionIndex(inStd);
        }
      }
      persistLearning((prev) => ({ ...prev, lastActiveQuestionId: questionId }));
      if (opts?.blankRetry) {
        setBlankRetryQId(questionId);
        setSqlCode('');
        setQueryResult(null);
        setVerification({ state: 'idle' });
      } else {
        setBlankRetryQId(null);
      }
      setProgressOpen(false);
      if (window.innerWidth < 768) setMobileTab('problem');
    },
    [persistLearning, setProgressOpen]
  );

  const handleApplyImport = useCallback(
    (payload: ExportBackupPayload, mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        const nextSolved = new Set(payload.legacy.solvedIds);
        const nextBm = new Set(payload.legacy.bookmarks);
        setSolvedIds(nextSolved);
        setSavedUserCode(payload.legacy.savedCode);
        savedCodeRef.current = payload.legacy.savedCode;
        setBookmarkedIds(nextBm);
        setLearningStore(payload.learning);
        saveLearningStore(payload.learning);
        try {
          localStorage.setItem('sql_terminal_solved_ids', JSON.stringify(Array.from(nextSolved)));
          localStorage.setItem('sql_terminal_saved_code', JSON.stringify(payload.legacy.savedCode));
          localStorage.setItem('sql_terminal_bookmarks', JSON.stringify(Array.from(nextBm)));
        } catch {
          // noop
        }
      } else {
        setSolvedIds((prev) => {
          const next = new Set([...prev, ...payload.legacy.solvedIds]);
          try { localStorage.setItem('sql_terminal_solved_ids', JSON.stringify(Array.from(next))); } catch { /* noop */ }
          return next;
        });
        setBookmarkedIds((prev) => {
          const next = new Set([...prev, ...payload.legacy.bookmarks]);
          try { localStorage.setItem('sql_terminal_bookmarks', JSON.stringify(Array.from(next))); } catch { /* noop */ }
          return next;
        });
        setSavedUserCode((prev) => {
          const next = { ...payload.legacy.savedCode, ...prev };
          savedCodeRef.current = next;
          try { localStorage.setItem('sql_terminal_saved_code', JSON.stringify(next)); } catch { /* noop */ }
          return next;
        });
        persistLearning((prev) => ({
          ...prev,
          attempts: [...prev.attempts, ...payload.learning.attempts].slice(-1000),
          questionMeta: { ...payload.learning.questionMeta, ...prev.questionMeta },
          revisionQueue: { ...payload.learning.revisionQueue, ...prev.revisionQueue },
          activeDays: { ...payload.learning.activeDays, ...prev.activeDays },
          revisionsCompleted: Math.max(prev.revisionsCompleted, payload.learning.revisionsCompleted),
        }));
      }
    },
    [persistLearning]
  );

  const handleSelectQuestionById = (id: string) => {
    setBlankRetryQId(null);
    persistLearning((prev) => ({ ...prev, lastActiveQuestionId: id }));
    const inFiltered = filteredQuestions.findIndex((q) => q.id === id);
    if (inFiltered !== -1) {
      setQuestionIndex(inFiltered);
      return;
    }
    setSelectedPatternId('all');
    setSelectedDifficulty('All');
    const pool = practiceMode === 'patterns' ? PATTERN_QUESTIONS : SQL_PRACTICE_QUESTIONS;
    const idx = pool.findIndex((q) => q.id === id);
    if (idx !== -1) setQuestionIndex(idx);
  };

  // Draggable vertical divider (left/right)
  const startVerticalResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const wrap = workspaceRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setLayout((prev) => ({
        ...prev,
        leftPct: Math.min(48, Math.max(22, Math.round(pct * 10) / 10)),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Draggable horizontal divider (editor/results)
  const startHorizontalResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const right = rightPaneRef.current;
    if (!right) return;
    const rect = right.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const pct = ((ev.clientY - rect.top) / rect.height) * 100;
      setResultsExpanded(false);
      setVisTempEditorPct(null);
      setLayout((prev) => ({
        ...prev,
        editorPct: Math.min(78, Math.max(28, Math.round(pct * 10) / 10)),
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Track progress stats (single compact counter in header!)
  const trackTotal =
    practiceMode === 'patterns' ? PATTERN_QUESTIONS.length : SQL_PRACTICE_QUESTIONS.length;
  const trackSolved = useMemo(() => {
    const pool = practiceMode === 'patterns' ? PATTERN_QUESTIONS : SQL_PRACTICE_QUESTIONS;
    return pool.filter((q) => solvedIds.has(q.id)).length;
  }, [practiceMode, solvedIds]);
  const progressPct = trackTotal > 0 ? Math.min(100, (trackSolved / trackTotal) * 100) : 0;

  const isLastOfList = questionIndex >= filteredQuestions.length - 1;
  const isStale = lastExecutedSql !== null && sqlCode !== lastExecutedSql;
  const isPreviouslySolved = Boolean(currentQuestion && solvedIds.has(currentQuestion.id));

  const handleCloseVisualize = useCallback(() => {
    setVisualizeOpen(false);
    setVisTempEditorPct(null); // Restore exact previous editor/results layout without mutating saved prefs!
    requestAnimationFrame(() => {
      if (window.innerWidth < 768) visualizeBtnMobRef.current?.focus();
      else visualizeBtnDeskRef.current?.focus();
    });
  }, []);

  const handleOpenVisualizeDesktop = useCallback(() => {
    setVisLaunchConfig((c) => ({ mode: undefined, exampleId: undefined, nonce: c.nonce + 1 }));
    setVisualizeOpen(true);
    setResultsExpanded(false);
    // Temporarily give the inline visualizer enough vertical room (show header + >= 3 rows)
    // without overwriting the user's saved layout preference!
    const rightH = rightPaneRef.current?.getBoundingClientRect().height ?? 760;
    const minVisPx = 490;
    const maxEditorPct = Math.max(24, Math.min(layout.editorPct, Math.round(((rightH - minVisPx) / rightH) * 100)));
    if (rightH > 560 && maxEditorPct < layout.editorPct) {
      setVisTempEditorPct(maxEditorPct);
    } else {
      setVisTempEditorPct(null);
    }
  }, [layout.editorPct]);

  const handleOpenGuidedExample = useCallback(
    (exampleId: string) => {
      setVisLaunchConfig((c) => ({ mode: 'examples', exampleId, nonce: c.nonce + 1 }));
      setVisualizeOpen(true);
      setResultsExpanded(false);
      if (window.innerWidth < 768) setMobileTab('results');
      else {
        const rightH = rightPaneRef.current?.getBoundingClientRect().height ?? 760;
        const minVisPx = 490;
        const maxEditorPct = Math.max(24, Math.min(layout.editorPct, Math.round(((rightH - minVisPx) / rightH) * 100)));
        if (rightH > 560 && maxEditorPct < layout.editorPct) setVisTempEditorPct(maxEditorPct);
      }
    },
    [layout.editorPct]
  );

  const handleUnderstandMistake = useCallback(() => {
    setRequestedProblemTab((p) => ({ tab: 'hints', nonce: (p?.nonce ?? 0) + 1 }));
    setIsFocusMode(false);
    if (window.innerWidth < 768) setMobileTab('problem');
  }, []);

  const handleFocusEditorLine = useCallback((line: number) => {
    setFocusLineReq((p) => ({ line, nonce: (p?.nonce ?? 0) + 1 }));
    if (window.innerWidth < 768) setMobileTab('editor');
  }, []);

  const handleSwitchModule = useCallback((next: LabModule) => {
    setActiveModule(next);
    saveActiveModule(next);
    setActiveNav((cur) => (cur === 'learn' && next !== 'pandas' ? 'learn' : 'practice'));
    setIsFocusMode(false);
  }, [setActiveNav]);

  const handlePySolvedChange = useCallback((solved: number, total: number) => {
    setPyProgress({ solved, total });
  }, []);

  const handlePyRuntimeChange = useCallback(
    (st: { state: 'loading' | 'ready' | 'error'; label: string }) => {
      setPyRuntime((prev) =>
        prev.state === st.state && prev.label === st.label ? prev : { state: st.state, label: st.label }
      );
    },
    []
  );

  const handlePdSolvedChange = useCallback((solved: number, total: number) => {
    setPdProgress({ solved, total });
  }, []);

  const handlePdRuntimeChange = useCallback(
    (st: { state: 'loading' | 'ready' | 'error'; label: string }) => {
      setPdRuntime((prev) =>
        prev.state === st.state && prev.label === st.label ? prev : { state: st.state, label: st.label }
      );
    },
    []
  );

  const handleOpenCrossLang = useCallback(
    (mod: LabModule, id: string) => {
      if (mod === 'python') {
        savePythonActiveQId(id);
        setActiveModule('python');
        saveActiveModule('python');
        setActiveNav('practice');
      } else if (mod === 'sql') {
        setActiveModule('sql');
        saveActiveModule('sql');
        setActiveNav('practice');
        const hitPat = PATTERN_QUESTIONS.findIndex((q) => q.id === id);
        if (hitPat >= 0) {
          setPracticeMode('patterns');
          setSelectedPatternId('all');
          setSelectedDifficulty('All');
          setQuestionIndex(hitPat);
        }
      }
    },
    [setActiveNav]
  );

  const handleNextQuestion = () => {
    if (!isLastOfList) setQuestionIndex((i) => i + 1);
    else handleSwitchMode(practiceMode === 'patterns' ? 'standard' : 'patterns');
  };

  const navigateHash = useCallback((hash: string) => {
    if (typeof window !== 'undefined' && window.location.hash !== `#${hash}`) {
      window.location.hash = hash;
    }
  }, []);

  const isBrowseShell = shellView === 'home' || shellView === 'hub' || shellView === 'saved' || (shellView === 'workspace' && activeNav === 'progress');

  const learnPyIds = useMemo(
    () => (pyLearnLessonsRaw as Array<{ exerciseIds: string[] }>).flatMap((l) => l.exerciseIds),
    []
  );
  const learnSqlIds = useMemo(
    () => (sqlLearnLessonsRaw as Array<{ exerciseIds: string[] }>).flatMap((l) => l.exerciseIds),
    []
  );
  const learnPyDone = useMemo(() => learnPyIds.filter((id) => learnSolvedIds.has(id)).length, [learnPyIds, learnSolvedIds]);
  const learnSqlDone = useMemo(() => learnSqlIds.filter((id) => learnSolvedIds.has(id)).length, [learnSqlIds, learnSolvedIds]);

  const homeCards = useMemo(
    () => [
      {
        id: 'sql' as const,
        name: 'SQL',
        description: 'Query databases, join tables and explore business metrics.',
        solved: solvedIds.size + learnSqlDone,
        total: CURRICULUM_COUNTS.sql.totalExercises,
        learnLessons: CURRICULUM_COUNTS.sql.lessons,
        learnTotal: CURRICULUM_COUNTS.sql.learnExercises,
        practiceTotal: CURRICULUM_COUNTS.sql.practiceExercises,
        tint: '#77b8ff',
      },
      {
        id: 'python' as const,
        name: 'Python',
        description: 'Build programming skills from your first line to data pipelines.',
        solved: pySolvedReal + learnPyDone,
        total: CURRICULUM_COUNTS.python.totalExercises,
        learnLessons: CURRICULUM_COUNTS.python.lessons,
        learnTotal: CURRICULUM_COUNTS.python.learnExercises,
        practiceTotal: CURRICULUM_COUNTS.python.practiceExercises,
        tint: '#ffcf64',
      },
      {
        id: 'pandas' as const,
        name: 'Pandas',
        description: 'Clean, combine and analyze data with DataFrames.',
        solved: pdSolvedReal,
        total: CURRICULUM_COUNTS.pandas.totalExercises,
        learnLessons: 0,
        learnTotal: 0,
        practiceTotal: CURRICULUM_COUNTS.pandas.practiceExercises,
        tint: '#b99afa',
      },
    ],
    [solvedIds.size, learnSqlDone, pySolvedReal, learnPyDone, pdSolvedReal]
  );

  const isReturningUser = solvedIds.size > 0 || pySolvedReal > 0 || pdSolvedReal > 0 || learnSolvedIds.size > 0 || Boolean(lastActivity);
  const recentActivityList = useMemo(() => {
    const out: MeaningfulActivity[] = [];
    if (lastActivity) out.push(lastActivity);
    // Append genuine latest attempts from learningStore without duplicating
    for (const a of [...learningStore.attempts].reverse()) {
      if (out.length >= 4) break;
      if (out.some((x) => x.tech === 'sql' && x.exerciseId === a.questionId)) continue;
      const q = [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS].find((item) => item.id === a.questionId);
      if (q) {
        out.push({
          tech: 'sql',
          kind: 'practice',
          exerciseId: q.id,
          title: q.title,
          topic: q.category.replace(/^Pattern \d+:\s*/, ''),
          completed: solvedIds.has(q.id) || a.passed,
          timestamp: a.timestamp,
        });
      }
    }
    return out;
  }, [lastActivity, learningStore.attempts, solvedIds]);

  const openActivityTarget = useCallback(
    (act: MeaningfulActivity) => {
      setLastHashOrigin('home');
      setActiveModule(act.tech);
      saveActiveModule(act.tech);
      if (act.kind === 'learn' && act.tech !== 'pandas') {
        setActiveNav('learn');
        setShellView('workspace');
        navigateHash(`learn/${act.tech}`);
      } else {
        if (act.tech === 'sql') handleOpenQuestionFromProgress(act.exerciseId);
        else if (act.tech === 'python') savePythonActiveQId(act.exerciseId);
        setActiveNav('practice');
        setShellView('workspace');
        navigateHash(`practice/${act.tech}`);
      }
    },
    [setActiveNav, handleOpenQuestionFromProgress, navigateHash]
  );

  const resumeTarget = useMemo(() => {
    if (lastActivity) {
      return {
        label: lastActivity.completed ? 'Continue learning' : 'Resume unfinished exercise',
        title: lastActivity.title,
        meta: `${lastActivity.tech.toUpperCase()} / ${lastActivity.topic || lastActivity.kind}${lastActivity.completed ? ' · Completed' : ' · Draft saved'}`,
        ctaLabel: lastActivity.completed ? 'Continue' : 'Resume exercise',
        onClick: () => openActivityTarget(lastActivity),
      };
    }
    if (learningStore.lastActiveQuestionId) {
      const hit = [...PATTERN_QUESTIONS, ...SQL_PRACTICE_QUESTIONS].find(
        (q) => q.id === learningStore.lastActiveQuestionId
      );
      if (hit) {
        return {
          label: 'Continue practice',
          title: hit.title,
          meta: `SQL / ${hit.category.replace(/^Pattern \d+:\s*/, '')}`,
          ctaLabel: 'Resume exercise',
          onClick: () => {
            setLastHashOrigin('home');
            setActiveModule('sql');
            saveActiveModule('sql');
            setActiveNav('practice');
            setShellView('workspace');
            handleOpenQuestionFromProgress(hit.id);
            navigateHash('practice/sql');
          },
        };
      }
    }
    return {
      label: isReturningUser ? 'Continue learning' : 'Start from zero',
      title: isReturningUser ? 'Pick up your Python journey' : 'Your First Python Program',
      meta: 'Python / Print statements · Lesson 01',
      ctaLabel: isReturningUser ? 'Resume lesson' : 'Start learning',
      onClick: () => {
        setLastHashOrigin('home');
        setActiveModule('python');
        saveActiveModule('python');
        setActiveNav('learn');
        setShellView('workspace');
        navigateHash('learn/python');
      },
    };
  }, [lastActivity, learningStore.lastActiveQuestionId, isReturningUser, setActiveNav, handleOpenQuestionFromProgress, navigateHash, openActivityTarget]);

  return (
    <div
      className="flex w-full flex-col overflow-hidden"
      style={{
        height: viewportHeight ? `${viewportHeight}px` : '100dvh',
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
      }}
    >
      {/* GLOBAL CLEAN BROWSE HEADER (Home | Progress | Saved) — matches SOZO-Home.png! */}
      {isBrowseShell ? (
        <header
          className="relative flex h-[64px] shrink-0 items-center justify-between border-b px-4 sm:px-7"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => { setShellView('home'); navigateHash('home'); setMobileBrowseMenu(false); }}
            className="flex shrink-0 items-center gap-2.5 text-[16px] font-semibold tracking-[-0.02em] cursor-pointer"
          >
            <SozoLogoMark size={26} />
            <span>
              <strong className="font-bold">SOZO</strong>{' '}
              <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>Data Lab</span>
            </span>
          </button>

          <nav aria-label="Global navigation" className="hidden md:flex items-center gap-1 h-full">
            {[
              { id: 'home', label: 'Home', icon: Home, active: shellView === 'home' || shellView === 'hub', onClick: () => { setShellView('home'); navigateHash('home'); } },
              { id: 'progress', label: 'Progress', icon: BarChart3, active: shellView === 'workspace' && activeNav === 'progress', onClick: () => { setActiveNav('progress'); setShellView('workspace'); navigateHash('progress'); } },
              { id: 'saved', label: 'Saved', icon: Bookmark, active: shellView === 'saved', onClick: () => { setShellView('saved'); navigateHash('saved'); } },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={item.active ? 'page' : undefined}
                  onClick={item.onClick}
                  className="relative flex h-full items-center gap-1.5 px-4 text-[13.5px] font-medium transition-colors cursor-pointer"
                  style={{ color: item.active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-[2px]"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="ide-icon-btn grid h-9 w-9 place-items-center rounded-[6px] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {shellView !== 'hub' && (
            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileBrowseMenu}
              onClick={() => setMobileBrowseMenu((v) => !v)}
              className="ide-icon-btn grid h-9 w-9 place-items-center rounded-[6px] md:hidden cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            )}
          </div>

          {mobileBrowseMenu && (
            <div
              className="absolute left-0 right-0 top-[64px] z-50 flex flex-wrap justify-center gap-2 border-b p-3 md:hidden"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              {[
                { label: 'Home', onClick: () => { setShellView('home'); navigateHash('home'); setMobileBrowseMenu(false); } },
                { label: 'Progress', onClick: () => { setActiveNav('progress'); setShellView('workspace'); navigateHash('progress'); setMobileBrowseMenu(false); } },
                { label: 'Saved', onClick: () => { setShellView('saved'); navigateHash('saved'); setMobileBrowseMenu(false); } },
              ].map((it) => (
                <button
                  key={it.label}
                  type="button"
                  onClick={it.onClick}
                  className="rounded-[5px] border px-3 py-1.5 text-[13px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          )}
        </header>
      ) : (
      /* Compact 54px Distraction-Free Workspace Header */
      <header
        className="flex min-h-[54px] shrink-0 items-center justify-between gap-2 border-b px-3 pt-[env(safe-area-inset-top)] sm:gap-3 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Left: Back to Hub/Home + Logo + Module selector */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              if (lastHashOrigin === 'hub') {
                setShellView('hub');
                navigateHash(`hub/${activeModule}`);
              } else {
                setShellView('home');
                navigateHash('home');
              }
            }}
            aria-label="Back to overview"
            className="ide-icon-btn inline-flex h-8 items-center gap-1 rounded-[5px] border px-2 text-[12px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <SozoLogoMark size={20} />
            <span className="hidden truncate text-[14.5px] font-semibold tracking-[-0.02em] sm:inline sm:text-[15px]">
              SOZO Data Lab
            </span>
          </div>

          {/* Compact Context Pill (Level 3 focused workspace — no redundant global selectors!) */}
          <span
            className="rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--accent)' }}
          >
            {activeModule} · {activeNav}
          </span>

          {/* Contextual Back-to-Questions link on native routes, or Track Dropdown on legacy root */}
          {activeModule === 'sql' && activeNav === 'practice' && routeOverride?.backToListHref && (
            <a
              href={routeOverride.backToListHref}
              className="ide-icon-btn hidden sm:inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2.5 text-[12px] font-medium"
              style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Questions</span>
            </a>
          )}
          {activeModule === 'sql' && activeNav === 'practice' && !routeOverride?.backToListHref && (
          <div ref={trackMenuRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setTrackMenuOpen((o) => !o)}
              aria-expanded={trackMenuOpen}
              className="ide-icon-btn inline-flex h-[32px] items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>{practiceMode === 'patterns' ? 'Interview patterns' : 'Standard practice'}</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {trackMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 top-[38px] z-50 w-[210px] rounded-[6px] border py-1 text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-header)',
                  borderColor: 'var(--border)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
                }}
              >
                {[
                  { id: 'patterns' as const, label: 'Interview patterns', meta: '200 Qs' },
                  { id: 'standard' as const, label: 'Standard practice', meta: '72 Qs' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSwitchMode(opt.id)}
                    className="ide-icon-btn flex w-full items-center justify-between px-3 py-2 text-left cursor-pointer"
                    style={{
                      color: practiceMode === opt.id ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {opt.meta}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Questions Drawer Button (SQL Practice only; Learn & Python use their own drawers) */}
          {activeModule === 'sql' && activeNav === 'practice' && (
            <button
              ref={questionsBtnRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open questions"
              className="ide-icon-btn inline-flex h-[36px] md:h-[32px] items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              title="Open question navigator (Ctrl+K)"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Questions</span>
            </button>
          )}

          {isFocusMode && (
            <button
              type="button"
              onClick={() => setIsFocusMode(false)}
              className="hidden md:inline-flex h-[30px] items-center gap-1.5 rounded-[5px] border px-2 text-[12px] font-medium cursor-pointer"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Problem</span>
            </button>
          )}
        </div>

        {/* Right: Single progress counter (Practice only) + settings */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {!interviewLocked && activeNav === 'practice' && (
          <div className="hidden items-center gap-2.5 xl:flex">
            <span
              className="font-mono text-[12px] tabular-nums"
              style={{ color: 'var(--text-secondary)' }}
            >
              {activeModule === 'python'
                ? `${pyProgress.solved} / ${pyProgress.total} solved`
                : activeModule === 'pandas'
                  ? `${pdProgress.solved} / ${pdProgress.total} solved`
                  : `${trackSolved} / ${trackTotal} solved`}
            </span>
            <div
              className="h-[3px] w-[72px] overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
              aria-hidden="true"
            >
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${
                    activeModule === 'python'
                      ? Math.min(100, (pyProgress.solved / Math.max(1, pyProgress.total)) * 100)
                      : activeModule === 'pandas'
                        ? Math.min(100, (pdProgress.solved / Math.max(1, pdProgress.total)) * 100)
                        : progressPct
                  }%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          </div>
          )}

          <FocusSettingsMenu
            theme={theme}
            fontSize={fontSize}
            isFocusMode={isFocusMode}
            solvedIds={solvedIds}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onFontSizeChange={setFontSize}
            onToggleFocus={() => setIsFocusMode((f) => !f)}
            onResetLayout={() => {
              setLayout(DEFAULT_LAYOUT);
              setResultsExpanded(false);
              setIsFocusMode(false);
              setActiveNav('practice');
            }}
            onOpenLearn={() => { setActiveNav('learn'); navigateHash(`learn/${activeModule === 'sql' ? 'sql' : 'python'}`); }}
            onOpenPractice={() => { setActiveNav('practice'); navigateHash(`practice/${activeModule}`); }}
            onOpenInterview={() => { setActiveNav('interview'); navigateHash(`interview/${activeModule}`); }}
            onOpenProgress={() => { setActiveNav('progress'); navigateHash('progress'); }}
            onReportProblem={
              activeModule === 'sql' && activeNav === 'practice' && !interviewLocked && currentQuestion
                ? () => setSqlReportOpen(true)
                : undefined
            }
          />
        </div>
      </header>
      )}

      {/* Mobile Primary Tab Switcher — Single Clean Row (SQL Practice only) */}
      {shellView === 'workspace' && activeModule === 'sql' && activeNav === 'practice' && (
      <nav
        aria-label="Workspace tabs"
        className="grid h-[42px] shrink-0 grid-cols-3 border-b md:hidden"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        {(['problem', 'editor', 'results'] as const).map((t) => {
          const active = mobileTab === t;
          return (
            <button
              key={t}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileTab(t)}
              className="relative flex items-center justify-center text-[13px] font-medium capitalize transition-colors duration-100 cursor-pointer"
              style={{
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {t}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 bottom-0 h-[2px]"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>
          );
        })}
      </nav>
      )}

      {/* Optional blank-retry restore strip (SQL only) */}
      {shellView === 'workspace' && activeModule === 'sql' && activeNav === 'practice' && blankRetryQId && currentQuestion?.id === blankRetryQId && savedUserCode[currentQuestion.id]?.trim() && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5 text-[12px]"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
        >
          <span>Blank retry mode — your previous saved draft is safe.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSqlCode(savedUserCode[currentQuestion.id]);
                setBlankRetryQId(null);
              }}
              className="rounded-[4px] border px-2 py-0.5 text-[11px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
            >
              Restore saved query
            </button>
            <button
              type="button"
              onClick={() => setBlankRetryQId(null)}
              className="text-[11px] hover:underline cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* HOME / HUB / SAVED / WORKSPACE VIEWS */}
      {shellView === 'home' ? (
        <SozoHomeView
          isReturningUser={isReturningUser}
          resumeTarget={resumeTarget}
          cards={homeCards}
          recentActivity={recentActivityList}
          onResumeActivity={openActivityTarget}
          onOpenHub={(mod) => {
            setActiveModule(mod);
            saveActiveModule(mod);
            setLastHashOrigin('hub');
            setShellView('hub');
            navigateHash(`hub/${mod}`);
          }}
        />
      ) : shellView === 'hub' ? (
        <SozoHubView
          tech={activeModule}
          counts={{
            learnLessons: CURRICULUM_COUNTS[activeModule].lessons,
            learnTotal: CURRICULUM_COUNTS[activeModule].learnExercises,
            learnSolved: activeModule === 'python' ? learnPyDone : activeModule === 'sql' ? learnSqlDone : 0,
            practiceTotal: CURRICULUM_COUNTS[activeModule].practiceExercises,
            practiceSolved: activeModule === 'python' ? pySolvedReal : activeModule === 'sql' ? solvedIds.size : pdSolvedReal,
            savedCount: savedItemsList.filter((i) => i.tech === activeModule).length,
            revisionDueCount: activeModule === 'sql' ? Object.keys(learningStore.revisionQueue).length : 0,
          }}
          continueInfo={
            lastActivity && lastActivity.tech === activeModule
              ? {
                  label: lastActivity.completed ? 'Last completed' : 'Continue unfinished',
                  title: lastActivity.title,
                  meta: `${lastActivity.kind === 'learn' ? 'Learn' : 'Practice'} · ${lastActivity.topic}`,
                  completed: lastActivity.completed,
                  cta: lastActivity.completed ? 'Open again' : 'Resume',
                  onClick: () => openActivityTarget(lastActivity),
                }
              : activeModule === 'pandas'
                ? {
                    label: 'Recommended start',
                    title: 'Return DataFrame row count',
                    meta: 'Pandas / DataFrame fundamentals',
                    completed: false,
                    cta: 'Start Practice',
                    onClick: () => { setLastHashOrigin('hub'); setActiveNav('practice'); setShellView('workspace'); navigateHash('practice/pandas'); },
                  }
                : {
                    label: 'Recommended start',
                    title: activeModule === 'python' ? 'Your First Python Program' : 'Databases, Tables and Rows',
                    meta: activeModule === 'python' ? 'Python / Lesson 01' : 'SQL / Lesson 01',
                    completed: false,
                    cta: 'Start learning',
                    onClick: () => { setLastHashOrigin('hub'); setActiveNav('learn'); setShellView('workspace'); navigateHash(`learn/${activeModule}`); },
                  }
          }
          recentItems={recentActivityList.filter((a) => a.tech === activeModule)}
          recommendedNextLesson={(() => {
            if (activeModule === 'pandas') return null;
            const list = (activeModule === 'python' ? pyLearnLessonsRaw : sqlLearnLessonsRaw) as Array<{ id: string; order: number; title: string; exerciseIds: string[] }>;
            const next = list.find((l) => l.exerciseIds.some((id) => !learnSolvedIds.has(id)));
            if (!next) return null;
            // Avoid duplicating the exact same lesson already shown as the hero Continue / Recommended card!
            const continueTitle =
              lastActivity && lastActivity.tech === activeModule
                ? lastActivity.title
                : activeModule === 'python'
                  ? 'Your First Python Program'
                  : 'Databases, Tables and Rows';
            if (next.title === continueTitle) return null;
            return {
              id: next.id,
              order: next.order,
              title: next.title,
              onClick: () => { setLastHashOrigin('hub'); setActiveNav('learn'); setShellView('workspace'); navigateHash(`learn/${activeModule}`); },
            };
          })()}
          onGoHome={() => { setShellView('home'); navigateHash('home'); }}
          onGoSaved={() => { setShellView('saved'); navigateHash('saved'); }}
          onGoProgress={() => { setActiveNav('progress'); setShellView('workspace'); navigateHash('progress'); }}
          onResumeActivity={openActivityTarget}
          onChangeTech={(t) => {
            setActiveModule(t);
            saveActiveModule(t);
            navigateHash(`hub/${t}`);
          }}
          onOpenLearn={() => {
            setLastHashOrigin('hub');
            setActiveNav('learn');
            setShellView('workspace');
            navigateHash(`learn/${activeModule === 'sql' ? 'sql' : 'python'}`);
          }}
          onOpenPractice={() => {
            setLastHashOrigin('hub');
            setActiveNav('practice');
            setShellView('workspace');
            navigateHash(`practice/${activeModule}`);
          }}
          onOpenInterview={() => {
            setLastHashOrigin('hub');
            setActiveNav('interview');
            setShellView('workspace');
            navigateHash(`interview/${activeModule}`);
          }}
        />
      ) : shellView === 'saved' ? (
        <SozoSavedView
          items={savedItemsList}
          onGoHome={() => { setShellView('home'); navigateHash('home'); }}
          onOpen={(it) => {
            setActiveModule(it.tech);
            saveActiveModule(it.tech);
            setLastHashOrigin('home');
            if (it.tech === 'sql') {
              handleOpenQuestionFromProgress(it.id);
            } else if (it.tech === 'python') {
              savePythonActiveQId(it.id);
            }
            setActiveNav('practice');
            setShellView('workspace');
            navigateHash(`practice/${it.tech}`);
          }}
        />
      ) : activeNav === 'learn' ? (
        <LearnShell
          initialTech={activeModule === 'sql' ? 'sql' : 'python'}
          theme={theme}
          fontSize={fontSize}
          wordWrap={wordWrap}
          onOpenPractice={(mod) => {
            handleSwitchModule(mod);
            setActiveNav('practice');
          }}
        />
      ) : activeModule === 'python' && activeNav === 'practice' ? (
        <PythonWorkspace
          fontSize={fontSize}
          isFocusMode={isFocusMode}
          onExitFocus={() => setIsFocusMode(false)}
          onSolvedCountChange={handlePySolvedChange}
          onRuntimeStatusChange={handlePyRuntimeChange}
          onCursorChange={setCursorPos}
        />
      ) : activeModule === 'pandas' && activeNav === 'practice' ? (
        <PandasWorkspace
          fontSize={fontSize}
          isFocusMode={isFocusMode}
          onSolvedCountChange={handlePdSolvedChange}
          onRuntimeStatusChange={handlePdRuntimeChange}
          onCursorChange={setCursorPos}
          onOpenCrossLang={handleOpenCrossLang}
        />
      ) : activeModule === 'python' && interviewOpen ? (
        <PythonInterviewShell
          fontSize={fontSize}
          onActiveLockChange={setInterviewLocked}
        />
      ) : activeModule === 'pandas' && interviewOpen ? (
        <PandasInterviewShell
          fontSize={fontSize}
          onActiveLockChange={setInterviewLocked}
        />
      ) : interviewOpen ? (
        <InterviewShell
          sqlModule={sqlModuleState}
          engineReady={engineReady}
          solvedIds={solvedIds}
          weakQuestionIds={new Set(
            Object.values(learningStore.questionMeta)
              .filter((m) => m.correctCount === 0 || m.lastMistakeTitle)
              .map((m) => m.questionId)
          )}
          fontSize={fontSize}
          wordWrap={wordWrap}
          onToggleWordWrap={handleToggleWordWrap}
          onActiveLockChange={setInterviewLocked}
          onPracticeQuestion={(qid) => {
            setActiveNav('practice');
            handleOpenQuestionFromProgress(qid);
          }}
          onOpenVisualizeFromReplay={(sql, qid) => {
            setActiveNav('practice');
            handleOpenQuestionFromProgress(qid);
            handleSqlChange(sql);
            setVisLaunchConfig((c) => ({ mode: 'query', exampleId: undefined, nonce: c.nonce + 1 }));
            setVisualizeOpen(true);
            if (window.innerWidth < 768) setMobileTab('results');
          }}
        />
      ) : progressOpen ? (
        <ProgressDashboard
          learningStore={learningStore}
          solvedIds={solvedIds}
          savedCode={savedUserCode}
          bookmarkedIds={bookmarkedIds}
          theme={theme}
          wordWrapPref={userWordWrapPref}
          storageError={storageError}
          corruptedWarning={corruptedWarning}
          onBack={() => setProgressOpen(false)}
          onOpenPythonLab={() => handleSwitchModule('python')}
          onOpenPandasLab={() => handleSwitchModule('pandas')}
          onOpenLearn={(tech) => {
            handleSwitchModule(tech);
            setActiveNav('learn');
          }}
          onOpenQuestion={handleOpenQuestionFromProgress}
          onPostponeRevision={(qid, days) => {
            persistLearning((prev) => {
              const entry = prev.revisionQueue[qid];
              if (!entry) return prev;
              return {
                ...prev,
                revisionQueue: { ...prev.revisionQueue, [qid]: postponeRevisionEntry(entry, days) },
              };
            });
          }}
          onAddManualRevision={(qid) => {
            persistLearning((prev) => ({
              ...prev,
              revisionQueue: {
                ...prev.revisionQueue,
                [qid]: {
                  questionId: qid,
                  dueDate: toLocalDateKey(),
                  intervalStep: 0,
                  reason: 'Added manually to your revision queue.',
                  lastUpdated: new Date().toISOString(),
                  manual: true,
                },
              },
            }));
          }}
          onRemoveRevision={(qid) => {
            persistLearning((prev) => {
              const nextQ = { ...prev.revisionQueue };
              delete nextQ[qid];
              return { ...prev, revisionQueue: nextQ };
            });
          }}
          onUpdateDailyGoal={(enabled, target) => {
            persistLearning((prev) => ({ ...prev, dailyGoal: { enabled, target } }));
          }}
          onRemoveMistake={(qid) => {
            persistLearning((prev) => {
              const old = prev.questionMeta[qid];
              if (!old) return prev;
              return {
                ...prev,
                questionMeta: {
                  ...prev.questionMeta,
                  [qid]: { ...old, lastMistakeTitle: undefined, lastMistakeCategory: undefined, mistakeResolved: true },
                },
              };
            });
          }}
          onApplyImport={handleApplyImport}
          onClearLearningHistory={() => {
            const empty = createEmptyLearningStore();
            setLearningStore(empty);
            saveLearningStore(empty);
          }}
          onResetAllProgress={() => {
            const empty = createEmptyLearningStore();
            setSolvedIds(new Set());
            setSavedUserCode({});
            savedCodeRef.current = {};
            setBookmarkedIds(new Set());
            setLearningStore(empty);
            setSqlCode('');
            setQueryResult(null);
            setVerification({ state: 'idle' });
            setDiagnoses([]);
            saveLearningStore(empty);
            try {
              localStorage.removeItem('sql_terminal_solved_ids');
              localStorage.removeItem('sql_terminal_saved_code');
              localStorage.removeItem('sql_terminal_bookmarks');
            } catch {
              // noop
            }
          }}
        />
      ) : (
      <main ref={workspaceRef} className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* DESKTOP & TABLET SPLIT VIEW (md+) */}
        <div className="hidden h-full w-full min-h-0 md:flex">
          {/* Left Panel: Problem & Schema */}
          {!isFocusMode && (
            <>
              <div
                style={{ width: `${layout.leftPct}%` }}
                className="h-full min-h-0 shrink-0 transition-[width] duration-150"
              >
                {currentQuestion ? (
                  <FocusProblemPanel
                    key={currentQuestion.id}
                    question={currentQuestion}
                    questionNumber={questionIndex + 1}
                    totalQuestions={filteredQuestions.length}
                    isSolved={isPreviouslySolved}
                    activeDb={activeDb}
                    hasUserDraft={Boolean(savedUserCode[currentQuestion.id]?.trim())}
                    requestedTab={requestedProblemTab}
                    diagnoses={diagnoses}
                    isDiagnosisStale={isStale}
                    onOpenGuidedExample={handleOpenGuidedExample}
                    onFocusEditorLine={handleFocusEditorLine}
                    onHintRevealed={handleHintRevealed}
                    onSolutionViewed={handleSolutionViewed}
                    onPrev={() => setQuestionIndex((i) => Math.max(0, i - 1))}
                    onNext={() =>
                      setQuestionIndex((i) => Math.min(filteredQuestions.length - 1, i + 1))
                    }
                    onPreviewTable={handlePreviewTable}
                    onLoadSolution={(sol) => handleSqlChange(sol)}
                  />
                ) : (
                  <FocusProblemSkeleton />
                )}
              </div>

              {/* Draggable Vertical Divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize problem panel"
                onPointerDown={startVerticalResize}
                className="group relative z-10 w-[5px] shrink-0 -ml-[2px] cursor-col-resize select-none"
              >
                <div
                  className="mx-auto h-full w-px transition-colors group-hover:w-[2px]"
                  style={{ backgroundColor: 'transparent' }}
                />
              </div>
            </>
          )}

          {/* Right Panel: Editor (top) + Results (bottom) */}
          <div ref={rightPaneRef} className="flex min-w-0 flex-1 flex-col min-h-0">
            <div
              style={{
                height: resultsExpanded
                  ? '24%'
                  : `${visTempEditorPct ?? layout.editorPct}%`,
              }}
              className="min-h-[140px] shrink-0 transition-[height] duration-150"
            >
              <FocusSqlEditor
                sql={sqlCode}
                activeDb={activeDb}
                fontSize={fontSize}
                wordWrap={wordWrap}
                isRunning={isRunning}
                isFocusMode={isFocusMode}
                engineReady={engineReady}
                diagnosticLine={!isStale ? (diagnoses[0]?.errorLine ?? null) : null}
                focusLineRequest={focusLineReq}
                onChange={handleSqlChange}
                onToggleWordWrap={handleToggleWordWrap}
                onCancel={handleCancelQuery}
                onRun={() => {
                  setVisualizeOpen(false);
                  executeQuery(false);
                }}
                onCheck={() => {
                  setVisualizeOpen(false);
                  executeQuery(true);
                }}
                onVisualize={handleOpenVisualizeDesktop}
                visualizeBtnRef={visualizeBtnDeskRef}
                onReset={() => {
                  handleSqlChange('');
                  setQueryResult(null);
                  setLastExecutedSql(null);
                  setIsResultPreview(false);
                  setVerification({ state: 'idle' });
                }}
                onToggleFocus={() => setIsFocusMode((f) => !f)}
                onCursorChange={setCursorPos}
              />
            </div>

            {/* Draggable Horizontal Divider */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize results panel"
              onPointerDown={startHorizontalResize}
              className="group relative z-10 flex h-[8px] shrink-0 cursor-row-resize items-center justify-center select-none"
              style={{ backgroundColor: 'var(--bg-header)' }}
            >
              <span
                className="h-[3px] w-10 rounded-full transition-colors"
                style={{ backgroundColor: 'var(--border)' }}
              />
            </div>

            <div className="min-h-[120px] flex-1 overflow-hidden">
              {visualizeOpen ? (
                <SqlVisualizerPanel
                  key={visLaunchConfig.nonce}
                  userSql={sqlCode}
                  practiceDb={practiceDbState}
                  sqlModule={sqlModuleState}
                  questionId={currentQuestion?.id ?? 'none'}
                  initialMode={visLaunchConfig.mode}
                  initialExampleId={visLaunchConfig.exampleId}
                  onBackToResults={handleCloseVisualize}
                  onClose={handleCloseVisualize}
                />
              ) : (
                <FocusResultsPanel
                  result={queryResult}
                  expectedResult={expectedResult}
                  verification={verification}
                  isPreviouslySolved={isPreviouslySolved}
                  isStale={isStale}
                  isPreview={isResultPreview}
                  isLoading={isRunning}
                  isExpanded={resultsExpanded}
                  onToggleExpand={() => setResultsExpanded((x) => !x)}
                  onUnderstandMistake={diagnoses.length > 0 && !isStale ? handleUnderstandMistake : undefined}
                  onNextQuestion={handleNextQuestion}
                  nextLabel={isLastOfList ? 'Switch track' : 'Next question'}
                />
              )}
            </div>
          </div>
        </div>

        {/* MOBILE SINGLE-PANE WORKSPACE (< md) */}
        <div className="flex h-full w-full min-h-0 flex-col md:hidden">
          {mobileTab === 'problem' && (
            <div className="h-full min-h-0 w-full">
              {currentQuestion ? (
                <FocusProblemPanel
                  key={currentQuestion.id}
                  isMobileView
                  question={currentQuestion}
                  questionNumber={questionIndex + 1}
                  totalQuestions={filteredQuestions.length}
                  isSolved={isPreviouslySolved}
                  activeDb={activeDb}
                  hasUserDraft={Boolean(savedUserCode[currentQuestion.id]?.trim())}
                  onPrev={() => setQuestionIndex((i) => Math.max(0, i - 1))}
                  onNext={() =>
                    setQuestionIndex((i) => Math.min(filteredQuestions.length - 1, i + 1))
                  }
                  onPreviewTable={handlePreviewTable}
                  onLoadSolution={(sol) => {
                    handleSqlChange(sol);
                    setMobileTab('editor');
                  }}
                />
              ) : (
                <FocusProblemSkeleton />
              )}
            </div>
          )}

          {mobileTab === 'editor' && (
            <div className="h-full min-h-0 w-full">
              <FocusSqlEditor
                sql={sqlCode}
                activeDb={activeDb}
                fontSize={Math.max(14, fontSize - 1)}
                wordWrap={wordWrap}
                isRunning={isRunning}
                isFocusMode={false}
                engineReady={engineReady}
                diagnosticLine={!isStale ? (diagnoses[0]?.errorLine ?? null) : null}
                focusLineRequest={focusLineReq}
                onChange={handleSqlChange}
                onToggleWordWrap={handleToggleWordWrap}
                onCancel={handleCancelQuery}
                onRun={() => {
                  setVisualizeOpen(false);
                  executeQuery(false);
                }}
                onCheck={() => {
                  setVisualizeOpen(false);
                  executeQuery(true);
                }}
                onVisualize={handleOpenVisualizeDesktop}
                visualizeBtnRef={visualizeBtnDeskRef}
                onReset={() => {
                  handleSqlChange('');
                  setQueryResult(null);
                  setLastExecutedSql(null);
                  setIsResultPreview(false);
                  setVerification({ state: 'idle' });
                }}
                onToggleFocus={() => {}}
                onCursorChange={setCursorPos}
              />
            </div>
          )}

          {mobileTab === 'results' && (
            <div className="h-full min-h-0 w-full">
              {visualizeOpen ? (
                <SqlVisualizerPanel
                  key={visLaunchConfig.nonce}
                  isMobileView
                  userSql={sqlCode}
                  practiceDb={practiceDbState}
                  sqlModule={sqlModuleState}
                  questionId={currentQuestion?.id ?? 'none'}
                  initialMode={visLaunchConfig.mode}
                  initialExampleId={visLaunchConfig.exampleId}
                  onBackToResults={handleCloseVisualize}
                  onClose={handleCloseVisualize}
                />
              ) : (
                <FocusResultsPanel
                  isMobileView
                  result={queryResult}
                  expectedResult={expectedResult}
                  verification={verification}
                  isPreviouslySolved={isPreviouslySolved}
                  isStale={isStale}
                  isPreview={isResultPreview}
                  isLoading={isRunning}
                  isExpanded={false}
                  onToggleExpand={() => {}}
                  onOpenVisualize={() => {
                    setVisLaunchConfig((c) => ({ mode: undefined, exampleId: undefined, nonce: c.nonce + 1 }));
                    setVisualizeOpen(true);
                  }}
                  onUnderstandMistake={diagnoses.length > 0 && !isStale ? handleUnderstandMistake : undefined}
                  visualizeBtnRef={visualizeBtnMobRef}
                  onNextQuestion={() => {
                    handleNextQuestion();
                    setMobileTab('problem');
                  }}
                  nextLabel={isLastOfList ? 'Switch track' : 'Next question'}
                />
              )}
            </div>
          )}
        </div>
      </main>
      )}

      {/* Compact 32px Status Bar (Practice / Interview only — hidden on Home/Hub/Saved/Progress/Learn) */}
      {!isBrowseShell && activeNav !== 'learn' && (
      <footer
        className="flex min-h-[32px] shrink-0 items-center justify-between gap-3 border-t px-3 pb-[env(safe-area-inset-bottom)] font-mono text-[12px] sm:px-4"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border)',
          color: 'var(--text-secondary)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="h-[6px] w-[6px] shrink-0 rounded-full"
            style={{
              backgroundColor:
                activeModule === 'python' && activeNav === 'practice'
                  ? pyRuntime.state === 'error'
                    ? 'var(--error)'
                    : pyRuntime.state === 'ready'
                      ? 'var(--accent)'
                      : 'var(--warn)'
                  : activeModule === 'pandas' && activeNav === 'practice'
                    ? pdRuntime.state === 'error'
                      ? 'var(--error)'
                      : pdRuntime.state === 'ready'
                        ? 'var(--accent)'
                        : 'var(--warn)'
                    : engineError
                      ? 'var(--error)'
                      : engineReady
                        ? 'var(--accent)'
                        : 'var(--warn)',
            }}
          />
          <span className="truncate">
            {activeModule === 'python' && activeNav === 'practice'
              ? pyRuntime.label
              : activeModule === 'pandas' && activeNav === 'practice'
                ? pdRuntime.label
                : activeModule === 'python' && activeNav === 'interview'
                  ? 'Python 3.12 · Mock interview sandbox'
                  : activeModule === 'pandas' && activeNav === 'interview'
                    ? 'Pandas 2.2 · Mock interview sandbox'
                    : engineError
                      ? `SQLite error · ${engineError}`
                      : engineReady
                        ? 'SQLite · Runs locally'
                        : 'Loading SQLite…'}
          </span>
        </div>

        <span className="shrink-0 tabular-nums">
          Ln {cursorPos.line}, Col {cursorPos.col}
        </span>
      </footer>
      )}

      {/* Slide-In Question Navigator Drawer */}
      <FocusQuestionDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        practiceMode={practiceMode}
        selectedPatternId={selectedPatternId}
        selectedDifficulty={selectedDifficulty}
        activeQuestionId={currentQuestion?.id}
        solvedIds={solvedIds}
        bookmarkedIds={bookmarkedIds}
        onSwitchMode={handleSwitchMode}
        onSelectPattern={(pid) => {
          setSelectedPatternId(pid);
          setQuestionIndex(0);
        }}
        onSelectDifficulty={(d) => {
          setSelectedDifficulty(d);
          setQuestionIndex(0);
        }}
        onToggleBookmark={handleToggleBookmark}
        onSelectQuestion={handleSelectQuestionById}
        triggerRef={questionsBtnRef}
      />

      {currentQuestion && !interviewLocked && (
        <ReportProblemDialog
          open={sqlReportOpen}
          onClose={() => setSqlReportOpen(false)}
          tech="sql"
          mode="practice"
          questionId={currentQuestion.id}
          questionTitle={currentQuestion.title}
          currentCode={sqlCode}
          visibleOutput={
            queryResult
              ? `${queryResult.columns.join(', ')}\n${queryResult.values.slice(0, 10).map((r) => r.join(', ')).join('\n')}`
              : verification.message || ''
          }
        />
      )}
    </div>
  );
}
