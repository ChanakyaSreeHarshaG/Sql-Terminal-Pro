'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import vizPresetsRaw from '@/data/pandas/viz-presets.json';
import type { PythonSandboxClient } from '@/lib/python/runnerClient';
import type { PandasDatasetSpec, PandasPreview, PandasVizPreset } from '@/lib/pandas/types';
import DataFrameViewer from './DataFrameViewer';
import SharedPlaybackBar from '@/components/visualizer/SharedPlaybackBar';
import VizFallbackCard from '@/components/visualizer/VizFallbackCard';
import type { VizPlaybackSpeed } from '@/lib/visualizer/types';

const VIZ_PRESETS = vizPresetsRaw as unknown as PandasVizPreset[];

interface VizStepDeltas {
  rowsDelta: number;
  colsAdded: string[];
  colsRemoved: string[];
  nullsDelta: number;
  dupCount: number;
}

interface VizStepOut {
  title: string;
  explanation: string;
  code: string;
  highlightCols: string[];
  ops?: string[];
  line?: number;
  deltas?: VizStepDeltas | null;
  preview: PandasPreview;
}

interface PandasVisualizerModalProps {
  open: boolean;
  clientRef: React.RefObject<PythonSandboxClient | null>;
  initialPresetId?: string;
  userCode?: string;
  userFunctionName?: string;
  userInputs?: Record<string, PandasDatasetSpec>;
  onClose: () => void;
}

