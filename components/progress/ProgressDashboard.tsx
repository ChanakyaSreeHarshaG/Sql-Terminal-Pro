'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarClock,
  Check,
  Download,
  Info,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  PATTERN_QUESTIONS,
  SQL_PRACTICE_QUESTIONS,
} from '@/data/sqlPracticeData';
import {
  computeActivityHeatmap,
  computeLearningOverview,
  computePatternPerformance,
  getAllQuestionsMap,
  type TopicStatus,
} from '@/lib/learning/analytics';
import { getDueRevisions } from '@/lib/revision/scheduler';
import {
  buildExportBackup,
  validateImportJson,
  type ExportBackupPayload,
  type ImportValidationResult,
  type LearningStoreV1,
} from '@/lib/storage/learningStore';
import PythonProgressSection from '@/components/python/PythonProgressSection';
import PandasProgressSection from '@/components/pandas/PandasProgressSection';
import LearnProgressSection from '@/components/learn/LearnProgressSection';

interface ProgressDashboardProps {
  learningStore: LearningStoreV1;
  solvedIds: Set<string>;
  savedCode: Record<string, string>;
  bookmarkedIds: Set<string>;
  theme: 'dark' | 'light';
  wordWrapPref: boolean | null;
  storageError: string | null;
  corruptedWarning: boolean;
  onBack: () => void;
  onOpenQuestion: (questionId: string, opts?: { blankRetry?: boolean }) => void;
  onPostponeRevision: (questionId: string, days: number) => void;
  onAddManualRevision: (questionId: string) => void;
  onRemoveRevision: (questionId: string) => void;
  onUpdateDailyGoal: (enabled: boolean, target: number) => void;
  onRemoveMistake: (questionId: string) => void;
  onApplyImport: (payload: ExportBackupPayload, mode: 'merge' | 'replace') => void;
  onClearLearningHistory: () => void;
  onResetAllProgress: () => void;
  onOpenPythonLab?: () => void;
  onOpenPandasLab?: () => void;
  onOpenLearn?: (tech: 'python' | 'sql') => void;
}

type PatternFilter = 'all' | 'not_started' | 'in_progress' | 'completed' | 'needs_revision';
type MistakeFilter = 'all' | 'unresolved' | 'resolved';

const STATUS_STYLE: Record<TopicStatus, { color: string; bg: string }> = {
  'Insufficient data': { color: 'var(--text-muted)', bg: 'transparent' },
  'Needs practice': { color: 'var(--warn)', bg: 'var(--warn-soft)' },
  Improving: { color: 'var(--sql-function)', bg: 'rgba(126, 200, 227, 0.1)' },
  Consistent: { color: 'var(--accent)', bg: 'var(--accent-soft)' },
};

