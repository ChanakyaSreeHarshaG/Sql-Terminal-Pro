'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { SqliteLikeDb } from '@/lib/sqlVisualizer/planner';
import {
  deleteInterviewSession,
  getActiveInterviewId,
  loadAllInterviewSessions,
  saveInterviewSession,
  setActiveInterviewId,
} from '@/lib/storage/interviewStore';
import type {
  CustomInterviewConfig,
  InterviewModeId,
  InterviewSession,
} from '@/lib/interview/types';
import InterviewSetup from './InterviewSetup';
import ActiveInterviewWorkspace from './ActiveInterviewWorkspace';
import InterviewReport from './InterviewReport';
import InterviewReplay from './InterviewReplay';
import InterviewHistory from './InterviewHistory';

type InterviewView = 'setup' | 'active' | 'report' | 'replay' | 'history';

interface InterviewShellProps {
  initialView?: 'setup' | 'history';
  sqlModule: {
    Database: new () => SqliteLikeDb & { run: (sql: string) => void; close?: () => void };
  } | null;
  engineReady: boolean;
  solvedIds: Set<string>;
  weakQuestionIds: Set<string>;
  fontSize: number;
  wordWrap: boolean;
  onToggleWordWrap: () => void;
  onPracticeQuestion: (questionId: string) => void;
  onOpenVisualizeFromReplay: (sql: string, questionId: string) => void;
  /** Notify parent shell whether an assessment is actively running so practice shortcuts stay gated */
  onActiveLockChange?: (locked: boolean) => void;
}

