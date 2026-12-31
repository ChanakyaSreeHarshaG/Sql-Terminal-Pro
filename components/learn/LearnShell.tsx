'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  Eye,
  Flag,
  Lightbulb,
  Menu,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import pyLessonsRaw from '@/data/learn/python/lessons.json';
import pyQuestionsRaw from '@/data/learn/python/questions.json';
import pySolutionsRaw from '@/data/learn/python/solutions.json';
import sqlLessonsRaw from '@/data/learn/sql/lessons.json';
import sqlQuestionsRaw from '@/data/learn/sql/questions.json';
import { LEARN_SQL_SCHEMA_SQL, LEARN_SQL_TABLES } from '@/data/learn/sql/schema';
import {
  loadLearnProgress,
  markLearnExerciseCompleted,
  markLessonOpened,
  saveLearnProgress,
} from '@/lib/learn/storage';
import { saveLastActivity } from '@/lib/learn/format';
import { diagnoseBeginnerPythonError, diagnoseBeginnerSqlError, type BeginnerCoachFeedback } from '@/lib/learn/beginnerCoach';
import { buildBeginnerSqlVisualization, type BeginnerSqlVizResult } from '@/lib/learn/sqlBeginnerViz';
import type {
  BeginnerTraceStep,
  LearnLessonSpec,
  LearnProgressV1,
  LearnPythonExercise,
  LearnPythonSolution,
  LearnSqlExercise,
  LearnTech,
  ProgramEvalResult,
} from '@/lib/learn/types';
import { PythonSandboxClient } from '@/lib/python/runnerClient';
import { compareQueryResults } from '@/lib/sqlUtils';
import { LEARN_SQL_SECONDARY_FIXTURES } from '@/lib/validation/secondaryFixtures';
import { PYTHON_LEARN_LESSONS, SQL_LEARN_LESSONS } from '@/lib/curriculum/registry';
import PythonCodeEditor from '@/components/python/PythonCodeEditor';
import LearnRoadmap from './LearnRoadmap';
import PythonBeginnerVizModal from './PythonBeginnerVizModal';
import SqlBeginnerVizModal from './SqlBeginnerVizModal';
import ReportProblemDialog from '@/components/feedback/ReportProblemDialog';

const PY_LESSONS = pyLessonsRaw as unknown as LearnLessonSpec[];
const PY_QUESTIONS = pyQuestionsRaw as unknown as LearnPythonExercise[];
const PY_SOLUTIONS = pySolutionsRaw as unknown as Record<string, LearnPythonSolution>;
const SQL_LESSONS = sqlLessonsRaw as unknown as LearnLessonSpec[];
const SQL_QUESTIONS = sqlQuestionsRaw as unknown as LearnSqlExercise[];

type LeftTab = 'concept' | 'task' | 'hints' | 'solution';
type BottomTab = 'input' | 'output' | 'expected' | 'compare';
type MobileTab = 'lesson' | 'editor' | 'output';

interface SqlDbInstance {
  run: (sql: string) => void;
  exec: (sql: string) => { columns: string[]; values: (string | number | null)[][] }[];
  close?: () => void;
}

interface LearnShellProps {
  initialTech: LearnTech;
  initialLessonId?: string;
  initialExerciseId?: string;
  theme: 'dark' | 'light';
  fontSize: number;
  wordWrap: boolean;
  onOpenPractice: (module: 'sql' | 'python', questionId?: string) => void;
}

function getLessonSlug(tech: LearnTech, lessonId: string): string {
  const list = tech === 'sql' ? SQL_LEARN_LESSONS : PYTHON_LEARN_LESSONS;
  return list.find((l) => l.id === lessonId)?.slug ?? lessonId;
}