export default function ProgressDashboard({
  learningStore,
  solvedIds,
  savedCode,
  bookmarkedIds,
  theme,
  wordWrapPref,
  storageError,
  corruptedWarning,
  onBack,
  onOpenQuestion,
  onPostponeRevision,
  onAddManualRevision,
  onRemoveRevision,
  onUpdateDailyGoal,
  onRemoveMistake,
  onApplyImport,
  onClearLearningHistory,
  onResetAllProgress,
  onOpenPythonLab,
  onOpenPandasLab,
  onOpenLearn,
}: ProgressDashboardProps) {
  const [techTab, setTechTab] = useState<'all' | 'sql' | 'python' | 'pandas'>('all');
  const [patternFilter, setPatternFilter] = useState<PatternFilter>('all');
  const [mistakeFilter, setMistakeFilter] = useState<MistakeFilter>('unresolved');
  const [customGoalInput, setCustomGoalInput] = useState(String(learningStore.dailyGoal.target));

  // Import/Export state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<ImportValidationResult | null>(null);
  const [importStatusMsg, setImportStatusMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const questionsMap = useMemo(() => getAllQuestionsMap(), []);
  const validQuestionIds = useMemo(() => new Set(questionsMap.keys()), [questionsMap]);

  const overview = useMemo(
    () => computeLearningOverview(learningStore, solvedIds),
    [learningStore, solvedIds]
  );
  const patternRows = useMemo(
    () => computePatternPerformance(learningStore, solvedIds),
    [learningStore, solvedIds]
  );
  const dueRevisions = useMemo(() => getDueRevisions(learningStore), [learningStore]);
  const heatmap = useMemo(() => computeActivityHeatmap(learningStore), [learningStore]);

  const filteredPatterns = useMemo(() => {
    return patternRows.filter((row) => {
      if (patternFilter === 'not_started') return row.completed === 0;
      if (patternFilter === 'in_progress') return row.completed > 0 && row.completed < row.total;
      if (patternFilter === 'completed') return row.completed >= row.total;
      if (patternFilter === 'needs_revision') return row.hasDueRevision || row.status === 'Needs practice';
      return true;
    });
  }, [patternRows, patternFilter]);

  const mistakeEntries = useMemo(() => {
    return Object.values(learningStore.questionMeta)
      .filter((m) => Boolean(m.lastMistakeTitle))
      .filter((m) => {
        if (mistakeFilter === 'unresolved') return !m.mistakeResolved;
        if (mistakeFilter === 'resolved') return m.mistakeResolved;
        return true;
      })
      .sort((a, b) => b.lastAttemptIso.localeCompare(a.lastAttemptIso));
  }, [learningStore.questionMeta, mistakeFilter]);

  const bookmarkedQuestions = useMemo(() => {
    return Array.from(bookmarkedIds)
      .map((id) => questionsMap.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
  }, [bookmarkedIds, questionsMap]);

  // Last active question or helpful starting recommendation
  const continueQ =
    (learningStore.lastActiveQuestionId && questionsMap.get(learningStore.lastActiveQuestionId)) ||
    PATTERN_QUESTIONS.find((q) => !solvedIds.has(q.id)) ||
    SQL_PRACTICE_QUESTIONS[0] ||
    PATTERN_QUESTIONS[0];

  const todayCount = learningStore.activeDays[heatmap[heatmap.length - 1]?.dateKey ?? ''] ?? 0;

  const handleExport = () => {
    const payload = buildExportBackup(
      learningStore,
      solvedIds,
      savedCode,
      bookmarkedIds,
      theme,
      wordWrapPref
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sozo-data-lab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setImportStatusMsg('Backup JSON downloaded.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportStatusMsg(null);
    setConfirmReplace(false);
    try {
      const text = await file.text();
      const validation = validateImportJson(text, validQuestionIds);
      setImportPreview(validation);
    } catch {
      setImportPreview({ ok: false, error: 'Could not read the selected file.' });
    }
  };

  return (
    <main
      aria-label="Progress and revision dashboard"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Top Bar */}
      <div
        className="sticky top-0 z-20 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="ide-icon-btn inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[13px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to workspace</span>
          </button>
          <span className="hidden text-[14px] font-semibold sm:inline" style={{ color: 'var(--text-primary)' }}>
            Progress &amp; revision
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Technology progress filter"
            className="flex items-center rounded-[5px] border p-0.5 text-[11.5px]"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
          >
            {(['all', 'sql', 'python', 'pandas'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={techTab === t}
                onClick={() => setTechTab(t)}
                className="rounded-[3px] px-2 py-0.5 font-medium capitalize cursor-pointer"
                style={{
                  backgroundColor: techTab === t ? 'var(--bg-elevated)' : 'transparent',
                  color: techTab === t ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {t === 'sql' ? 'SQL' : t}
              </button>
            ))}
          </div>
          <span className="hidden sm:inline font-mono text-[12px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            SQL {overview.totalSolved} / {overview.totalQuestions}
          </span>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="mx-auto w-full max-w-[1160px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {techTab === 'all' && onOpenLearn && (
          <LearnProgressSection onOpenLearn={onOpenLearn} />
        )}
        {(techTab === 'all' || techTab === 'python') && (
          <PythonProgressSection onOpenPythonLab={onOpenPythonLab} />
        )}
        {(techTab === 'all' || techTab === 'pandas') && (
          <PandasProgressSection onOpenPandasLab={onOpenPandasLab} />
        )}

        {techTab === 'python' || techTab === 'pandas' ? null : (
        <>
        {/* Notices */}
        {(corruptedWarning || storageError) && (
          <div
            role="alert"
            className="rounded-[6px] border px-4 py-3 text-[13px]"
            style={{
              backgroundColor: 'var(--warn-soft)',
              borderColor: 'var(--warn-border)',
              color: 'var(--warn)',
            }}
          >
            {storageError || 'Older learning metadata could not be parsed and was safely reset. Your solved questions and saved queries remain intact.'}
          </div>
        )}

        {/* 01. Continue Practising */}
        <section
          aria-label="Continue practising"
          className="flex flex-col justify-between gap-4 rounded-[6px] border p-5 sm:flex-row sm:items-center"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}
        >
          <div className="min-w-0 space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              {learningStore.lastActiveQuestionId ? 'Continue practising' : 'Recommended starting point'}
            </p>
            <h1 className="truncate text-[20px] font-semibold tracking-[-0.02em] sm:text-[22px]">
              {continueQ.title}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 font-mono text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              <span>{continueQ.category.replace(/^Pattern \d+:\s*/, '')}</span>
              <span aria-hidden="true">·</span>
              <span>{continueQ.difficulty}</span>
              {solvedIds.has(continueQ.id) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: 'var(--accent)' }}>Solved</span>
                </>
              )}
              {savedCode[continueQ.id]?.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Saved draft ready</span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenQuestion(continueQ.id)}
            className="inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[5px] px-4 text-[13px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            <span>Resume practice</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </section>

        {/* 02. Learning Overview */}
        <section aria-label="Learning overview" className="space-y-3">
          <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Learning overview
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: 'Total solved',
                value: `${overview.totalSolved} / ${overview.totalQuestions}`,
                info: 'Unique questions solved across Standard and Interview tracks.',
              },
              {
                label: 'Standard',
                value: `${overview.standardSolved} / ${overview.standardTotal}`,
                info: 'Hospital and Northwind SQL practice questions completed.',
              },
              {
                label: 'Interview',
                value: `${overview.interviewSolved} / ${overview.interviewTotal}`,
                info: 'Solved questions across all 20 interview patterns.',
              },
              {
                label: '1st-try accuracy',
                value: overview.firstAttemptAccuracy !== null ? `${overview.firstAttemptAccuracy}%` : '—',
                info: 'Share of tracked questions solved correctly on the very first Check (never invented for legacy solves).',
              },
              {
                label: 'Practice streak',
                value: `${overview.currentStreak}d`,
                info: `Consecutive local-calendar days with a Check or revision. Longest: ${overview.longestStreak}d.`,
              },
              {
                label: 'Due revision',
                value: String(overview.dueRevisionCount),
                info: 'Questions scheduled for spaced review today.',
              },
            ].map((m) => (
              <div
                key={m.label}
                title={m.info}
                className="rounded-[6px] border p-3.5"
                style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {m.label}
                  </span>
                  <Info className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-mono text-[19px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {m.value}
                </p>
              </div>
            ))}
          </div>
          {overview.firstAttemptAccuracy === null && (
            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Complete a few practice questions to unlock first-attempt accuracy insights.
            </p>
          )}
          {(() => {
            const weakPattern = patternRows.find((r) => r.status === 'Needs practice');
            const firstDue = dueRevisions[0] ? questionsMap.get(dueRevisions[0].questionId) : null;
            if (!weakPattern && !firstDue) return null;
            return (
              <div
                className="flex flex-col justify-between gap-2 rounded-[6px] border px-4 py-3 text-[12.5px] sm:flex-row sm:items-center"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border)' }}
              >
                <div style={{ color: 'var(--text-secondary)' }}>
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Recommended focus:{' '}
                  </span>
                  {firstDue
                    ? `Review due question "${firstDue.title}" (${firstDue.category.replace(/^Pattern \d+:\s*/, '')}).`
                    : `Revisit ${weakPattern!.name} — currently flagged Needs practice from your tracked attempts.`}
                </div>
                {firstDue && (
                  <button
                    type="button"
                    onClick={() => onOpenQuestion(firstDue.id, { blankRetry: true })}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <span>Retry now</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })()}
        </section>

        {/* 03. Today's Revision Queue */}
        <section aria-label="Today's revision" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Today&apos;s revision ({dueRevisions.length})
            </h2>
            <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Intervals: 1d → 3d → 7d → 14d → 30d
            </span>
          </div>

          {dueRevisions.length === 0 ? (
            <div
              className="rounded-[6px] border px-4 py-5 text-[13px]"
              style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
            >
              No revisions are due today. Solving questions or encountering mistakes schedules focused reviews here automatically.
            </div>
          ) : (
            <div className="divide-y overflow-hidden rounded-[6px] border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}>
              {dueRevisions.slice(0, 8).map((entry) => {
                const q = questionsMap.get(entry.questionId);
                if (!q) return null;
                return (
                  <div
                    key={entry.questionId}
                    className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {q.title}
                      </p>
                      <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                        {q.category.replace(/^Pattern \d+:\s*/, '')} · {entry.reason}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPostponeRevision(entry.questionId, 3)}
                        className="ide-icon-btn inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2.5 text-[12px] cursor-pointer"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      >
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Postpone +3d</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenQuestion(entry.questionId, { blankRetry: true })}
                        className="inline-flex h-[30px] items-center gap-1 rounded-[5px] border px-2.5 text-[12px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                        }}
                      >
                        <span>Review</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 04. Interview Pattern Performance (All 20 patterns) */}
        <section aria-label="Interview pattern performance" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Interview pattern performance (20)
            </h2>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['not_started', 'Not started'],
                  ['in_progress', 'In progress'],
                  ['completed', 'Completed'],
                  ['needs_revision', 'Needs revision'],
                ] as const
              ).map(([id, label]) => {
                const active = patternFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPatternFilter(id)}
                    className="rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            tabIndex={0}
            aria-label="Interview patterns table"
            className="overflow-x-auto rounded-[6px] border focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}
          >
            <table className="w-full min-w-[680px] border-collapse text-left text-[12px]">
              <thead style={{ backgroundColor: 'var(--bg-header)', color: 'var(--text-secondary)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                  <th className="px-3.5 py-2.5 font-medium">Pattern</th>
                  <th className="px-3 py-2.5 font-medium">Completion</th>
                  <th className="px-3 py-2.5 font-medium">1st-try acc.</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Last practised</th>
                  <th className="px-3 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {filteredPatterns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                      No patterns match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredPatterns.map((row) => {
                    const pct = Math.round((row.completed / Math.max(1, row.total)) * 100);
                    const st = STATUS_STYLE[row.status];
                    return (
                      <tr key={row.patternId} className="sql-table-row">
                        <td className="px-3.5 py-2.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                          <span className="mr-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {String(row.number).padStart(2, '0')}
                          </span>
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-[4px] w-[72px] overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                              <div className="h-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }} />
                            </div>
                            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                              {row.completed}/{row.total}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {row.firstAttemptAccuracy !== null ? `${row.firstAttemptAccuracy}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            title={row.statusReason}
                            className="inline-block rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]"
                            style={{
                              color: st.color,
                              backgroundColor: st.bg,
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {row.lastPracticed ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenQuestion(row.nextQuestionId)}
                            className="rounded-[4px] border px-2 py-1 text-[11px] font-medium cursor-pointer"
                            style={{
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                              backgroundColor: 'var(--bg-header)',
                            }}
                          >
                            Practice
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 05. Practice Activity Heatmap (12 weeks) + Optional Daily Goal */}
        <section aria-label="Practice activity" className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
          <div className="rounded-[6px] border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Practice activity · 12 weeks
              </h2>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {overview.activeDaysCount} active days · {overview.solvedThisWeek} solved this week
              </span>
            </div>

            <div
              role="img"
              aria-label={`Practice activity heatmap over the last 12 weeks. ${overview.activeDaysCount} active days, current streak ${overview.currentStreak} days, longest streak ${overview.longestStreak} days.`}
              className="grid grid-cols-12 gap-1.5"
            >
              {heatmap.map((cell) => {
                const bg =
                  cell.intensity === 0
                    ? 'var(--bg-elevated)'
                    : cell.intensity === 1
                      ? 'var(--accent-soft)'
                      : cell.intensity === 2
                        ? 'var(--accent-border)'
                        : 'var(--accent)';
                return (
                  <div
                    key={cell.dateKey}
                    title={`${cell.dateKey}: ${cell.count} attempt${cell.count === 1 ? '' : 's'}`}
                    className="h-[14px] rounded-[2px]"
                    style={{ backgroundColor: bg }}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span>Current streak: {overview.currentStreak}d · Longest: {overview.longestStreak}d · Revisions: {overview.revisionsCompleted}</span>
              <span className="flex items-center gap-1">
                <span>Less</span>
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: 'var(--bg-elevated)' }} />
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: 'var(--accent-soft)' }} />
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: 'var(--accent-border)' }} />
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: 'var(--accent)' }} />
                <span>More</span>
              </span>
            </div>
          </div>

          <div className="rounded-[6px] border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Daily practice goal
            </h2>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {learningStore.dailyGoal.enabled
                ? `Today: ${todayCount} / ${learningStore.dailyGoal.target} attempts`
                : 'Goals are turned off. Enable one if you prefer gentle daily pacing.'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateDailyGoal(false, learningStore.dailyGoal.target)}
                className="rounded-[4px] border px-2 py-1 text-[11px] cursor-pointer"
                style={{
                  backgroundColor: !learningStore.dailyGoal.enabled ? 'var(--bg-elevated)' : 'transparent',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                Off
              </button>
              {[1, 3, 5, 10].map((t) => {
                const active = learningStore.dailyGoal.enabled && learningStore.dailyGoal.target === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setCustomGoalInput(String(t));
                      onUpdateDailyGoal(true, t);
                    }}
                    className="rounded-[4px] border px-2 py-1 font-mono text-[11px] cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {t === 'sql' ? 'SQL' : t}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={50}
                value={customGoalInput}
                onChange={(e) => setCustomGoalInput(e.target.value)}
                aria-label="Custom daily goal"
                className="h-[28px] w-[72px] rounded-[4px] border px-2 font-mono text-[12px]"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={() => {
                  const n = Math.max(1, Math.min(50, Math.round(Number(customGoalInput) || 3)));
                  setCustomGoalInput(String(n));
                  onUpdateDailyGoal(true, n);
                }}
                className="h-[28px] rounded-[4px] border px-2.5 text-[11px] font-medium cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
              >
                Set custom
              </button>
            </div>
          </div>
        </section>

        {/* 06. Mistakes & Bookmarks */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Mistake History */}
          <div className="space-y-3 rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Mistake history
              </h2>
              <div className="flex gap-1">
                {(['unresolved', 'resolved', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMistakeFilter(f)}
                    className="rounded-[4px] border px-2 py-0.5 text-[11px] capitalize cursor-pointer"
                    style={{
                      backgroundColor: mistakeFilter === f ? 'var(--bg-elevated)' : 'transparent',
                      borderColor: mistakeFilter === f ? 'var(--border)' : 'transparent',
                      color: mistakeFilter === f ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {mistakeEntries.length === 0 ? (
              <p className="py-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                No {mistakeFilter === 'all' ? '' : `${mistakeFilter} `}mistakes recorded yet.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {mistakeEntries.slice(0, 8).map((m) => {
                  const q = questionsMap.get(m.questionId);
                  if (!q) return null;
                  return (
                    <div key={m.questionId} className="flex items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          {q.title}
                        </p>
                        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {m.lastMistakeTitle} · {m.lastAttemptDate}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenQuestion(q.id, { blankRetry: true })}
                          className="rounded-[4px] border px-2 py-0.5 text-[11px] cursor-pointer"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveMistake(q.id)}
                          aria-label={`Remove mistake entry for ${q.title}`}
                          className="grid h-6 w-6 place-items-center rounded-[4px] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bookmarks & Revision List */}
          <div className="space-y-3 rounded-[6px] border p-4" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              <Bookmark className="h-3 w-3" aria-hidden="true" />
              <span>Bookmarks ({bookmarkedQuestions.length})</span>
            </h2>
            {bookmarkedQuestions.length === 0 ? (
              <p className="py-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                Bookmark questions from the Questions drawer to collect them here for focused retry sessions.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {bookmarkedQuestions.slice(0, 8).map((q) => {
                  const inQueue = Boolean(learningStore.revisionQueue[q.id]);
                  return (
                    <div key={q.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          {q.title}
                        </p>
                        <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {q.difficulty} · {solvedIds.has(q.id) ? 'Solved' : 'Unsolved'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => (inQueue ? onRemoveRevision(q.id) : onAddManualRevision(q.id))}
                          className="rounded-[4px] border px-2 py-0.5 text-[11px] cursor-pointer"
                          style={{
                            borderColor: inQueue ? 'var(--accent-border)' : 'var(--border)',
                            color: inQueue ? 'var(--accent)' : 'var(--text-secondary)',
                          }}
                        >
                          {inQueue ? 'In revision' : '+ Revision'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenQuestion(q.id, { blankRetry: solvedIds.has(q.id) })}
                          className="rounded-[4px] border px-2 py-0.5 text-[11px] cursor-pointer"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                        >
                          {solvedIds.has(q.id) ? 'Retry blank' : 'Open'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 07. Data & Privacy (Export / Import / Reset) */}
        <section aria-label="Data and privacy" className="space-y-3 rounded-[6px] border p-4 sm:p-5" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Data &amp; privacy
              </h2>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                All progress, drafts, and revision history stay strictly in your browser’s local storage. Clearing browser storage removes local data unless you export a backup.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-header)' }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export backup JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-3 text-[12px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', backgroundColor: 'var(--bg-header)' }}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import backup JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportFile}
            />

            <button
              type="button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                onClearLearningHistory();
                setConfirmClear(false);
                setImportStatusMsg('Learning history cleared. Solved questions and saved queries remain intact.');
              }}
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-3 text-[12px] cursor-pointer"
              style={{
                borderColor: confirmClear ? 'var(--warn-border)' : 'var(--border)',
                color: confirmClear ? 'var(--warn)' : 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{confirmClear ? 'Confirm clear history' : 'Clear history'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                onResetAllProgress();
                setConfirmReset(false);
                setImportStatusMsg('All local progress was reset.');
              }}
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[5px] border px-3 text-[12px] cursor-pointer"
              style={{
                borderColor: confirmReset ? 'var(--error-border)' : 'var(--border)',
                color: confirmReset ? 'var(--error)' : 'var(--text-secondary)',
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{confirmReset ? 'Confirm reset ALL progress' : 'Reset progress'}</span>
            </button>
          </div>

          {importStatusMsg && (
            <p className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--accent)' }}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{importStatusMsg}</span>
            </p>
          )}

          {/* Import Validation & Preview Card */}
          {importPreview && (
            <div
              className="space-y-2.5 rounded-[6px] border p-3.5 text-[12px]"
              style={{
                backgroundColor: importPreview.ok ? 'var(--bg-header)' : 'var(--error-soft)',
                borderColor: importPreview.ok ? 'var(--border)' : 'var(--error-border)',
              }}
            >
              {!importPreview.ok ? (
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--error)' }}>{importPreview.error}</span>
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="rounded-[4px] border px-2 py-0.5 text-[11px] cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                  >
                    Dismiss
                  </button>
                </div>
              ) : importPreview.preview && importPreview.payload ? (
                <>
                  <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Import preview (backup validated · SQL is never executed on import)
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>Solved: {importPreview.preview.solvedCount}</span>
                    <span>Saved drafts: {importPreview.preview.savedCodeCount}</span>
                    <span>Bookmarks: {importPreview.preview.bookmarkCount}</span>
                    <span>Attempts: {importPreview.preview.attemptCount}</span>
                    <span>Revisions: {importPreview.preview.revisionCount}</span>
                    {importPreview.preview.unknownIdsSkipped > 0 && (
                      <span style={{ color: 'var(--warn)' }}>
                        Skipped unknown IDs: {importPreview.preview.unknownIdsSkipped}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyImport(importPreview.payload!, 'merge');
                        setImportPreview(null);
                        setImportStatusMsg('Backup merged safely into your existing local data.');
                      }}
                      className="rounded-[4px] px-3 py-1 text-[12px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                    >
                      Merge with existing
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmReplace) {
                          setConfirmReplace(true);
                          return;
                        }
                        onApplyImport(importPreview.payload!, 'replace');
                        setImportPreview(null);
                        setConfirmReplace(false);
                        setImportStatusMsg('Backup replaced local data.');
                      }}
                      className="rounded-[4px] border px-3 py-1 text-[12px] cursor-pointer"
                      style={{
                        borderColor: confirmReplace ? 'var(--error-border)' : 'var(--border)',
                        color: confirmReplace ? 'var(--error)' : 'var(--text-primary)',
                      }}
                    >
                      {confirmReplace ? 'Confirm replace ALL' : 'Replace existing'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportPreview(null);
                        setConfirmReplace(false);
                      }}
                      className="rounded-[4px] border px-2.5 py-1 text-[12px] cursor-pointer"
                      style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </section>
        </>
        )}
      </div>
    </main>
  );
}
