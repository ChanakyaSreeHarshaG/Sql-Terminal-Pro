'use client';

import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { VIZ_PLAYBACK_SPEEDS, type VizPlaybackSpeed } from '@/lib/visualizer/types';

interface SharedPlaybackBarProps {
  stepIndex: number;
  totalSteps: number;
  isPlaying: boolean;
  speed: VizPlaybackSpeed;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onRestart: () => void;
  onPrev: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
  onSeek: (index: number) => void;
  onSpeedChange: (speed: VizPlaybackSpeed) => void;
  stickyMobile?: boolean;
  disabled?: boolean;
}

/**
 * Unified accessible playback control bar shared across SQL, Python, and Pandas visualizers.
 * Supports 0.25x, 0.5x, 1x, 1.5x, and 2x playback speeds, timeline scrubbing,
 * fullscreen toggle, and compact sticky mobile ergonomics.
 */
export default function SharedPlaybackBar({
  stepIndex,
  totalSteps,
  isPlaying,
  speed,
  isFullscreen,
  onToggleFullscreen,
  onRestart,
  onPrev,
  onNext,
  onTogglePlay,
  onSeek,
  onSpeedChange,
  stickyMobile = false,
  disabled = false,
}: SharedPlaybackBarProps) {
  const safeTotal = Math.max(1, totalSteps);
  const clampedIdx = Math.min(Math.max(0, stepIndex), safeTotal - 1);
  const atEnd = clampedIdx >= safeTotal - 1;

  return (
    <div
      role="region"
      aria-label="Visualization playback controls"
      className={`flex flex-wrap items-center gap-2 border-t px-3 py-2 text-[12px] ${
        stickyMobile ? 'sticky bottom-0 z-20' : ''
      }`}
      style={{
        backgroundColor: 'var(--bg-header)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onRestart}
          disabled={disabled || totalSteps === 0}
          aria-label="Restart visualization"
          title="Restart (Home)"
          className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onPrev}
          disabled={disabled || clampedIdx <= 0}
          aria-label="Previous step"
          title="Previous step (←)"
          className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={disabled || totalSteps <= 1}
          aria-label={isPlaying ? 'Pause visualization' : atEnd ? 'Replay visualization' : 'Play visualization'}
          title="Play / Pause (Space)"
          className="inline-flex h-7 items-center gap-1 rounded-[5px] px-2.5 text-[12px] font-semibold disabled:opacity-35 cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{atEnd ? 'Replay' : 'Play'}</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={disabled || clampedIdx >= safeTotal - 1}
          aria-label="Next step"
          title="Next step (→)"
          className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[5px] border disabled:opacity-35 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Timeline scrubber */}
      <div className="flex min-w-[120px] flex-1 items-center gap-2">
        <input
          type="range"
          min={0}
          max={Math.max(0, totalSteps - 1)}
          value={clampedIdx}
          disabled={disabled || totalSteps <= 1}
          aria-label="Visualization timeline"
          aria-valuetext={`Step ${clampedIdx + 1} of ${totalSteps}`}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
        />
        <span
          className="shrink-0 font-mono text-[11px] tabular-nums"
          style={{ color: 'var(--text-secondary)' }}
        >
          {totalSteps > 0 ? `${clampedIdx + 1} / ${totalSteps}` : '0 / 0'}
        </span>
      </div>

      {/* Speed & fullscreen */}
      <div className="flex shrink-0 items-center gap-1.5">
        <label className="sr-only" htmlFor="viz-playback-speed">
          Playback speed
        </label>
        <select
          id="viz-playback-speed"
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => onSpeedChange(Number(e.target.value) as VizPlaybackSpeed)}
          className="h-7 rounded-[5px] border px-1.5 font-mono text-[11px] cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border)',
            color: 'var(--text-primary)',
          }}
        >
          {VIZ_PLAYBACK_SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Expand fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Expand fullscreen'}
            className="ide-icon-btn grid h-7 w-7 place-items-center rounded-[5px] border cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