export default function LearnShell({
  initialTech,
  initialLessonId,
  initialExerciseId,
  fontSize,
  wordWrap,
  onOpenPractice,
}: LearnShellProps) {
  const [tech, setTech] = useState<LearnTech>(initialTech);
  const hasExplicitRouteTarget = Boolean(initialLessonId || initialExerciseId);
  const [view, setView] = useState<'roadmap' | 'lesson'>(hasExplicitRouteTarget ? 'lesson' : 'roadmap');
  const [progress, setProgress] = useState<LearnProgressV1>(() => loadLearnProgress());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const lessons = tech === 'python' ? PY_LESSONS : SQL_LESSONS;
  const [activeLessonId, setActiveLessonId] = useState<string>(() => {
    const list = initialTech === 'python' ? PY_LESSONS : SQL_LESSONS;
    if (initialLessonId && list.some((l) => l.id === initialLessonId)) return initialLessonId;
    if (initialExerciseId) {
      const owner = list.find((l) => l.exerciseIds.includes(initialExerciseId));
      if (owner) return owner.id;
    }
    const saved = loadLearnProgress().lastActiveLessonId[initialTech];
    return saved && list.some((l) => l.id === saved) ? saved : list[0].id;
  });
  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) ?? lessons[0],
    [lessons, activeLessonId]
  );

  const [activeExIdx, setActiveExIdx] = useState<number>(() => {
    if (!initialExerciseId) return 0;
    const list = initialTech === 'python' ? PY_LESSONS : SQL_LESSONS;
    const les = (initialLessonId && list.find((l) => l.id === initialLessonId)) || list.find((l) => l.exerciseIds.includes(initialExerciseId));
    if (!les) return 0;
    const idx = les.exerciseIds.indexOf(initialExerciseId);
    return idx >= 0 ? idx : 0;
  });
  const activeExerciseId = activeLesson.exerciseIds[activeExIdx] ?? activeLesson.exerciseIds[0];

  // Keep browser URL synchronized with active tech / lesson / exercise (supports deep links, refresh, Back/Forward!)
  const pushLearnUrl = useCallback(
    (nextTech: LearnTech, nextView: 'roadmap' | 'lesson', lessonId?: string, exerciseId?: string, mode: 'push' | 'replace' = 'push') => {
      if (typeof window === 'undefined') return;
      const target =
        nextView === 'roadmap' || !lessonId
          ? `/${nextTech}/learn`
          : exerciseId
            ? `/${nextTech}/learn/${getLessonSlug(nextTech, lessonId)}/${exerciseId}`
            : `/${nextTech}/learn/${getLessonSlug(nextTech, lessonId)}`;
      if (window.location.pathname === target) return;
      try {
        if (mode === 'replace') window.history.replaceState(null, '', target);
        else window.history.pushState(null, '', target);
      } catch {
        // Ignore history restrictions
      }
    },
    []
  );

  const pyEx = useMemo(
    () => (tech === 'python' ? PY_QUESTIONS.find((q) => q.id === activeExerciseId) ?? PY_QUESTIONS[0] : null),
    [tech, activeExerciseId]
  );
  const sqlEx = useMemo(
    () => (tech === 'sql' ? SQL_QUESTIONS.find((q) => q.id === activeExerciseId) ?? SQL_QUESTIONS[0] : null),
    [tech, activeExerciseId]
  );

  const [leftTab, setLeftTab] = useState<LeftTab>('concept');
  const [bottomTab, setBottomTab] = useState<BottomTab>('output');
  const [mobileTab, setMobileTab] = useState<MobileTab>('lesson');

  // Hints / Solution / Knowledge Check / Special Formats
  const [hintsShown, setHintsShown] = useState(0);
  const [solutionRevealed, setSolutionRevealed] = useState(false);
  const [kcChoice, setKcChoice] = useState<number | null>(null);
  const [mcqChoice, setMcqChoice] = useState<number | null>(null);
  const [predictText, setPredictText] = useState('');
  const [arrangeOrder, setArrangeOrder] = useState<string[]>([]);
  const [showAllTables, setShowAllTables] = useState(false);

  // Try Example sandbox (NEVER overwrites learner drafts or marks solved!)
  const [exampleSandbox, setExampleSandbox] = useState<{
    active: boolean;
    code: string;
    stdin: string;
  }>({ active: false, code: '', stdin: '' });

  // Editor & stdin state
  const [code, setCode] = useState('');
  const [stdinText, setStdinText] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [pyStatus, setPyStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [evalMsg, setEvalMsg] = useState<{ ok: boolean; title: string; detail?: string } | null>(null);
  const [pyOut, setPyOut] = useState<string>('');
  const [pyRes, setPyRes] = useState<ProgramEvalResult | null>(null);
  const [sqlOut, setSqlOut] = useState<{ columns: string[]; values: (string | number | null)[][] } | null>(null);
  const [sqlExp, setSqlExp] = useState<{ columns: string[]; values: (string | number | null)[][] } | null>(null);
  const [coach, setCoach] = useState<BeginnerCoachFeedback | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  // Visualizers
  const [pyViz, setPyViz] = useState<{
    open: boolean;
    steps: BeginnerTraceStep[];
    truncated: boolean;
    error: string | null;
    code: string;
    stdin: string;
  }>({ open: false, steps: [], truncated: false, error: null, code: '', stdin: '' });
  const [sqlViz, setSqlViz] = useState<{ open: boolean; result: BeginnerSqlVizResult | null }>({
    open: false,
    result: null,
  });

  const pyClientRef = useRef<PythonSandboxClient | null>(null);
  const sqlDbRef = useRef<SqlDbInstance | null>(null);

  // Sync tech / deep-link props softly (EXPLICIT route target ALWAYS overrides stored default!)
  useEffect(() => {
    queueMicrotask(() => {
      setTech(initialTech);
      const list = initialTech === 'python' ? PY_LESSONS : SQL_LESSONS;
      if (initialLessonId || initialExerciseId) {
        const les =
          (initialLessonId && list.find((l) => l.id === initialLessonId)) ||
          (initialExerciseId && list.find((l) => l.exerciseIds.includes(initialExerciseId))) ||
          list[0];
        const exIdx = initialExerciseId ? Math.max(0, les.exerciseIds.indexOf(initialExerciseId)) : 0;
        setActiveLessonId(les.id);
        setActiveExIdx(exIdx);
        setView('lesson');
      } else {
        const saved = loadLearnProgress().lastActiveLessonId[initialTech];
        setActiveLessonId(saved && list.some((l) => l.id === saved) ? saved : list[0].id);
        setActiveExIdx(0);
        setView('roadmap');
      }
      setExampleSandbox({ active: false, code: '', stdin: '' });
    });
  }, [initialTech, initialLessonId, initialExerciseId]);

  // Browser Back / Forward sync for Learn routes
  useEffect(() => {
    const onPop = () => {
      const parts = window.location.pathname.split('/').filter(Boolean);
      if (parts[1] !== 'learn') return;
      const urlTech: LearnTech = parts[0] === 'sql' ? 'sql' : 'python';
      const slugList = urlTech === 'sql' ? SQL_LEARN_LESSONS : PY_LESSONS;
      setTech(urlTech);
      if (parts.length <= 2) {
        setView('roadmap');
        return;
      }
      const slug = parts[2];
      const exId = parts[3];
      const meta = (urlTech === 'sql' ? SQL_LEARN_LESSONS : PYTHON_LEARN_LESSONS).find((l) => l.slug === slug);
      const les = (meta && (urlTech === 'sql' ? SQL_LESSONS : PY_LESSONS).find((l) => l.id === meta.id)) || slugList[0];
      setActiveLessonId(les.id);
      setActiveExIdx(exId ? Math.max(0, les.exerciseIds.indexOf(exId)) : 0);
      setView('lesson');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Load current exercise draft, stdin & reset ephemeral state on exercise switch
  useEffect(() => {
    queueMicrotask(() => {
      const store = loadLearnProgress();
      const id = activeExerciseId;
      if (tech === 'python' && pyEx) {
        setCode(store.drafts[id] ?? pyEx.starter ?? '');
        setStdinText(store.customStdin[id] ?? pyEx.tests[0]?.stdin ?? '');
        setArrangeOrder(pyEx.arrangeLines ? [...pyEx.arrangeLines] : []);
      } else if (tech === 'sql' && sqlEx) {
        setCode(store.drafts[id] ?? sqlEx.starter ?? '');
        setStdinText('');
        setArrangeOrder(sqlEx.arrangeLines ? [...sqlEx.arrangeLines] : []);
      }
      setHintsShown(0);
      setSolutionRevealed(false);
      setKcChoice(null);
      setMcqChoice(null);
      setPredictText('');
      setEvalMsg(null);
      setCoach(null);
      setPyOut('');
      setPyRes(null);
      setSqlOut(null);
      setSqlExp(null);
      setExampleSandbox({ active: false, code: '', stdin: '' });
    });
  }, [tech, activeExerciseId, pyEx, sqlEx]);

  // Persist progress changes
  const updateProgress = useCallback((fn: (p: LearnProgressV1) => LearnProgressV1) => {
    setProgress((prev) => {
      const next = fn(prev);
      saveLearnProgress(next);
      return next;
    });
  }, []);

  // Ensure lazy local SQLite DB (only when needed for SQL exercises/visualizers)
  const ensureSqlDb = useCallback(async (): Promise<SqlDbInstance | null> => {
    if (sqlDbRef.current) return sqlDbRef.current;
    try {
      const win = window as unknown as {
        initSqlJs?: (cfg: { locateFile: (f: string) => string }) => Promise<{ Database: new () => SqlDbInstance }>;
      };
      if (!win.initSqlJs) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/vendor/sqljs/sql-wasm.js';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Failed to load SQLite WASM.'));
          document.head.appendChild(s);
        });
      }
      const SQL = await win.initSqlJs!({ locateFile: (f: string) => `/vendor/sqljs/${f}` });
      const db = new SQL.Database();
      db.run(LEARN_SQL_SCHEMA_SQL);
      sqlDbRef.current = db;
      return db;
    } catch {
      return null;
    }
  }, []);

  // Ensure lazy Python sandbox (never loads while merely reading lessons!)
  const ensurePyClient = useCallback(async (): Promise<PythonSandboxClient | null> => {
    if (!pyClientRef.current) pyClientRef.current = new PythonSandboxClient();
    setPyStatus('loading');
    const r = await pyClientRef.current.init({ lockImmediately: true });
    if (r.ok) {
      setPyStatus('ready');
      return pyClientRef.current;
    }
    setPyStatus('error');
    setCoach(diagnoseBeginnerPythonError(r.error ?? 'Failed to initialize Python runtime.'));
    return null;
  }, []);

  const handleOpenLesson = useCallback(
    (lessonId: string) => {
      const list = tech === 'python' ? PY_LESSONS : SQL_LESSONS;
      const targetLesson = list.find((l) => l.id === lessonId);
      const firstEx = targetLesson?.exerciseIds[0];
      setActiveLessonId(lessonId);
      setActiveExIdx(0);
      setLeftTab('concept');
      setView('lesson');
      setDrawerOpen(false);
      updateProgress((p) => markLessonOpened(p, tech, lessonId));
      pushLearnUrl(tech, 'lesson', lessonId, firstEx, 'push');
    },
    [tech, updateProgress, pushLearnUrl]
  );

  const handleCodeChange = useCallback(
    (val: string) => {
      if (exampleSandbox.active) {
        setExampleSandbox((s) => ({ ...s, code: val }));
        return;
      }
      setCode(val);
      updateProgress((p) => ({
        ...p,
        drafts: { ...p.drafts, [activeExerciseId]: val },
      }));
      saveLastActivity({
        tech,
        kind: 'learn',
        exerciseId: activeExerciseId,
        lessonId: activeLesson.id,
        title: tech === 'python' ? (pyEx?.title ?? activeLesson.title) : (sqlEx?.title ?? activeLesson.title),
        topic: activeLesson.title,
        completed: progress.completedIds.includes(activeExerciseId),
        timestamp: new Date().toISOString(),
      });
    },
    [exampleSandbox.active, activeExerciseId, updateProgress, tech, activeLesson, pyEx, sqlEx, progress.completedIds]
  );

  const handleStdinChange = useCallback(
    (val: string) => {
      if (exampleSandbox.active) {
        setExampleSandbox((s) => ({ ...s, stdin: val }));
        return;
      }
      setStdinText(val);
      updateProgress((p) => ({
        ...p,
        customStdin: { ...p.customStdin, [activeExerciseId]: val },
      }));
    },
    [exampleSandbox.active, activeExerciseId, updateProgress]
  );

  const handleTryExample = useCallback(() => {
    const we = activeLesson.workedExample;
    setExampleSandbox({
      active: true,
      code: we.code,
      stdin: we.stdin ?? '',
    });
    setEvalMsg(null);
    setCoach(null);
    setPyOut('');
    setSqlOut(null);
    setMobileTab('editor');
  }, [activeLesson]);

  const handleRunOrCheck = useCallback(
    async (mode: 'run' | 'check') => {
      setEvalMsg(null);
      setCoach(null);
      setMobileTab('output');
      setBottomTab('output');

      const curCode = exampleSandbox.active
        ? exampleSandbox.code
        : tech === 'python' && pyEx?.format === 'arrange'
          ? arrangeOrder.join('\n')
          : code;
      const curStdin = exampleSandbox.active ? exampleSandbox.stdin : stdinText;

      // Special non-code formats (MCQ / Predict)
      if (!exampleSandbox.active && tech === 'python' && pyEx?.format === 'mcq') {
        if (mcqChoice === null) {
          setEvalMsg({ ok: false, title: 'Select an answer option first.' });
          return;
        }
        const ok = mcqChoice === pyEx.correctOptionIndex;
        setEvalMsg({ ok, title: ok ? 'Correct!' : 'Not quite — try again.', detail: ok ? pyEx.learningSummary : pyEx.hints[0] });
        if (ok && mode === 'check') updateProgress((p) => markLearnExerciseCompleted(p, pyEx.id));
        return;
      }
      if (!exampleSandbox.active && tech === 'sql' && sqlEx?.format === 'mcq') {
        if (mcqChoice === null) {
          setEvalMsg({ ok: false, title: 'Select an answer option first.' });
          return;
        }
        const ok = mcqChoice === sqlEx.correctOptionIndex;
        setEvalMsg({ ok, title: ok ? 'Correct!' : 'Not quite — try again.', detail: ok ? sqlEx.learningSummary : sqlEx.hints[0] });
        if (ok && mode === 'check') updateProgress((p) => markLearnExerciseCompleted(p, sqlEx.id));
        return;
      }
      if (!exampleSandbox.active && tech === 'python' && pyEx?.format === 'predict') {
        const cleanA = predictText.replace(/\r\n/g, '\n').trim();
        const cleanB = (pyEx.expectedPrediction ?? '').replace(/\r\n/g, '\n').trim();
        const ok = cleanA === cleanB;
        setEvalMsg({
          ok,
          title: ok ? 'Correct prediction!' : 'Prediction does not match yet.',
          detail: ok ? pyEx.learningSummary : `Check every line printed by the snippet.`,
        });
        if (ok && mode === 'check') updateProgress((p) => markLearnExerciseCompleted(p, pyEx.id));
        return;
      }

      if (tech === 'python') {
        setIsRunning(true);
        const client = await ensurePyClient();
        if (!client) {
          setIsRunning(false);
          return;
        }
        const tests = exampleSandbox.active
          ? [{ stdin: curStdin, expectedOutput: activeLesson.workedExample.expectedOutput }]
          : (pyEx?.tests ?? []);
        const raw = await client.evaluateProgram({
          code: curCode,
          tests,
          mode: exampleSandbox.active ? 'run' : mode,
          compareMode: pyEx?.compareMode ?? 'normalized',
          allowTrailingNewline: pyEx?.allowTrailingNewline ?? true,
          requiredVars: exampleSandbox.active ? undefined : pyEx?.requiredVars,
          vfs: pyEx?.vfs,
          customStdin: mode === 'run' && !exampleSandbox.active && pyEx?.supportsStdin ? curStdin : undefined,
        });
        setIsRunning(false);

        if (raw.ok !== true) {
          setPyOut(String(raw.stdout ?? ''));
          setCoach(
            diagnoseBeginnerPythonError(String(raw.error ?? 'Execution failed.'), {
              errorType: typeof raw.errorType === 'string' ? raw.errorType : undefined,
              line: typeof raw.line === 'number' ? raw.line : null,
              topic: activeLesson.title,
            })
          );
          setEvalMsg({ ok: false, title: 'Program stopped with an error.' });
          return;
        }

        const pr = raw as unknown as ProgramEvalResult;
        setPyRes(pr);
        setPyOut(pr.stdout);
        if (exampleSandbox.active) {
          setEvalMsg({ ok: true, title: 'Example ran successfully (does not affect exercise progress).' });
          return;
        }
        if (mode === 'check') {
          if (pr.passedAll) {
            updateProgress((p) => markLearnExerciseCompleted(p, pyEx!.id));
            saveLastActivity({
              tech: 'python',
              kind: 'learn',
              exerciseId: pyEx!.id,
              lessonId: activeLesson.id,
              title: pyEx!.title,
              topic: activeLesson.title,
              completed: true,
              timestamp: new Date().toISOString(),
            });
            setEvalMsg({
              ok: true,
              title: 'Correct',
              detail: pyEx!.learningSummary,
            });
          } else {
            const detail = pr.varChecksFailed?.length
              ? pr.varChecksFailed[0]
              : pr.firstFailure?.error
                ? pr.firstFailure.error
                : pr.firstFailure?.hidden
                  ? 'One or more hidden input tests did not match. Make sure your code handles changing inputs rather than hardcoded values.'
                  : 'Output did not match expected output. Open the Compare tab to inspect differences.';
            if (pr.firstFailure?.error) {
              setCoach(
                diagnoseBeginnerPythonError(pr.firstFailure.error, {
                  errorType: pr.firstFailure.errorType,
                  topic: activeLesson.title,
                })
              );
            }
            setEvalMsg({ ok: false, title: 'Not quite yet', detail });
          }
        } else {
          setEvalMsg({ ok: true, title: `Ran (${pr.executionMs} ms)` });
        }
        return;
      }

      // SQL execution via real local SQLite WASM
      setIsRunning(true);
      const db = await ensureSqlDb();
      setIsRunning(false);
      if (!db) {
        setEvalMsg({ ok: false, title: 'SQLite engine could not load.' });
        return;
      }
      try {
        const res = db.exec(curCode);
        const actual = res[0] ? { columns: res[0].columns, values: res[0].values } : { columns: [], values: [] };
        setSqlOut(actual);

        if (exampleSandbox.active || !sqlEx) {
          setEvalMsg({ ok: true, title: `Returned ${actual.values.length} row(s) — example mode.` });
          return;
        }

        const expRes = db.exec(sqlEx.referenceSql);
        const expected = expRes[0] ? { columns: expRes[0].columns, values: expRes[0].values } : { columns: [], values: [] };
        setSqlExp(expected);

        if (mode === 'check') {
          let cmp = compareQueryResults(
            actual.columns,
            actual.values,
            expected.columns,
            expected.values,
            sqlEx.referenceSql,
            { requireOrder: Boolean(sqlEx.requiresOrder) }
          );
          // Re-verify against isolated secondary validation fixtures when defined (e.g. learn-sql-064, learn-sql-079)
          const secFix = LEARN_SQL_SECONDARY_FIXTURES[sqlEx.id];
          if (cmp.state === 'correct' && secFix) {
            const win = window as unknown as { initSqlJs?: (cfg: { locateFile: (f: string) => string }) => Promise<{ Database: new () => SqlDbInstance }> };
            if (win.initSqlJs) {
              const sqlMod = await win.initSqlJs({ locateFile: (f: string) => `/vendor/sqljs/${f}` });
              const sdb = new sqlMod.Database();
              try {
                sdb.run(LEARN_SQL_SCHEMA_SQL);
                sdb.run(secFix);
                const sExp = sdb.exec(sqlEx.referenceSql)[0] ?? { columns: [], values: [] };
                const sAct = sdb.exec(code)[0] ?? { columns: [], values: [] };
                const sCmp = compareQueryResults(sAct.columns, sAct.values, sExp.columns, sExp.values, sqlEx.referenceSql, { requireOrder: Boolean(sqlEx.requiresOrder) });
                if (sCmp.state !== 'correct') {
                  cmp = { ...sCmp, message: `Failed hidden validation dataset check: ${sCmp.message ?? 'Output mismatch.'}` };
                }
              } finally {
                sdb.close?.();
              }
            }
          }
          if (cmp.state === 'correct') {
            updateProgress((p) => markLearnExerciseCompleted(p, sqlEx.id));
            saveLastActivity({
              tech: 'sql',
              kind: 'learn',
              exerciseId: sqlEx.id,
              lessonId: activeLesson.id,
              title: sqlEx.title,
              topic: activeLesson.title,
              completed: true,
              timestamp: new Date().toISOString(),
            });
            setEvalMsg({ ok: true, title: 'Correct', detail: sqlEx.learningSummary });
          } else {
            setEvalMsg({ ok: false, title: 'Result does not match yet', detail: cmp.message ?? 'Open Compare to inspect expected vs actual.' });
          }
        } else {
          setEvalMsg({ ok: true, title: `Returned ${actual.values.length} row(s)` });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSqlOut(null);
        setCoach(diagnoseBeginnerSqlError(msg, sqlEx?.tablesUsed));
        setEvalMsg({ ok: false, title: 'SQL error' });
      }
    },
    [
      exampleSandbox,
      tech,
      pyEx,
      sqlEx,
      code,
      stdinText,
      arrangeOrder,
      mcqChoice,
      predictText,
      activeLesson,
      ensurePyClient,
      ensureSqlDb,
      updateProgress,
    ]
  );

  const handleVisualize = useCallback(async () => {
    const curCode = exampleSandbox.active ? exampleSandbox.code : code;
    const curStdin = exampleSandbox.active ? exampleSandbox.stdin : stdinText;
    if (tech === 'python') {
      const client = await ensurePyClient();
      if (!client) return;
      const r = await client.traceProgram({ code: curCode, stdin: curStdin, vfs: pyEx?.vfs });
      setPyViz({
        open: true,
        steps: r.ok === true ? ((r.steps as BeginnerTraceStep[]) ?? []) : [],
        truncated: Boolean(r.truncated),
        error: r.ok === true ? null : String(r.error ?? 'Could not trace program.'),
        code: curCode,
        stdin: curStdin,
      });
    } else {
      const db = await ensureSqlDb();
      if (!db) return;
      const res = buildBeginnerSqlVisualization(db, curCode);
      setSqlViz({ open: true, result: res });
    }
  }, [tech, exampleSandbox, code, stdinText, pyEx, ensurePyClient, ensureSqlDb]);

  const handleCancelPython = useCallback(() => {
    pyClientRef.current?.cancel();
    setIsRunning(false);
    setPyStatus('idle');
    setEvalMsg({ ok: false, title: 'Execution cancelled.' });
  }, []);

  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds]);
  const isCompleted = completedSet.has(activeExerciseId);
  const currentTitle = tech === 'python' ? pyEx?.title ?? '' : sqlEx?.title ?? '';
  const currentPrompt = tech === 'python' ? pyEx?.prompt ?? '' : sqlEx?.prompt ?? '';
  const currentHints = (tech === 'python' ? pyEx?.hints : sqlEx?.hints) ?? ['', '', ''];
  const currentFormat = tech === 'python' ? pyEx?.format ?? 'code' : sqlEx?.format ?? 'code';
  const curSolRef = tech === 'python' ? PY_SOLUTIONS[activeExerciseId]?.reference ?? '' : sqlEx?.referenceSql ?? '';
  const curSolAlt = tech === 'python' ? PY_SOLUTIONS[activeExerciseId]?.alternative ?? '' : sqlEx?.alternativeSql ?? '';
  const curSolExpl = tech === 'python' ? PY_SOLUTIONS[activeExerciseId]?.explanation ?? '' : sqlEx?.explanation ?? '';
  const isLastInLesson = activeExIdx >= activeLesson.exerciseIds.length - 1;
  const visibleTables = useMemo(() => {
    if (showAllTables) return LEARN_SQL_TABLES;
    const used = new Set(sqlEx?.tablesUsed ?? activeLesson.tablesUsed ?? ['employees']);
    return LEARN_SQL_TABLES.filter((t) => used.has(t.name));
  }, [showAllTables, sqlEx, activeLesson]);

  if (view === 'roadmap') {
    return (
      <LearnRoadmap
        tech={tech}
        lessons={lessons}
        progress={progress}
        onSelectLesson={handleOpenLesson}
        onSwitchTech={(t) => {
          setTech(t);
          const list = t === 'python' ? PY_LESSONS : SQL_LESSONS;
          setActiveLessonId(list[0].id);
        }}
        onOpenPractice={() => onOpenPractice(tech)}
      />
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      {/* Compact Learn Sub-bar */}
      <div
        className="flex min-h-[40px] shrink-0 items-center justify-between gap-2 border-b px-3 text-[12px]"
        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setView('roadmap');
              pushLearnUrl(tech, 'roadmap', undefined, undefined, 'push');
            }}
            className="ide-icon-btn inline-flex h-7 items-center gap-1 rounded-[4px] px-2 font-medium cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Roadmap</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open lessons drawer"
            className="ide-icon-btn inline-flex h-7 items-center gap-1 rounded-[4px] border px-2 font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <Menu className="h-3.5 w-3.5" />
            <span className="truncate max-w-[160px] sm:max-w-[260px]">
              {String(activeLesson.order).padStart(2, '0')} · {activeLesson.title}
            </span>
          </button>
          <span className="hidden md:inline font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Ex {activeExIdx + 1}/{activeLesson.exerciseIds.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {tech === 'python' && pyStatus === 'loading' && (
            <span className="mr-2 hidden sm:inline text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Loading Python…
            </span>
          )}
          <button
            type="button"
            disabled={activeExIdx === 0}
            onClick={() => {
              const nextIdx = Math.max(0, activeExIdx - 1);
              setActiveExIdx(nextIdx);
              pushLearnUrl(tech, 'lesson', activeLesson.id, activeLesson.exerciseIds[nextIdx], 'push');
            }}
            aria-label="Previous exercise"
            className="ide-icon-btn inline-flex h-7 w-7 items-center justify-center rounded-[4px] cursor-pointer disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isLastInLesson}
            onClick={() => {
              const nextIdx = Math.min(activeLesson.exerciseIds.length - 1, activeExIdx + 1);
              setActiveExIdx(nextIdx);
              pushLearnUrl(tech, 'lesson', activeLesson.id, activeLesson.exerciseIds[nextIdx], 'push');
            }}
            aria-label="Next exercise"
            className="ide-icon-btn inline-flex h-7 w-7 items-center justify-center rounded-[4px] cursor-pointer disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            aria-label="Report a problem"
            title="Report a problem (local JSON only)"
            className="ide-icon-btn ml-1 inline-flex h-7 items-center gap-1 rounded-[4px] px-1.5 text-[11.5px] font-medium cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <Flag className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Report</span>
          </button>
        </div>
      </div>

      {/* Mobile Primary Tabs: Lesson | Editor | Output */}
      <div
        role="tablist"
        aria-label="Mobile learning workspace"
        className="flex shrink-0 border-b md:hidden"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        {([
          { id: 'lesson' as const, label: 'Lesson' },
          { id: 'editor' as const, label: 'Editor' },
          { id: 'output' as const, label: 'Output' },
        ]).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={mobileTab === t.id}
            onClick={() => setMobileTab(t.id)}
            className="flex-1 py-2 text-[12.5px] font-medium cursor-pointer border-b-2"
            style={{
              borderColor: mobileTab === t.id ? 'var(--accent)' : 'transparent',
              color: mobileTab === t.id ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Split Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
        {/* LEFT PANEL: Concept | Task | Hints | Solution */}
        <aside
          className={`${mobileTab === 'lesson' ? 'flex' : 'hidden'} md:flex flex-col overflow-hidden border-r md:w-[38%] md:min-w-[300px] md:max-w-[520px] flex-1 md:flex-none`}
          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}
        >
          <div className="flex shrink-0 border-b" style={{ borderColor: 'var(--border)' }}>
            {([
              { id: 'concept' as const, label: 'Concept' },
              { id: 'task' as const, label: 'Task' },
              { id: 'hints' as const, label: 'Hints' },
              { id: 'solution' as const, label: 'Solution' },
            ]).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLeftTab(t.id)}
                className="flex-1 border-b-2 px-2 py-2 text-[12px] font-medium cursor-pointer"
                style={{
                  borderColor: leftTab === t.id ? 'var(--accent)' : 'transparent',
                  color: leftTab === t.id ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px] leading-relaxed">
            {leftTab === 'concept' && (
              <>
                <div>
                  <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {activeLesson.title}
                  </h2>
                  <p className="mt-1.5" style={{ color: 'var(--text-secondary)' }}>{activeLesson.whatIsIt}</p>
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Why use it?
                  </h3>
                  <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>{activeLesson.whyUseIt}</p>
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Basic syntax
                  </h3>
                  <pre
                    className="mt-1 overflow-x-auto rounded-[5px] border p-2.5 font-mono text-[12px]"
                    style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    {activeLesson.syntax}
                  </pre>
                </div>
                <div className="space-y-2 rounded-[6px] border p-3" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--accent)' }}>
                      Worked example
                    </h3>
                    <button
                      type="button"
                      onClick={handleTryExample}
                      className="inline-flex h-6 items-center gap-1 rounded-[4px] px-2 text-[11px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Play className="h-2.5 w-2.5" />
                      Try example
                    </button>
                  </div>
                  <pre
                    className="overflow-x-auto rounded-[4px] border p-2 font-mono text-[12px]"
                    style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}
                  >
                    {activeLesson.workedExample.code}
                  </pre>
                  {activeLesson.workedExample.stdin && (
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      Sample input: <code className="font-mono">{activeLesson.workedExample.stdin.replace(/\n/g, ' / ')}</code>
                    </div>
                  )}
                  <div className="space-y-1 text-[12px]">
                    {activeLesson.workedExample.lineByLine.map((lb, i) => (
                      <div key={i} style={{ color: 'var(--text-secondary)' }}>
                        <code className="mr-1.5 font-mono text-[11px]" style={{ color: 'var(--text-primary)' }}>{lb.line}</code>
                        {lb.explanation}
                      </div>
                    ))}
                  </div>
                  <div className="border-t pt-2 text-[11.5px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                    Expected output: <code className="font-mono" style={{ color: 'var(--accent)' }}>{activeLesson.workedExample.expectedOutput.replace(/\n/g, ' | ')}</code>
                  </div>
                </div>

                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--warn)' }}>
                    Common mistakes
                  </h3>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {activeLesson.commonMistakes.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>

                {/* Inline SQL table preview (relevant tables only by default!) */}
                {tech === 'sql' && (
                  <div className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                        Tables for this lesson
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllTables((v) => !v)}
                        className="text-[11px] font-medium cursor-pointer"
                        style={{ color: 'var(--accent)' }}
                      >
                        {showAllTables ? 'Relevant only' : 'Show all 3 tables'}
                      </button>
                    </div>
                    {visibleTables.map((tb) => (
                      <div key={tb.name} className="rounded-[5px] border p-2.5 text-[11.5px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                        <div className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>{tb.name}</div>
                        <div className="mt-1 space-y-0.5 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {tb.columns.map((c) => (
                            <div key={c.name} className="flex justify-between gap-2">
                              <span>
                                {c.name}
                                {c.pk ? ' (PK)' : ''}
                                {c.fk ? ' (FK)' : ''}
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>{c.type}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Knowledge Check */}
                <div className="space-y-2 rounded-[6px] border p-3" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                  <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Quick check
                  </div>
                  <p className="text-[12.5px] font-medium">{activeLesson.knowledgeCheck.question}</p>
                  <div className="space-y-1">
                    {activeLesson.knowledgeCheck.options.map((opt, oi) => {
                      const picked = kcChoice === oi;
                      const correct = oi === activeLesson.knowledgeCheck.correctIndex;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setKcChoice(oi)}
                          className="w-full rounded-[4px] border px-2.5 py-1.5 text-left text-[12px] cursor-pointer"
                          style={{
                            borderColor: picked ? (correct ? 'var(--accent)' : 'var(--danger)') : 'var(--border)',
                            backgroundColor: picked ? (correct ? 'var(--accent-soft)' : 'transparent') : 'var(--bg-panel)',
                          }}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {kcChoice !== null && (
                    <p className="text-[11.5px]" style={{ color: kcChoice === activeLesson.knowledgeCheck.correctIndex ? 'var(--accent)' : 'var(--warn)' }}>
                      {activeLesson.knowledgeCheck.explanation}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => { setLeftTab('task'); setMobileTab('editor'); }}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[5px] text-[12.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <span>Go to Exercise</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {leftTab === 'task' && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>{activeExerciseId}</span>
                  <span
                    className="rounded-[4px] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    {currentFormat}
                  </span>
                  {isCompleted && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                      <Check className="h-3 w-3" /> Completed
                    </span>
                  )}
                </div>
                <h2 className="text-[16px] font-semibold">{currentTitle}</h2>
                <p style={{ color: 'var(--text-secondary)' }}>{currentPrompt}</p>
                {tech === 'python' && pyEx && (
                  <>
                    <div className="space-y-1 text-[12px]">
                      <div><strong>Input:</strong> <span style={{ color: 'var(--text-secondary)' }}>{pyEx.inputFormat}</span></div>
                      <div><strong>Output:</strong> <span style={{ color: 'var(--text-secondary)' }}>{pyEx.outputFormat}</span></div>
                      <div><strong>Note:</strong> <span style={{ color: 'var(--text-secondary)' }}>{pyEx.constraints}</span></div>
                    </div>
                    {pyEx.tests.filter((t) => !t.hidden).map((tc, i) => (
                      <div key={i} className="rounded-[5px] border p-2.5 font-mono text-[11.5px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                        <div className="mb-1 text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>Example {i + 1}</div>
                        {tc.stdin && <div><span style={{ color: 'var(--text-muted)' }}>Input: </span>{tc.stdin.replace(/\n/g, ' ↵ ')}</div>}
                        <div><span style={{ color: 'var(--text-muted)' }}>Output: </span><span style={{ color: 'var(--accent)' }}>{tc.expectedOutput.replace(/\n/g, ' ↵ ')}</span></div>
                      </div>
                    ))}
                  </>
                )}
                {tech === 'sql' && sqlEx && (
                  <div className="space-y-1.5 text-[12px]">
                    <div><strong>Output:</strong> <span style={{ color: 'var(--text-secondary)' }}>{sqlEx.outputFormat}</span></div>
                    <div><strong>Tables:</strong> <code className="font-mono" style={{ color: 'var(--accent)' }}>{sqlEx.tablesUsed.join(', ')}</code></div>
                  </div>
                )}
              </>
            )}

            {leftTab === 'hints' && (
              <div className="space-y-2.5">
                <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Reveal one small hint at a time so you can solve it yourself.
                </p>
                {currentHints.slice(0, hintsShown).map((h, i) => (
                  <div key={i} className="rounded-[5px] border p-3 text-[12.5px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                    <span className="mr-1.5 font-mono text-[11px]" style={{ color: 'var(--accent)' }}>Hint {i + 1}:</span>
                    {h}
                  </div>
                ))}
                {hintsShown < currentHints.length && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = hintsShown + 1;
                      setHintsShown(next);
                      updateProgress((p) => ({
                        ...p,
                        hintUsage: { ...p.hintUsage, [activeExerciseId]: Math.max(p.hintUsage[activeExerciseId] ?? 0, next) },
                      }));
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--accent)' }}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    Show hint {hintsShown + 1} of {currentHints.length}
                  </button>
                )}
              </div>
            )}

            {leftTab === 'solution' && (
              <div className="space-y-3">
                {!solutionRevealed ? (
                  <div className="space-y-3 rounded-[6px] border p-4 text-center" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-app)' }}>
                    <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                      Try solving the task first — solutions stay hidden until you ask.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSolutionRevealed(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Reveal solution
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="mb-1 text-[11px] font-semibold uppercase" style={{ color: 'var(--accent)' }}>Reference solution</div>
                      <pre className="overflow-x-auto rounded-[5px] border p-2.5 font-mono text-[12px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}>
                        {curSolRef}
                      </pre>
                    </div>
                    {curSolAlt && curSolAlt !== curSolRef && (
                      <div>
                        <div className="mb-1 text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Alternative approach</div>
                        <pre className="overflow-x-auto rounded-[5px] border p-2.5 font-mono text-[12px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)' }}>
                          {curSolAlt}
                        </pre>
                      </div>
                    )}
                    <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>{curSolExpl}</p>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: Editor + Output */}
        <section className={`${mobileTab !== 'lesson' ? 'flex' : 'hidden'} md:flex flex-1 flex-col overflow-hidden`}>
          {/* Try Example Sandbox Banner */}
          {exampleSandbox.active && (
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-[12px]"
              style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              <span>Trying worked example — your exercise draft is safely preserved.</span>
              <button
                type="button"
                onClick={() => setExampleSandbox({ active: false, code: '', stdin: '' })}
                className="font-semibold underline cursor-pointer"
              >
                Return to exercise
              </button>
            </div>
          )}

          {/* Editor Area */}
          <div className={`${mobileTab === 'output' ? 'hidden md:flex' : 'flex'} flex-1 flex-col overflow-hidden min-h-[200px]`}>
            <div
              className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b px-3"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
            >
              <span className="font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {exampleSandbox.active ? 'example' : currentFormat === 'mcq' ? 'concept-check' : currentFormat === 'predict' ? 'predict' : tech === 'python' ? 'main.py' : 'query.sql'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (exampleSandbox.active) setExampleSandbox((s) => ({ ...s, code: activeLesson.workedExample.code }));
                    else handleCodeChange(tech === 'python' ? pyEx?.starter ?? '' : sqlEx?.starter ?? '');
                  }}
                  aria-label="Reset code"
                  className="ide-icon-btn inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[12px] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
                {(currentFormat === 'code' || currentFormat === 'debug' || currentFormat === 'fill' || exampleSandbox.active) && (
                  <button
                    type="button"
                    onClick={handleVisualize}
                    className="ide-icon-btn inline-flex h-7 items-center gap-1 rounded-[4px] border px-2 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span className="hidden sm:inline">Visualize</span>
                  </button>
                )}
                {isRunning && tech === 'python' && (
                  <button
                    type="button"
                    onClick={handleCancelPython}
                    className="inline-flex h-7 items-center gap-1 rounded-[4px] border px-2 text-[12px] font-medium cursor-pointer"
                    style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
                  >
                    <Square className="h-3 w-3" />
                    Stop
                  </button>
                )}
                {!exampleSandbox.active && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => handleRunOrCheck('check')}
                    className="inline-flex h-7 items-center gap-1 rounded-[4px] border px-2.5 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Check
                  </button>
                )}
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleRunOrCheck('run')}
                  className="inline-flex h-7 items-center gap-1 rounded-[4px] px-2.5 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <Play className="h-3.5 w-3.5" />
                  Run
                </button>
              </div>
            </div>

            <div className="flex flex-1 overflow-hidden" style={{ backgroundColor: 'var(--bg-editor)' }}>
              {!exampleSandbox.active && currentFormat === 'mcq' ? (
                <div className="flex-1 space-y-2 overflow-y-auto p-5">
                  <p className="text-[13.5px] font-medium">{currentPrompt}</p>
                  {((tech === 'python' ? pyEx?.options : sqlEx?.options) ?? []).map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setMcqChoice(idx)}
                      className="block w-full max-w-[520px] rounded-[5px] border px-3.5 py-2.5 text-left text-[13px] cursor-pointer"
                      style={{
                        borderColor: mcqChoice === idx ? 'var(--accent)' : 'var(--border)',
                        backgroundColor: mcqChoice === idx ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              ) : !exampleSandbox.active && currentFormat === 'predict' && tech === 'python' && pyEx ? (
                <div className="flex-1 space-y-4 overflow-y-auto p-5">
                  <pre className="rounded-[6px] border p-3.5 font-mono text-[13px]" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}>
                    {pyEx.snippet}
                  </pre>
                  <div>
                    <label className="mb-1.5 block text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Type the exact output this program prints:
                    </label>
                    <textarea
                      value={predictText}
                      onChange={(e) => setPredictText(e.target.value)}
                      rows={4}
                      placeholder="Write each line of expected output…"
                      className="w-full max-w-[440px] rounded-[5px] border p-2.5 font-mono text-[13px]"
                      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>
              ) : !exampleSandbox.active && currentFormat === 'arrange' ? (
                <div className="flex-1 space-y-2 overflow-y-auto p-5">
                  <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    Use Up / Down buttons to place the lines in valid Python order:
                  </p>
                  {arrangeOrder.map((ln, idx) => (
                    <div
                      key={`${ln}-${idx}`}
                      className="flex max-w-[520px] items-center justify-between gap-2 rounded-[5px] border px-3 py-2 font-mono text-[12.5px]"
                      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)' }}
                    >
                      <span className="whitespace-pre">{ln}</span>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          aria-label={`Move line ${idx + 1} up`}
                          disabled={idx === 0}
                          onClick={() => setArrangeOrder((arr) => { const n = [...arr]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; })}
                          className="rounded border p-1 cursor-pointer disabled:opacity-30"
                          style={{ borderColor: 'var(--border)' }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move line ${idx + 1} down`}
                          disabled={idx === arrangeOrder.length - 1}
                          onClick={() => setArrangeOrder((arr) => { const n = [...arr]; [n[idx], n[idx + 1]] = [n[idx + 1], n[idx]]; return n; })}
                          className="rounded border p-1 cursor-pointer disabled:opacity-30"
                          style={{ borderColor: 'var(--border)' }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : tech === 'python' ? (
                <PythonCodeEditor
                  value={exampleSandbox.active ? exampleSandbox.code : code}
                  onChange={handleCodeChange}
                  onRun={() => handleRunOrCheck('run')}
                  onCursorChange={setCursorPos}
                  fontSize={fontSize}
                  wordWrap={wordWrap}
                />
              ) : (
                <div className="flex flex-1 overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="select-none overflow-hidden border-r px-2.5 py-3 text-right font-mono leading-[1.6]"
                    style={{
                      fontSize: `${fontSize}px`,
                      backgroundColor: 'var(--bg-editor)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-muted)',
                      minWidth: '42px',
                    }}
                  >
                    {(exampleSandbox.active ? exampleSandbox.code : code).split('\n').map((_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <textarea
                    value={exampleSandbox.active ? exampleSandbox.code : code}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleRunOrCheck('run');
                      } else if (e.key === 'Tab') {
                        e.preventDefault();
                        const el = e.currentTarget;
                        const start = el.selectionStart;
                        const end = el.selectionEnd;
                        const cur = exampleSandbox.active ? exampleSandbox.code : code;
                        const next = cur.slice(0, start) + '  ' + cur.slice(end);
                        handleCodeChange(next);
                        requestAnimationFrame(() => {
                          el.selectionStart = el.selectionEnd = start + 2;
                        });
                      }
                    }}
                    onKeyUp={(e) => {
                      const before = e.currentTarget.value.slice(0, e.currentTarget.selectionStart);
                      const ls = before.split('\n');
                      setCursorPos({ line: ls.length, col: ls[ls.length - 1].length + 1 });
                    }}
                    onClick={(e) => {
                      const before = e.currentTarget.value.slice(0, e.currentTarget.selectionStart);
                      const ls = before.split('\n');
                      setCursorPos({ line: ls.length, col: ls[ls.length - 1].length + 1 });
                    }}
                    spellCheck={false}
                    aria-label="SQL query editor"
                    placeholder="Write your SQL query here… (Ctrl+Enter to run)"
                    className={`flex-1 resize-none border-0 p-3 font-mono leading-[1.6] outline-none ${wordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'}`}
                    style={{
                      fontSize: `${fontSize}px`,
                      backgroundColor: 'var(--bg-editor)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM PANEL: Input | Output | Expected | Compare */}
          <div
            className={`${mobileTab === 'output' ? 'flex flex-1' : 'hidden md:flex md:h-[40%] md:min-h-[180px]'} flex-col border-t`}
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}
          >
            <div className="flex h-[34px] shrink-0 items-center justify-between border-b px-3" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center gap-3">
                {(['input', 'output', 'expected', 'compare'] as const).map((tb) => {
                  if (tech === 'sql' && tb === 'input') return null;
                  return (
                    <button
                      key={tb}
                      type="button"
                      onClick={() => setBottomTab(tb)}
                      className="h-[34px] border-b-2 text-[12px] font-medium capitalize cursor-pointer"
                      style={{
                        borderColor: bottomTab === tb ? 'var(--accent)' : 'transparent',
                        color: bottomTab === tb ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {tb}
                    </button>
                  );
                })}
              </div>
              <span className="font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-[12.5px]">
              {/* Evaluation Banner */}
              {evalMsg && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border px-3 py-2"
                  style={{
                    borderColor: evalMsg.ok ? 'var(--accent)' : 'var(--warn)',
                    backgroundColor: evalMsg.ok ? 'var(--accent-soft)' : 'var(--warn-soft)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold" style={{ color: evalMsg.ok ? 'var(--accent)' : 'var(--warn)' }}>
                      {evalMsg.title}
                    </div>
                    {evalMsg.detail && (
                      <div className="text-[11.5px]" style={{ color: 'var(--text-primary)' }}>{evalMsg.detail}</div>
                    )}
                  </div>
                  {evalMsg.ok && !exampleSandbox.active && (
                    <div className="flex items-center gap-2">
                      {!isLastInLesson ? (
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx = activeExIdx + 1;
                            setActiveExIdx(nextIdx);
                            pushLearnUrl(tech, 'lesson', activeLesson.id, activeLesson.exerciseIds[nextIdx], 'push');
                          }}
                          className="rounded-[4px] px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          Next exercise →
                        </button>
                      ) : activeLesson.nextLessonId ? (
                        <button
                          type="button"
                          onClick={() => handleOpenLesson(activeLesson.nextLessonId!)}
                          className="rounded-[4px] px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          Next lesson →
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenPractice(tech)}
                          className="rounded-[4px] px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          Go to Practice →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Beginner-friendly Coach Card */}
              {coach && (
                <div className="rounded-[5px] border p-3 space-y-1" style={{ borderColor: 'var(--danger)', backgroundColor: 'var(--bg-app)' }}>
                  <div className="font-semibold" style={{ color: 'var(--danger)' }}>{coach.title}{coach.line ? ` (line ${coach.line})` : ''}</div>
                  <p style={{ color: 'var(--text-primary)' }}>{coach.explanation}</p>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}><strong>Next step:</strong> {coach.nextStep}</p>
                  <div className="pt-1 font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                    {coach.originalError} · Concept: {coach.conceptRef}
                  </div>
                </div>
              )}

              {bottomTab === 'input' && tech === 'python' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span style={{ color: 'var(--text-muted)' }}>Standard input (one line per input() call)</span>
                    <div className="flex gap-1.5">
                      {(pyEx?.tests.filter((t) => !t.hidden) ?? []).map((t, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleStdinChange(t.stdin)}
                          className="rounded border px-2 py-0.5 cursor-pointer"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                        >
                          Sample {i + 1}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleStdinChange(pyEx?.tests[0]?.stdin ?? '')}
                        className="rounded border px-2 py-0.5 cursor-pointer"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={exampleSandbox.active ? exampleSandbox.stdin : stdinText}
                    onChange={(e) => handleStdinChange(e.target.value)}
                    rows={4}
                    aria-label="Custom standard input"
                    placeholder="Enter input lines here…"
                    className="w-full rounded-[5px] border p-2.5 font-mono text-[12px]"
                    style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  />
                </div>
              )}

              {bottomTab === 'output' && tech === 'python' && (
                <pre className="whitespace-pre-wrap rounded-[5px] border p-2.5 font-mono text-[12px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: pyOut ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {pyOut || 'Click Run to execute your program.'}
                </pre>
              )}

              {bottomTab === 'output' && tech === 'sql' && (
                sqlOut ? (
                  <div className="overflow-x-auto rounded-[5px] border" style={{ borderColor: 'var(--border)' }}>
                    <table className="w-full text-left font-mono text-[11.5px]">
                      <thead>
                        <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                          {sqlOut.columns.map((c, i) => <th key={i} className="whitespace-nowrap px-2.5 py-1.5">{c}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {sqlOut.values.map((r, ri) => (
                          <tr key={ri} className="border-t" style={{ borderColor: 'var(--border)' }}>
                            {r.map((v, vi) => <td key={vi} className="whitespace-nowrap px-2.5 py-1">{v === null ? 'NULL' : String(v)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-muted)' }}>Click Run to execute your SQL query against the lesson database.</p>
                )
              )}

              {bottomTab === 'expected' && (
                tech === 'python' ? (
                  <pre className="whitespace-pre-wrap rounded-[5px] border p-2.5 font-mono text-[12px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border)', color: 'var(--accent)' }}>
                    {exampleSandbox.active
                      ? activeLesson.workedExample.expectedOutput
                      : pyEx?.tests[0]?.expectedOutput ?? pyEx?.expectedPrediction ?? '(concept check)'}
                  </pre>
                ) : sqlExp ? (
                  <div className="overflow-x-auto rounded-[5px] border" style={{ borderColor: 'var(--border)' }}>
                    <table className="w-full text-left font-mono text-[11.5px]">
                      <thead>
                        <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                          {sqlExp.columns.map((c, i) => <th key={i} className="whitespace-nowrap px-2.5 py-1.5">{c}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {sqlExp.values.map((r, ri) => (
                          <tr key={ri} className="border-t" style={{ borderColor: 'var(--border)' }}>
                            {r.map((v, vi) => <td key={vi} className="whitespace-nowrap px-2.5 py-1">{v === null ? 'NULL' : String(v)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-muted)' }}>Click Check to compute the expected SQLite result.</p>
                )
              )}

              {bottomTab === 'compare' && (
                tech === 'python' ? (
                  pyRes?.actualByCase?.length ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-[5px] border p-2.5" style={{ borderColor: 'var(--border)' }}>
                        <div className="mb-1 text-[10.5px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Your output</div>
                        <pre className="whitespace-pre-wrap font-mono text-[12px]">{pyRes.actualByCase[0].actual || '(empty)'}</pre>
                      </div>
                      <div className="rounded-[5px] border p-2.5" style={{ borderColor: 'var(--border)' }}>
                        <div className="mb-1 text-[10.5px] font-semibold uppercase" style={{ color: 'var(--accent)' }}>Expected output</div>
                        <pre className="whitespace-pre-wrap font-mono text-[12px]">{pyRes.actualByCase[0].expected || '(empty)'}</pre>
                      </div>
                    </div>
                  ) : (
                    <p style={{ color: 'var(--text-muted)' }}>Run or Check to compare your output against expected output.</p>
                  )
                ) : sqlOut && sqlExp ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="text-[11.5px]"><strong>Actual:</strong> {sqlOut.columns.join(', ')} ({sqlOut.values.length} rows)</div>
                    <div className="text-[11.5px]"><strong>Expected:</strong> {sqlExp.columns.join(', ')} ({sqlExp.values.length} rows)</div>
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-muted)' }}>Click Check to compare columns and rows.</p>
                )
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Lessons Drawer Overlay */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setDrawerOpen(false); }}
        >
          <div className="flex h-full w-[310px] max-w-[85vw] flex-col border-r" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center gap-2 text-[13.5px] font-semibold">
                <BookOpen className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>{tech === 'python' ? 'Python Lessons' : 'SQL Lessons'}</span>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close lessons drawer" className="ide-icon-btn p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {lessons.map((les) => {
                const done = les.exerciseIds.filter((id) => completedSet.has(id)).length;
                const active = les.id === activeLesson.id;
                return (
                  <button
                    key={les.id}
                    type="button"
                    onClick={() => handleOpenLesson(les.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-[5px] px-2.5 py-2 text-left text-[12.5px] cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <span className="truncate">
                      <span className="mr-1.5 font-mono text-[11px] opacity-60">{String(les.order).padStart(2, '0')}</span>
                      {les.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {done}/{les.exerciseIds.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <PythonBeginnerVizModal
        open={pyViz.open}
        code={pyViz.code}
        stdin={pyViz.stdin}
        steps={pyViz.steps}
        truncated={pyViz.truncated}
        error={pyViz.error}
        onClose={() => setPyViz((s) => ({ ...s, open: false }))}
      />

      <SqlBeginnerVizModal
        open={sqlViz.open}
        result={sqlViz.result}
        onClose={() => setSqlViz({ open: false, result: null })}
      />

      <ReportProblemDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        tech={tech}
        mode="learn"
        questionId={activeExerciseId}
        questionTitle={pyEx?.title ?? sqlEx?.title ?? activeLesson.title}
        currentCode={code}
        visibleOutput={
          tech === 'python'
            ? pyOut || evalMsg?.title || ''
            : sqlOut
              ? `${sqlOut.columns.join(', ')}\n${sqlOut.values.slice(0, 10).map((r) => r.join(', ')).join('\n')}`
              : evalMsg?.title || ''
        }
      />
    </div>
  );
}