export default function PandasVisualizerModal({
  open,
  clientRef,
  initialPresetId,
  userCode,
  userFunctionName,
  userInputs,
  onClose,
}: PandasVisualizerModalProps) {
  const canVisualizeUser = Boolean(userCode?.trim() && userFunctionName && userInputs);
  const [sourceMode, setSourceMode] = useState<'user' | 'preset'>(canVisualizeUser ? 'user' : 'preset');
  const [presetId, setPresetId] = useState(initialPresetId || VIZ_PRESETS[0].id);
  const [steps, setSteps] = useState<VizStepOut[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<VizPlaybackSpeed>(1);
  const [tab, setTab] = useState<'after' | 'before' | 'changes'>('after');
  const seqRef = useRef(0);

  const preset = useMemo(
    () => VIZ_PRESETS.find((p) => p.id === presetId) ?? VIZ_PRESETS[0],
    [presetId]
  );

  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      queueMicrotask(() => {
        if (initialPresetId && VIZ_PRESETS.some((p) => p.id === initialPresetId)) {
          setPresetId(initialPresetId);
        }
        setSourceMode(userCode?.trim() && userFunctionName && userInputs ? 'user' : 'preset');
      });
    }
    if (!open && prevOpenRef.current) {
      queueMicrotask(() => setPlaying(false));
    }
    prevOpenRef.current = open;
  }, [open, initialPresetId, userCode, userFunctionName, userInputs]);

  useEffect(() => {
    if (!open) return;
    const client = clientRef.current;
    if (!client) return;
    const mySeq = ++seqRef.current;
    queueMicrotask(() => {
      setLoading(true);
      setErr(null);
      setUnsupported([]);
      setTruncated(false);
      setIdx(0);
      setPlaying(false);
    });

    const promise =
      sourceMode === 'user' && userCode && userFunctionName && userInputs
        ? client.visualizePandasUserCode({
            code: userCode,
            functionName: userFunctionName,
            inputs: userInputs,
            timeoutMs: 10000,
          })
        : client.visualizePandas({ stages: preset.stages, inputs: preset.inputs, timeoutMs: 10000 });

    void promise.then((res) => {
      if (mySeq !== seqRef.current) return;
      setLoading(false);
      if (res.ok === true && Array.isArray(res.steps)) {
        setSteps(res.steps as VizStepOut[]);
        setTruncated(Boolean(res.truncated));
      } else {
        setSteps([]);
        setUnsupported(Array.isArray(res.unsupportedConstructs) ? (res.unsupportedConstructs as string[]) : []);
        setErr(typeof res.error === 'string' ? res.error : 'Visualization unavailable for this transformation.');
      }
    });
  }, [open, sourceMode, preset, clientRef, userCode, userFunctionName, userInputs]);

  useEffect(() => {
    if (!open || !playing || steps.length <= 1) return undefined;
    if (idx >= steps.length - 1) {
      queueMicrotask(() => setPlaying(false));
      return undefined;
    }
    const t = window.setTimeout(() => setIdx((i) => Math.min(steps.length - 1, i + 1)), Math.round(1100 / speed));
    return () => window.clearTimeout(t);
  }, [open, playing, idx, steps.length, speed]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const cur = steps[Math.min(idx, Math.max(0, steps.length - 1))] ?? null;
  const prev = idx > 0 ? steps[idx - 1] : steps[0] ?? null;
  const shapeChange =
    cur?.preview.shape && prev?.preview.shape
      ? `${prev.preview.shape[0]}×${prev.preview.shape[1]} → ${cur.preview.shape[0]}×${cur.preview.shape[1]}`
      : '';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-2 sm:p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="DataFrame transformation visualizer"
        className="flex h-[94dvh] w-full max-w-[1200px] flex-col overflow-hidden rounded-[8px] border"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[14px] font-semibold">DataFrame transformation visualizer</h2>
            {canVisualizeUser && (
              <div
                className="inline-flex rounded-[5px] border p-0.5 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border)' }}
              >
                <button
                  type="button"
                  aria-pressed={sourceMode === 'user'}
                  onClick={() => setSourceMode('user')}
                  className="rounded-[4px] px-2 py-0.5 cursor-pointer"
                  style={{
                    backgroundColor: sourceMode === 'user' ? 'var(--bg-elevated)' : 'transparent',
                    color: sourceMode === 'user' ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  Your code
                </button>
                <button
                  type="button"
                  aria-pressed={sourceMode === 'preset'}
                  onClick={() => setSourceMode('preset')}
                  className="rounded-[4px] px-2 py-0.5 cursor-pointer"
                  style={{
                    backgroundColor: sourceMode === 'preset' ? 'var(--bg-elevated)' : 'transparent',
                    color: sourceMode === 'preset' ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  Guided examples
                </button>
              </div>
            )}
            <span className="font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              {sourceMode === 'user' ? 'Single AST-instrumented execution · independent of grading' : 'Real Pandas 2.2 · Guided'}
              {truncated ? ' · truncated at 25 steps' : ''}
            </span>
          </div>
          <button type="button" aria-label="Close visualizer" onClick={onClose} className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[5px] cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Guided Preset Strip (shown only in Guided examples mode) */}
        {sourceMode === 'preset' && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b px-3 py-2" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            {VIZ_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === presetId}
                onClick={() => setPresetId(p.id)}
                className="shrink-0 rounded-[4px] border px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: p.id === presetId ? 'var(--accent-soft)' : 'var(--bg-app)',
                  borderColor: p.id === presetId ? 'var(--accent-border)' : 'var(--border)',
                  color: p.id === presetId ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Split Body: Left Steps / Right Before-After-Changes */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row overflow-hidden">
          <aside className="w-full md:w-[34%] shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r p-4 space-y-3" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <p className="font-mono text-[11px] uppercase" style={{ color: 'var(--accent)' }}>
              {sourceMode === 'user' ? `Your pipeline · ${userFunctionName}()` : preset.concept}
            </p>
            <div className="space-y-2">
              {steps.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => { setPlaying(false); setIdx(i); }}
                  className="w-full rounded-[5px] border p-2.5 text-left transition-colors duration-150 cursor-pointer"
                  style={{
                    backgroundColor: i === idx ? 'var(--accent-soft)' : 'var(--bg-header)',
                    borderColor: i === idx ? 'var(--accent-border)' : 'var(--border)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="font-mono text-[11px] font-semibold" style={{ color: i === idx ? 'var(--accent)' : 'var(--text-primary)' }}>
                      {i + 1}. {s.title}
                    </p>
                    {s.ops && s.ops.length > 0 && (
                      <span className="rounded-[3px] border px-1 py-0 font-mono text-[9.5px] uppercase" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                        {s.ops[0]}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {s.explanation}
                  </p>
                  {s.deltas && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      <span>rows {s.deltas.rowsDelta >= 0 ? `+${s.deltas.rowsDelta}` : s.deltas.rowsDelta}</span>
                      {s.deltas.colsAdded.length > 0 && (
                        <span style={{ color: 'var(--accent)' }}>+{s.deltas.colsAdded.length} col</span>
                      )}
                      {s.deltas.colsRemoved.length > 0 && (
                        <span style={{ color: 'var(--warn)' }}>-{s.deltas.colsRemoved.length} col</span>
                      )}
                      {s.deltas.nullsDelta !== 0 && (
                        <span>nulls {s.deltas.nullsDelta >= 0 ? `+${s.deltas.nullsDelta}` : s.deltas.nullsDelta}</span>
                      )}
                    </div>
                  )}
                  <pre className="mt-1.5 overflow-x-auto rounded-[4px] border p-2 font-mono text-[10.5px]" style={{ backgroundColor: 'var(--bg-editor)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                    {s.code}
                  </pre>
                </button>
              ))}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-[38px] shrink-0 items-center justify-between border-b px-3" style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}>
              <div role="tablist" aria-label="Transformation comparison" className="flex h-full items-center gap-4">
                {(['after', 'before', 'changes'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className="relative flex h-full items-center text-[12.5px] font-medium capitalize cursor-pointer"
                    style={{ color: tab === t ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {t}
                    {tab === t && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--accent)' }} />}
                  </button>
                ))}
              </div>
              {shapeChange && (
                <span className="font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
                  Shape: {shapeChange}
                </span>
              )}
            </div>

            {loading ? (
              <div className="flex flex-1 items-center justify-center p-6 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                {sourceMode === 'user'
                  ? 'Executing AST-instrumented learner code in Pandas 2.2…'
                  : 'Executing transformation in real Pandas 2.2…'}
              </div>
            ) : err ? (
              <div className="flex flex-1 items-center justify-center overflow-y-auto px-4">
                <VizFallbackCard
                  info={{
                    kind: unsupported.length > 0 ? 'unsupported_operation' : 'runtime_error',
                    title:
                      sourceMode === 'user'
                        ? 'Learner-code visualization unavailable'
                        : 'Guided example failed',
                    message: err,
                    unsupportedConstructs: unsupported,
                  }}
                  onOpenExample={sourceMode === 'user' ? () => setSourceMode('preset') : undefined}
                  onReturnToEditor={onClose}
                />
              </div>
            ) : tab === 'changes' ? (
              <div className="grid min-h-0 flex-1 grid-rows-2 md:grid-rows-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DataFrameViewer preview={prev?.preview ? { ...prev.preview, label: `Before (${prev.title})` } : null} compact />
                </div>
                <div className="flex min-h-0 flex-col overflow-hidden">
                  <DataFrameViewer preview={cur?.preview ? { ...cur.preview, label: `After (${cur.title})` } : null} highlightCols={cur?.highlightCols} compact />
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <DataFrameViewer
                  preview={tab === 'before' ? (prev?.preview ?? null) : (cur?.preview ?? null)}
                  highlightCols={tab === 'after' ? cur?.highlightCols : []}
                />
              </div>
            )}
          </div>
        </div>

        {/* Unified Accessible Playback Footer */}
        <SharedPlaybackBar
          stepIndex={idx}
          totalSteps={steps.length}
          isPlaying={playing}
          speed={speed}
          onRestart={() => { setPlaying(false); setIdx(0); }}
          onPrev={() => { setPlaying(false); setIdx((i) => Math.max(0, i - 1)); }}
          onNext={() => { setPlaying(false); setIdx((i) => Math.min(steps.length - 1, i + 1)); }}
          onTogglePlay={() => { if (idx >= steps.length - 1) setIdx(0); setPlaying((p) => !p); }}
          onSeek={(nextIdx) => { setPlaying(false); setIdx(nextIdx); }}
          onSpeedChange={setSpeed}
        />
      </div>
    </div>
  );
}