export default function InterviewShell({
  initialView,
  sqlModule,
  engineReady,
  solvedIds,
  weakQuestionIds,
  fontSize,
  wordWrap,
  onToggleWordWrap,
  onPracticeQuestion,
  onOpenVisualizeFromReplay,
  onActiveLockChange,
}: InterviewShellProps) {
  const router = useRouter();
  const [view, setView] = useState<InterviewView>(initialView ?? 'setup');
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [selectedSession, setSelectedSession] = useState<InterviewSession | null>(null);
  const [replayQuestionId, setReplayQuestionId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const navigateInterview = useCallback(
    (target: 'setup' | 'history') => {
      setView(target);
      router.push(target === 'history' ? '/sql/interview/history' : '/sql/interview');
    },
    [router]
  );

  useEffect(() => {
    if (initialView) {
      queueMicrotask(() => setView(initialView));
    }
  }, [initialView]);

  useEffect(() => {
    let cancelled = false;
    void loadAllInterviewSessions().then(({ sessions: loaded, corrupted }) => {
      if (cancelled) return;
      setSessions(loaded);
      if (corrupted) {
        setStorageWarning('One or more older interview records could not be read and were safely skipped.');
      }
      const activeId = getActiveInterviewId();
      const active =
        (activeId ? loaded.find((s) => s.id === activeId && s.status === 'active') : null) ??
        loaded.find((s) => s.status === 'active') ??
        null;
      setActiveSession(active);
      setLoading(false);
      if (active && initialView !== 'history') {
        setSelectedSession(active);
        setView('active');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialView]);

  // Keep parent informed of active assessment state
  useEffect(() => {
    onActiveLockChange?.(view === 'active' && Boolean(activeSession));
    return () => onActiveLockChange?.(false);
  }, [view, activeSession, onActiveLockChange]);

  const recentInterviewQuestionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of sessions.slice(0, 3)) {
      for (const qid of s.questionIds) ids.add(qid);
    }
    return ids;
  }, [sessions]);

  const historySessions = useMemo(
    () => sessions.filter((s) => s.status !== 'active'),
    [sessions]
  );

  const handleStartInterview = useCallback(
    async (config: {
      modeId: InterviewModeId;
      modeName: string;
      durationMinutes: number;
      questionIds: string[];
      customConfig?: CustomInterviewConfig;
    }) => {
      const now = Date.now();
      const firstQ = config.questionIds[0];
      const session: InterviewSession = {
        id: `int-${now}-${Math.random().toString(36).slice(2, 7)}`,
        modeId: config.modeId,
        modeName: config.modeName,
        status: 'active',
        startedAt: new Date(now).toISOString(),
        deadlineAt: now + config.durationMinutes * 60 * 1000,
        durationMinutes: config.durationMinutes,
        elapsedSeconds: 0,
        questionIds: config.questionIds,
        activeQuestionIndex: 0,
        drafts: {},
        flaggedIds: [],
        timePerQuestion: {},
        totalQuestions: config.questionIds.length,
        events: firstQ
          ? [
              {
                id: `${now}-start`,
                type: 'question_opened',
                offsetSeconds: 0,
                timestamp: new Date(now).toISOString(),
                questionId: firstQ,
              },
            ]
          : [],
        customConfig: config.customConfig,
      };

      const res = await saveInterviewSession(session);
      if (!res.ok) setStorageWarning(res.error ?? 'Could not save interview session.');
      setActiveInterviewId(session.id);
      setActiveSession(session);
      setSelectedSession(session);
      setSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)]);
      setView('active');
    },
    []
  );

  const handleSessionUpdate = useCallback((next: InterviewSession) => {
    setActiveSession(next);
    setSelectedSession(next);
    void saveInterviewSession(next);
  }, []);

  const handleFinalize = useCallback(async (completed: InterviewSession) => {
    setActiveInterviewId(null);
    setActiveSession(null);
    setSelectedSession(completed);
    await saveInterviewSession(completed);
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('sql-terminal-interview-sync');
      ch.postMessage({ type: 'finalized', sessionId: completed.id });
      ch.close();
    }
    setSessions((prev) => [completed, ...prev.filter((s) => s.id !== completed.id)]);
    setView('report');
  }, []);

  const handleAbandon = useCallback(async (abandoned: InterviewSession) => {
    setActiveInterviewId(null);
    setActiveSession(null);
    await saveInterviewSession(abandoned);
    setSessions((prev) => [abandoned, ...prev.filter((s) => s.id !== abandoned.id)]);
    setView('history');
  }, []);

  const handleRetake = useCallback(
    async (source: InterviewSession) => {
      // Keeps original session immutable and creates a brand-new session with the same question set
      await handleStartInterview({
        modeId: source.modeId,
        modeName: source.modeName,
        durationMinutes: source.durationMinutes,
        questionIds: [...source.questionIds],
        customConfig: source.customConfig,
      });
    },
    [handleStartInterview]
  );

  const handleDelete = useCallback(async (id: string) => {
    await deleteInterviewSession(id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (selectedSession?.id === id) {
      setSelectedSession(null);
      setView('history');
    }
  }, [selectedSession?.id]);

  if (loading) {
    return (
      <main className="flex flex-1 items-center justify-center p-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        Loading interview workspace…
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
      {storageWarning && (
        <div
          className="shrink-0 border-b px-4 py-1.5 text-[12px]"
          style={{ backgroundColor: 'var(--warn-soft)', borderColor: 'var(--warn-border)', color: 'var(--warn)' }}
        >
          {storageWarning}
        </div>
      )}

      {view === 'active' && activeSession ? (
        <ActiveInterviewWorkspace
          key={activeSession.id}
          session={activeSession}
          sqlModule={sqlModule}
          fontSize={fontSize}
          wordWrap={wordWrap}
          onToggleWordWrap={onToggleWordWrap}
          onSessionUpdate={handleSessionUpdate}
          onFinalize={handleFinalize}
          onAbandon={handleAbandon}
          onExitToSetup={() => setView('setup')}
        />
      ) : view === 'replay' && selectedSession ? (
        <InterviewReplay
          key={`${selectedSession.id}-${replayQuestionId ?? 'start'}`}
          session={selectedSession}
          initialQuestionId={replayQuestionId}
          sqlModule={sqlModule}
          onBackToReport={() => setView('report')}
          onOpenVisualize={onOpenVisualizeFromReplay}
          onPracticeQuestion={onPracticeQuestion}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {view === 'setup' && (
            <InterviewSetup
              solvedIds={solvedIds}
              recentInterviewQuestionIds={recentInterviewQuestionIds}
              weakQuestionIds={weakQuestionIds}
              activeSession={activeSession}
              historyCount={historySessions.length}
              engineReady={engineReady}
              onStartInterview={handleStartInterview}
              onResumeActive={() => {
                if (activeSession) {
                  setSelectedSession(activeSession);
                  setView('active');
                }
              }}
              onAbandonActive={() => {
                if (activeSession) {
                  void handleAbandon({
                    ...activeSession,
                    status: 'abandoned',
                    completedAt: new Date().toISOString(),
                  });
                }
              }}
              onOpenHistory={() => navigateInterview('history')}
            />
          )}

          {view === 'report' && selectedSession && (
            <InterviewReport
              session={selectedSession}
              onReplay={(qid) => {
                setReplayQuestionId(qid);
                setView('replay');
              }}
              onPracticeWeak={onPracticeQuestion}
              onRetake={() => void handleRetake(selectedSession)}
              onStartAnother={() => navigateInterview('setup')}
              onBackToHistory={() => navigateInterview('history')}
            />
          )}

          {view === 'history' && (
            <InterviewHistory
              sessions={historySessions}
              onBackToSetup={() => navigateInterview('setup')}
              onViewReport={(s) => {
                setSelectedSession(s);
                setView('report');
              }}
              onReplay={(s, qid) => {
                setSelectedSession(s);
                setReplayQuestionId(qid);
                setView('replay');
              }}
              onRetake={(s) => void handleRetake(s)}
              onDelete={(id) => void handleDelete(id)}
            />
          )}
        </div>
      )}
    </main>
  );
}
