// Deterministic run recording + replay for Daily leaderboard verification.
// Pure TypeScript (no DOM): shared by the browser client and the Vercel API.
import { ALL_CHAOS_SLOTS, ALL_STANDARD_SLOTS } from './crossings.js';
import { createGameEngine, type EngineConfig, type GameEngine } from './engine.js';
import type { InputFrame, LogicalSlot } from './types.js';

const SLOT_CODES: readonly LogicalSlot[] = [...ALL_STANDARD_SLOTS, ...ALL_CHAOS_SLOTS];
const SLOT_INDEX = new Map<LogicalSlot, number>(SLOT_CODES.map((s, i) => [s, i]));

/** Hard cap on replay length: 30 minutes of 60 Hz ticks. */
export const MAX_REPLAY_TICKS = 60 * 60 * 30;

/**
 * Compact input log. Each entry covers one tick where something changed:
 *   [tickDelta, justPressedCodes, heldCodes]   — input change
 *   [tickDelta, -1]                            — run resumed from pause (before this tick)
 * Ticks with no new presses and unchanged held keys are skipped.
 */
export type ReplayEntry = [number, number[], number[]] | [number, -1];

export interface RunLog {
  v: 1;
  ticks: number;
  entries: ReplayEntry[];
}

export interface RunRecorder {
  /** Wraps engine.step: records the frame then advances the sim. */
  step(engine: GameEngine, frame: InputFrame): ReturnType<GameEngine['step']>;
  /** Call when the engine is un-paused (affects Twister hold-to-resume). */
  markResume(): void;
  getLog(): RunLog;
}

const encode = (slots: readonly LogicalSlot[]): number[] =>
  slots.map((s) => SLOT_INDEX.get(s) ?? -2).filter((c) => c >= 0);

export function createRunRecorder(): RunRecorder {
  const entries: ReplayEntry[] = [];
  let tick = 0;
  let lastEntryTick = 0;
  let prevHeldKey = '';

  return {
    step(engine, frame) {
      const pressed = encode(frame.justPressed);
      const held = encode(frame.held).sort((a, b) => a - b);
      const heldKey = held.join(',');
      if (pressed.length > 0 || heldKey !== prevHeldKey) {
        entries.push([tick - lastEntryTick, pressed, held]);
        lastEntryTick = tick;
        prevHeldKey = heldKey;
      }
      tick += 1;
      return engine.step(frame);
    },
    markResume() {
      entries.push([tick - lastEntryTick, -1]);
      lastEntryTick = tick;
    },
    getLog: () => ({ v: 1, ticks: tick, entries: entries.slice() }),
  };
}

export interface ReplayResult {
  ok: boolean;
  error?: string;
  stones: number;
  score: number;
  milestones: number;
}

const emptyFrame = (): InputFrame => ({
  justPressed: [],
  held: [],
  justReleased: [],
  pausePressed: false,
  retryPressed: false,
  confirmPressed: false,
  activeDevice: 'keyboard',
  gamepadBrand: 'xbox',
  controllerDisconnected: false,
});

/** Re-simulates a recorded run from scratch and returns the result the sim actually produces. */
export function replayRun(config: EngineConfig, log: unknown): ReplayResult {
  const fail = (error: string): ReplayResult => ({ ok: false, error, stones: 0, score: 0, milestones: 0 });
  if (!log || typeof log !== 'object') return fail('missing log');
  const { v, ticks, entries } = log as Partial<RunLog>;
  if (v !== 1 || !Number.isInteger(ticks) || !Array.isArray(entries)) return fail('bad log');
  if ((ticks as number) < 1 || (ticks as number) > MAX_REPLAY_TICKS) return fail('bad length');

  const engine = createGameEngine({ ...config, extendedWobble: false });
  let held: LogicalSlot[] = [];
  let tick = 0;
  let entryTick = 0;

  const decode = (codes: unknown): LogicalSlot[] | null => {
    if (!Array.isArray(codes) || codes.length > SLOT_CODES.length) return null;
    const out: LogicalSlot[] = [];
    for (const c of codes) {
      if (!Number.isInteger(c) || c < 0 || c >= SLOT_CODES.length) return null;
      out.push(SLOT_CODES[c]);
    }
    return out;
  };

  const runUntil = (target: number): void => {
    while (tick < target) {
      engine.step({ ...emptyFrame(), held });
      tick += 1;
    }
  };

  for (const entry of entries) {
    if (!Array.isArray(entry)) return fail('bad entry');
    const delta = entry[0];
    if (!Number.isInteger(delta) || delta < 0) return fail('bad delta');
    entryTick += delta;
    if (entryTick >= (ticks as number) + 1) return fail('entry past end');
    runUntil(entryTick);

    if (entry[1] === -1) {
      engine.setPaused(true);
      engine.setPaused(false);
      continue;
    }
    const pressed = decode(entry[1]);
    const nextHeld = decode(entry[2]);
    if (!pressed || !nextHeld) return fail('bad slots');
    const prevHeld = held;
    held = nextHeld;
    engine.step({
      ...emptyFrame(),
      justPressed: pressed,
      held,
      justReleased: prevHeld.filter((s) => !held.includes(s)),
    });
    tick += 1;
  }
  runUntil(ticks as number);

  const st = engine.getState();
  return { ok: true, stones: st.stonesCrossed, score: st.score, milestones: st.milestonesCleared };
}
