import type { SqlQuestion } from '@/data/sqlPracticeData';
import type { CustomInterviewConfig, InterviewModeId } from './types';
import { INTERVIEW_PRESETS } from './types';

export interface SelectionInput {
  modeId: InterviewModeId;
  allQuestions: SqlQuestion[];
  solvedIds: Set<string>;
  recentInterviewQuestionIds: Set<string>;
  weakQuestionIds?: Set<string>;
  /** Optional manifest-backed set of VERIFIED interview-eligible question IDs */
  eligibleIds?: Set<string>;
  custom?: CustomInterviewConfig;
  /** Deterministic seed (defaults to current time) for repeatable tests */
  seed?: number;
}

export type SelectionResult =
  | { ok: true; questions: SqlQuestion[]; modeName: string; durationMinutes: number }
  | { ok: false; error: string; availableCount: number; requestedCount: number };

/** Simple deterministic PRNG (Mulberry32) so tests are 100% reproducible */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getPatternNumber(category: string): number | null {
  const m = category.match(/^Pattern\s+(\d+):/i);
  return m ? Number(m[1]) : null;
}

/**
 * Deterministic, testable question selection engine.
 * - Guarantees zero duplicate questions inside a session.
 * - Balances concept diversity (avoids stacking questions from one pattern).
 * - Reduces repetition from recent completed interviews when pool permits.
 * - Validates sufficient eligible pool size before starting.
 */
export function selectInterviewQuestions(input: SelectionInput): SelectionResult {
  const {
    modeId,
    allQuestions,
    solvedIds,
    recentInterviewQuestionIds,
    weakQuestionIds = new Set(),
    eligibleIds,
    custom,
    seed = Date.now(),
  } = input;

  const preset = INTERVIEW_PRESETS.find((p) => p.id === modeId) ?? INTERVIEW_PRESETS[0];
  const targetCount = modeId === 'custom' && custom ? custom.questionCount : preset.questionCount;
  const durationMinutes =
    modeId === 'custom' && custom ? custom.durationMinutes : preset.durationMinutes;

  // Build eligible pool strictly respecting mode/custom filters AND optional verified manifest
  let pool = allQuestions.filter((q) => {
    if (eligibleIds && !eligibleIds.has(q.id)) return false;
    const pNum = getPatternNumber(q.category);
    if (modeId === 'custom' && custom) {
      if (!custom.difficulties.includes(q.difficulty)) return false;
      if (custom.track === 'patterns' && pNum === null) return false;
      if (custom.track === 'standard' && pNum !== null) return false;
      if (custom.patternIds.length > 0 && pNum !== null) {
        if (!custom.patternIds.includes(`pat-${pNum}`)) return false;
      }
      if (!custom.includeSolved && solvedIds.has(q.id)) return false;
      return true;
    }

    // Preset mode mapping
    const diffMatch = preset.allowedDifficulties.includes(q.difficulty);
    if (!diffMatch) return false;
    if (pNum !== null) return preset.patternNumbers.includes(pNum);
    return Boolean(preset.includeStandard);
  });

  // Deduplicate pool defensively
  const seen = new Set<string>();
  pool = pool.filter((q) => {
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });

  if (pool.length < targetCount) {
    return {
      ok: false,
      availableCount: pool.length,
      requestedCount: targetCount,
      error: `Only ${pool.length} question${pool.length === 1 ? '' : 's'} match your current filters, but ${targetCount} were requested. Broaden difficulty, patterns, or include solved questions.`,
    };
  }

  const rng = mulberry32(seed);
  const scored = pool.map((q) => {
    let score = rng() * 0.4; // controlled randomness
    // Avoid recent interview repeats
    if (!recentInterviewQuestionIds.has(q.id)) score += 3.0;
    // Prefer weak topics when requested (or subtly in non-custom modes)
    if (weakQuestionIds.has(q.id)) score += modeId === 'custom' && custom?.prioritizeWeak ? 4.0 : 1.0;
    // Gently favor unsolved questions in presets
    if (modeId !== 'custom' && !solvedIds.has(q.id)) score += 1.5;
    return { q, score, cat: q.category };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pick diverse concepts first (at most 1 per category on pass 1, then fill remainder)
  const chosen: SqlQuestion[] = [];
  const usedIds = new Set<string>();
  const usedCats = new Set<string>();

  for (const item of scored) {
    if (chosen.length >= targetCount) break;
    if (usedCats.has(item.cat)) continue;
    chosen.push(item.q);
    usedIds.add(item.q.id);
    usedCats.add(item.cat);
  }

  if (chosen.length < targetCount) {
    for (const item of scored) {
      if (chosen.length >= targetCount) break;
      if (usedIds.has(item.q.id)) continue;
      chosen.push(item.q);
      usedIds.add(item.q.id);
    }
  }

  // Optional final shuffle when Custom requests randomized order
  if (modeId === 'custom' && custom?.randomizeOrder) {
    for (let i = chosen.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
    }
  }

  return {
    ok: true,
    questions: chosen,
    modeName: preset.name,
    durationMinutes,
  };
}
