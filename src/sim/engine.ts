import {
  CROSSING_CONFIGS,
  extendEndlessGraph,
  generateCrossingGraph,
  getSlotSide,
  isLeapGap,
} from './crossings.js';
import { TUNING } from './tuning.js';
import type {
  CrossingId,
  GameMode,
  GameState,
  InputFrame,
  LogicalSlot,
  SimEvent,
  StoneNode,
} from './types.js';

export interface EngineConfig {
  crossingId: CrossingId;
  stage?: number;
  mode: GameMode;
  seed: number;
  chaosKeys: boolean;
  extendedWobble?: boolean;
}

export interface GameEngine {
  step(input: InputFrame): SimEvent[];
  getState(): Readonly<GameState>;
  reset(newSeed?: number): void;
  setPaused(paused: boolean): void;
  setExtendedWobble(enabled: boolean): void;
}

function makeInitialState(cfg: EngineConfig): GameState {
  const stage = cfg.stage ?? 1;
  const graph = generateCrossingGraph(cfg.crossingId, cfg.seed, cfg.mode, cfg.chaosKeys, undefined, stage);
  const startY = cfg.crossingId === 'cloud' ? 10 : 0;
  return {
    crossingId: cfg.crossingId,
    stage: graph.stage,
    mode: cfg.mode,
    seed: cfg.seed,
    chaosKeys: cfg.chaosKeys,
    paused: false,
    twisterResumeHoldRequired: false,
    playerState: 'BankIdle',
    graph,
    currentStoneId: null,
    backStoneId: null,
    targetStoneId: null,
    lastFootSide: 'right',
    oneLegHop: false,
    playerX: 0,
    playerY: startY,
    playerZ: 0,
    arcProgress: 0,
    arcDuration: TUNING.STEP_DURATION_BASE,
    arcApex: TUNING.STEP_APEX_STD,
    arcStartX: 0,
    arcStartY: startY,
    arcStartZ: 0,
    wobbleTimer: 0,
    wobbleMax: TUNING.WOBBLE_WINDOW_STD,
    wobbleReason: null,
    sinkElapsed: 0,
    echoRemaining: 0,
    chordHalfSlot: null,
    chordTimer: 0,
    bridgeProgress: 0,
    bridgeCleared: 0,
    currentActive: false,
    currentZ: -10,
    activeLanternStoneId: null,
    lanternTimer: 0,
    lanternDuration: 3.2,
    lanternsCollected: 0,
    surgeActive: false,
    surgeTimer: 0,
    flow4Streak: 0,
    triggeredSurge: false,
    echoCleared: 0,
    chordCleared: 0,
    cleanStreak: 0,
    maxCleanStreak: 0,
    milestonesCleared: 0,
    leapTimer: 0,
    splashTimer: 0,
    clearTimer: 0,
    fallVelY: 0,
    elapsedTime: 0,
    timeSinceLastStep: 0,
    stonesCrossed: 0,
    score: 0,
    flowSteps: 0,
    flowMultiplier: 1,
    maxFlow: 1,
    wobbleCount: 0,
    savedCount: 0,
    shortcutCount: 0,
    altitudeTier: cfg.crossingId === 'cloud' ? 3 : 0,
    bufferedSlot: null,
    bufferedFrames: 0,
    dryshod: true,
  };
}

export function createGameEngine(config: EngineConfig): GameEngine {
  let extendedWobble = Boolean(config.extendedWobble);
  let state = makeInitialState(config);
  let stoneMap = new Map<number, StoneNode>(state.graph.stones.map((s) => [s.id, s]));
  const resolvedLanternIds = new Set<number>();

  const rebuildMap = (): void => {
    stoneMap = new Map<number, StoneNode>(state.graph.stones.map((s) => [s.id, s]));
  };

  const getStone = (id: number | null): StoneNode | null => {
    if (id === null) return null;
    return stoneMap.get(id) ?? null;
  };

  const getNextStones = (): StoneNode[] => {
    if (state.currentStoneId === null) {
      return state.graph.stones.length > 0 ? [state.graph.stones[0]] : [];
    }
    const cur = getStone(state.currentStoneId);
    if (!cur) return [];
    return cur.nextIds
      .map((id) => stoneMap.get(id))
      .filter((s): s is StoneNode => Boolean(s));
  };

  const isEndlessMode = (): boolean => {
    return state.crossingId === 'endless' || state.crossingId === 'daily';
  };

  const isSkyEnvironment = (): boolean => {
    return state.crossingId === 'cloud' || (isEndlessMode() && state.altitudeTier >= 2);
  };

  const wobbleWindowForCurrent = (): number => {
    const base = TUNING.WOBBLE_WINDOW_STD;
    return extendedWobble ? base * TUNING.WOBBLE_ASSIST_MULTIPLIER : base;
  };

  const triggerSplash = (
    reason: 'mash' | 'wobble_timeout' | 'sink_timeout' | 'released_foot' | 'leap_miss' | 'current_swept',
    events: SimEvent[]
  ): void => {
    state.playerState = 'Falling';
    state.splashTimer = 0;
    state.fallVelY = 2.4;
    state.dryshod = false;
    state.flowMultiplier = 1;
    state.flowSteps = 0;
    state.flow4Streak = 0;
    state.cleanStreak = 0;
    if (state.surgeActive) {
      state.surgeActive = false;
      state.surgeTimer = 0;
      events.push({ type: 'SURGE_END' });
    }
    state.chordHalfSlot = null;
    state.chordTimer = 0;
    state.bufferedSlot = null;
    state.bufferedFrames = 0;
    events.push({
      type: 'SPLASH',
      reason,
      isSky: isSkyEnvironment(),
      x: state.playerX,
      y: state.playerY,
      z: state.playerZ,
    });
  };

  const triggerWobble = (
    reason: 'wrong_key' | 'mash' | 'tangle',
    events: SimEvent[],
    wrongSlot?: LogicalSlot
  ): void => {
    const stoneId = state.currentStoneId ?? 0;
    state.playerState = 'Wobbling';
    state.wobbleMax = wobbleWindowForCurrent();
    state.wobbleTimer = state.wobbleMax;
    state.wobbleReason = reason;
    state.wobbleCount += 1;
    state.dryshod = false;
    state.flowMultiplier = 1;
    state.flowSteps = 0;
    state.flow4Streak = 0;
    state.cleanStreak = 0;
    if (state.surgeActive) {
      state.surgeActive = false;
      state.surgeTimer = 0;
      events.push({ type: 'SURGE_END' });
    }
    state.chordHalfSlot = null;
    state.chordTimer = 0;
    events.push({ type: 'WOBBLE_START', stoneId, reason, wrongSlot });
  };

  const launchJump = (target: StoneNode, isRecovery: boolean, events: SimEvent[]): void => {
    const fromId = state.currentStoneId;
    const footSide = state.mode === 'stride' ? target.side : getSlotSide(target.slot);
    const oneLegHop = state.mode === 'stride' && fromId !== null && footSide === state.lastFootSide;
    state.lastFootSide = footSide;
    state.oneLegHop = oneLegHop;

    if (!isRecovery && fromId !== null && state.timeSinceLastStep <= TUNING.FLOW_CADENCE_MAX_GAP) {
      state.flowSteps += 1;
      const tier = Math.min(
        TUNING.FLOW_MAX_MULTIPLIER,
        1 + Math.floor(state.flowSteps / TUNING.FLOW_STEPS_PER_TIER)
      );
      state.flowMultiplier = tier;
      if (tier > state.maxFlow) state.maxFlow = tier;
    }

    const flowFactor = (state.flowMultiplier - 1) / (TUNING.FLOW_MAX_MULTIPLIER - 1);
    const stdDur =
      TUNING.STEP_DURATION_BASE -
      flowFactor * (TUNING.STEP_DURATION_BASE - TUNING.STEP_DURATION_MIN);

    state.playerState = 'Airborne';
    state.targetStoneId = target.id;
    state.arcStartX = state.playerX;
    state.arcStartY = state.playerY;
    state.arcStartZ = state.playerZ;
    state.arcProgress = 0;
    state.arcDuration = target.isShortcut ? TUNING.SHORTCUT_DURATION : isRecovery ? 0.18 : stdDur;
    state.arcApex = target.isShortcut ? TUNING.STEP_APEX_SHORTCUT : TUNING.STEP_APEX_STD;
    state.timeSinceLastStep = 0;
    state.bufferedSlot = null;
    state.bufferedFrames = 0;
    state.wobbleReason = null;

    events.push({
      type: 'STEP_LAUNCH',
      fromId,
      toId: target.id,
      isShortcut: target.isShortcut,
      oneLegHop,
      flowMultiplier: state.flowMultiplier,
    });
  };

  const landOnStone = (stone: StoneNode, events: SimEvent[]): boolean => {
    state.currentStoneId = stone.id;
    state.targetStoneId = null;
    state.playerX = stone.x;
    state.playerY = stone.y;
    state.playerZ = stone.type === 'bridge' ? stone.z - 0.82 : stone.z;
    state.sinkElapsed = 0;
    state.echoRemaining = 0;
    state.chordHalfSlot = null;
    state.chordTimer = 0;
    state.bridgeProgress = stone.type === 'bridge' ? 1 : 0;
    state.stonesCrossed = Math.max(state.stonesCrossed, stone.index + 1);
    state.cleanStreak += 1;
    if (state.cleanStreak > state.maxCleanStreak) state.maxCleanStreak = state.cleanStreak;
    // Internal energy level (1-4) for subtle trail/audio lift, driven purely by Clean Streak
    state.flowMultiplier = 1 + Math.min(3, Math.floor(state.cleanStreak / 5));
    if (state.flowMultiplier > state.maxFlow) state.maxFlow = state.flowMultiplier;
    if (stone.type === 'echo') state.echoCleared += 1;
    if (stone.type === 'chord') state.chordCleared += 1;

    const surgeMult = state.surgeActive ? 2 : 1;
    const basePts = stone.isShortcut
      ? TUNING.SCORE_SHORTCUT
      : stone.type === 'chord'
        ? TUNING.SCORE_FLOW_LAND + 100
        : TUNING.SCORE_LAND;
    const streakBonus = Math.min(state.cleanStreak - 1, 60) * 15;
    state.score += (basePts + streakBonus) * surgeMult;
    if (stone.isShortcut) state.shortcutCount += 1;

    // Collect Fading Golden Lantern if reached before timer expires
    if (stone.hasLantern && !resolvedLanternIds.has(stone.id)) {
      const isLive = state.activeLanternStoneId === stone.id ? state.lanternTimer > 0 : true;
      resolvedLanternIds.add(stone.id);
      if (state.activeLanternStoneId === stone.id) {
        state.activeLanternStoneId = null;
        state.lanternTimer = 0;
      }
      if (isLive) {
        const bonus = 500 * surgeMult;
        state.score += bonus;
        state.lanternsCollected += 1;
        state.flow4Streak += 2;
        events.push({ type: 'LANTERN_COLLECT', stoneId: stone.id, bonus, x: stone.x, y: stone.y, z: stone.z });
      }
    }

    // Spirit Surge: 15 consecutive clean stones without wobbling ignites 8s of 2× score (NO misstep shield)
    if (!state.surgeActive) {
      state.flow4Streak += 1;
      if (state.flow4Streak >= 15) {
        state.surgeActive = true;
        state.surgeTimer = 8.0;
        state.triggeredSurge = true;
        state.flow4Streak = 0;
        events.push({ type: 'SURGE_START' });
      }
    }

    if (isEndlessMode()) {
      const tier = stone.index >= 75 ? 3 : stone.index >= 50 ? 2 : stone.index >= 25 ? 1 : 0;
      state.altitudeTier = tier;
      const mainCount = state.graph.stones.filter((s) => !s.isShortcut).length;
      if (mainCount - stone.index < 14) {
        state.graph = extendEndlessGraph(state.graph, 24);
        rebuildMap();
      }
      // Every 25th stone triggers a Torii Milestone Gate celebration!
      if ((stone.index + 1) % 25 === 0) {
        const gateIndex = Math.floor((stone.index + 1) / 25);
        if (gateIndex > state.milestonesCleared) {
          state.milestonesCleared = gateIndex;
          state.score += 500;
          events.push({
            type: 'MILESTONE_GATE',
            gateIndex,
            stoneIndex: stone.index,
            x: stone.x,
            y: stone.y,
            z: stone.z,
          });
        }
      }
    }

    events.push({
      type: 'LAND',
      stoneId: stone.id,
      stoneType: stone.type,
      flowMultiplier: state.flowMultiplier,
      isShortcut: stone.isShortcut,
    });
    if (stone.type === 'bridge') {
      events.push({
        type: 'BRIDGE_STEP',
        stoneId: stone.id,
        stepIndex: 1,
        x: state.playerX,
        y: state.playerY,
        z: state.playerZ,
      });
    }

    // Check Crossing Clear for discrete crossings → launch heroic leap onto far-bank Torii platform
    if (!isEndlessMode() && stone.nextIds.length === 0) {
      state.playerState = 'Cleared';
      state.clearTimer = 0;
      state.arcStartX = stone.x;
      state.arcStartY = stone.y;
      state.arcStartZ = stone.z;
      state.score += TUNING.SCORE_CLEAR + (state.dryshod ? TUNING.SCORE_DRYSHOD : 0);
      events.push({
        type: 'CROSSING_CLEAR',
        timeSec: Number(state.elapsedTime.toFixed(2)),
        score: state.score,
        dryshod: state.dryshod,
        maxFlow: state.maxFlow,
      });
      return false;
    }

    state.playerState = 'Grounded';
    return true;
  };

  const advanceBridgeStep = (cur: StoneNode, isRecovery: boolean, events: SimEvent[]): void => {
    if (!cur.sequenceSlots || state.bridgeProgress >= 3) return;
    const nextIdx = state.bridgeProgress; // 1 (beat 2) or 2 (beat 3)
    const stepSlot = cur.sequenceSlots[nextIdx];
    state.bridgeProgress = nextIdx + 1; // 2 or 3
    state.playerState = 'Grounded';
    state.sinkElapsed = 0;
    state.playerZ = state.bridgeProgress === 2 ? cur.z : cur.z + 0.82;
    state.lastFootSide = getSlotSide(stepSlot);
    state.timeSinceLastStep = 0;
    state.wobbleReason = null;

    const surgeMult = state.surgeActive ? 2 : 1;
    if (state.bridgeProgress === 2) {
      state.score += 100 * surgeMult;
    } else {
      state.score += 300 * surgeMult;
      state.bridgeCleared += 1;
      if (!isRecovery) {
        state.cleanStreak += 1;
        if (state.cleanStreak > state.maxCleanStreak) state.maxCleanStreak = state.cleanStreak;
        if (!state.surgeActive) {
          state.flow4Streak += 1;
          if (state.flow4Streak >= 15) {
            state.surgeActive = true;
            state.surgeTimer = 8.0;
            state.triggeredSurge = true;
            state.flow4Streak = 0;
            events.push({ type: 'SURGE_START' });
          }
        }
      }
    }
    events.push({
      type: 'BRIDGE_STEP',
      stoneId: cur.id,
      stepIndex: state.bridgeProgress as 2 | 3,
      x: state.playerX,
      y: state.playerY,
      z: state.playerZ,
    });
  };

  // Pre-leap Echo (×2) handler: first tap primes the upcoming Echo stone, second tap launches onto it
  const attemptStepTo = (target: StoneNode, isRecovery: boolean, events: SimEvent[]): void => {
    if (target.type === 'echo' && state.mode !== 'twister' && state.echoRemaining === 0) {
      state.echoRemaining = 1;
      state.timeSinceLastStep = 0;
      state.score += 75 * state.flowMultiplier;
      if (isRecovery) {
        state.playerState = 'Grounded';
        state.wobbleReason = null;
      }
      events.push({ type: 'ECHO_BOUNCE', stoneId: target.id });
      return;
    }
    state.echoRemaining = 0;
    launchJump(target, isRecovery, events);
  };

  const stepFlowOrStride = (input: InputFrame, events: SimEvent[]): void => {
    const pressed = input.justPressed;

    if (state.playerState === 'BankIdle') {
      if (pressed.length === 0) return;
      const nexts = getNextStones();
      if (pressed.length === 1 && nexts.length > 0 && pressed[0] === nexts[0].slot) {
        attemptStepTo(nexts[0], false, events);
      }
      return;
    }

    if (state.playerState === 'Airborne') {
      if (pressed.length === 1) {
        state.bufferedSlot = pressed[0];
        state.bufferedFrames = TUNING.INPUT_BUFFER_FRAMES;
      } else if (state.bufferedFrames > 0) {
        state.bufferedFrames -= 1;
        if (state.bufferedFrames === 0) state.bufferedSlot = null;
      }

      const target = getStone(state.targetStoneId);
      if (!target) return;
      state.arcProgress += TUNING.DT / state.arcDuration;
      const t = Math.min(1, state.arcProgress);
      const ease = 1 - (1 - t) * (1 - t);
      const targetZ = target.type === 'bridge' ? target.z - 0.82 : target.z;
      state.playerX = state.arcStartX + (target.x - state.arcStartX) * ease;
      state.playerZ = state.arcStartZ + (targetZ - state.arcStartZ) * ease;
      const baseY = state.arcStartY + (target.y - state.arcStartY) * t;
      state.playerY = baseY + Math.sin(t * Math.PI) * state.arcApex;

      if (t >= 1) {
        const landedGrounded = landOnStone(target, events);
        if (landedGrounded && state.bufferedSlot !== null) {
          if (target.type === 'bridge' && target.sequenceSlots && state.bridgeProgress < 3) {
            if (state.bufferedSlot === target.sequenceSlots[state.bridgeProgress]) {
              advanceBridgeStep(target, false, events);
            }
          } else {
            const nexts = getNextStones();
            const chordNext = nexts.find(
              (s) =>
                s.type === 'chord' &&
                s.chordSlot &&
                (s.slot === state.bufferedSlot || s.chordSlot === state.bufferedSlot)
            );
            if (chordNext) {
              state.chordHalfSlot = state.bufferedSlot;
              state.chordTimer = 0.16;
              events.push({ type: 'CHORD_PRIME', stoneId: chordNext.id, slot: state.bufferedSlot });
            } else {
              const match = nexts.find((s) => s.type !== 'chord' && s.slot === state.bufferedSlot);
              if (match) {
                attemptStepTo(match, false, events);
              }
            }
          }
          state.bufferedSlot = null;
          state.bufferedFrames = 0;
        }
      }
      return;
    }

    if (state.playerState === 'Grounded') {
      state.timeSinceLastStep += TUNING.DT;

      const cur = getStone(state.currentStoneId);
      if (cur?.type === 'sinker') {
        state.sinkElapsed += TUNING.DT;
        if (state.sinkElapsed >= cur.sinkDuration) {
          triggerSplash('sink_timeout', events);
          return;
        }
      } else if (isEndlessMode() && state.altitudeTier >= 3 && cur) {
        // Twilight Summit (75+): even stable stones slowly sink after 2.2s to prevent camping
        state.sinkElapsed += TUNING.DT;
        if (state.sinkElapsed >= 2.2) {
          triggerSplash('sink_timeout', events);
          return;
        }
      }

      // Tick down simultaneous-tap grace window for Chord stones
      if (state.chordTimer > 0) {
        state.chordTimer = Math.max(0, state.chordTimer - TUNING.DT);
        if (state.chordTimer === 0 && pressed.length === 0) {
          state.chordHalfSlot = null;
          triggerWobble('wrong_key', events);
          return;
        }
      }

      if (pressed.length === 0) return;

      // Active 3-button Bridge sequence: finish Beats 2 & 3 across the slab before leaping to the next stone
      if (cur?.type === 'bridge' && cur.sequenceSlots && state.bridgeProgress < 3) {
        if (pressed.length >= 2) {
          triggerWobble('mash', events, pressed[1]);
          return;
        }
        const needed = cur.sequenceSlots[state.bridgeProgress];
        if (pressed[0] === needed) {
          advanceBridgeStep(cur, false, events);
        } else {
          triggerWobble('wrong_key', events, pressed[0]);
        }
        return;
      }

      const nexts = getNextStones();
      const chordTarget = nexts.find((s) => s.type === 'chord' && s.chordSlot);
      if (chordTarget && chordTarget.chordSlot) {
        const a = chordTarget.slot;
        const b = chordTarget.chordSlot;
        const hasA = pressed.includes(a) || state.chordHalfSlot === a;
        const hasB = pressed.includes(b) || state.chordHalfSlot === b;
        const allValid = pressed.every((p) => p === a || p === b);

        if (allValid && hasA && hasB) {
          state.chordHalfSlot = null;
          state.chordTimer = 0;
          launchJump(chordTarget, false, events);
          return;
        }
        if (allValid && pressed.length === 1 && state.chordHalfSlot === null) {
          state.chordHalfSlot = pressed[0];
          state.chordTimer = 0.16;
          events.push({ type: 'CHORD_PRIME', stoneId: chordTarget.id, slot: pressed[0] });
          return;
        }
        triggerWobble(pressed.length >= 2 ? 'mash' : 'wrong_key', events, pressed[0]);
        return;
      }

      if (pressed.length >= 2) {
        triggerWobble('mash', events, pressed[1]);
        return;
      }

      const match = nexts.find((s) => s.slot === pressed[0]);
      if (match) {
        attemptStepTo(match, false, events);
      } else {
        triggerWobble('wrong_key', events, pressed[0]);
      }
      return;
    }

    if (state.playerState === 'Wobbling') {
      const cur = getStone(state.currentStoneId);
      if (cur?.type === 'sinker') {
        state.sinkElapsed += TUNING.DT * 2;
        if (state.sinkElapsed >= cur.sinkDuration) {
          triggerSplash('sink_timeout', events);
          return;
        }
      }

      if (state.chordTimer > 0) {
        state.chordTimer = Math.max(0, state.chordTimer - TUNING.DT);
        if (state.chordTimer === 0) state.chordHalfSlot = null;
      }

      state.wobbleTimer -= TUNING.DT;

      // Wobbling mid-Bridge: pressing the current sequence slot cleanly saves and advances the bridge!
      if (cur?.type === 'bridge' && cur.sequenceSlots && state.bridgeProgress < 3) {
        if (pressed.length >= 2) {
          triggerSplash('mash', events);
          return;
        }
        if (pressed.length === 1) {
          const needed = cur.sequenceSlots[state.bridgeProgress];
          if (pressed[0] === needed) {
            state.savedCount += 1;
            state.score += TUNING.SCORE_COMPOSED;
            events.push({ type: 'COMPOSED_SAVE', stoneId: cur.id });
            advanceBridgeStep(cur, true, events);
            return;
          }
          triggerSplash('mash', events);
          return;
        }
        if (state.wobbleTimer <= 0) {
          triggerSplash('wobble_timeout', events);
        }
        return;
      }

      const nexts = getNextStones();
      const chordTarget = nexts.find((s) => s.type === 'chord' && s.chordSlot);

      if (chordTarget && chordTarget.chordSlot && pressed.length > 0) {
        const a = chordTarget.slot;
        const b = chordTarget.chordSlot;
        const hasA = pressed.includes(a) || state.chordHalfSlot === a;
        const hasB = pressed.includes(b) || state.chordHalfSlot === b;
        const allValid = pressed.every((p) => p === a || p === b);
        if (allValid && hasA && hasB) {
          state.chordHalfSlot = null;
          state.chordTimer = 0;
          state.savedCount += 1;
          state.score += TUNING.SCORE_COMPOSED;
          events.push({ type: 'COMPOSED_SAVE', stoneId: cur?.id ?? 0 });
          launchJump(chordTarget, true, events);
          return;
        }
        if (allValid && pressed.length === 1 && state.chordHalfSlot === null) {
          state.chordHalfSlot = pressed[0];
          state.chordTimer = 0.16;
          events.push({ type: 'CHORD_PRIME', stoneId: chordTarget.id, slot: pressed[0] });
          return;
        }
        triggerSplash('mash', events);
        return;
      }

      if (pressed.length >= 2) {
        triggerSplash('mash', events);
        return;
      }
      if (pressed.length === 1) {
        const match = nexts.find((s) => s.slot === pressed[0]);
        if (match) {
          state.savedCount += 1;
          state.score += TUNING.SCORE_COMPOSED;
          events.push({ type: 'COMPOSED_SAVE', stoneId: cur?.id ?? 0 });
          attemptStepTo(match, true, events);
          return;
        }
        triggerSplash('mash', events);
        return;
      }

      if (state.wobbleTimer <= 0) {
        triggerSplash('wobble_timeout', events);
      }
    }
  };

  const stepTwister = (input: InputFrame, events: SimEvent[]): void => {
    const heldSet = new Set<LogicalSlot>(input.held);
    const pressed = input.justPressed;

    if (state.twisterResumeHoldRequired) {
      const cur = getStone(state.currentStoneId);
      if (!cur || heldSet.has(cur.slot)) {
        state.twisterResumeHoldRequired = false;
      } else {
        return;
      }
    }

    if (state.playerState === 'BankIdle') {
      const nexts = getNextStones();
      if (pressed.length === 1 && nexts.length > 0 && pressed[0] === nexts[0].slot) {
        launchJump(nexts[0], false, events);
      }
      return;
    }

    if (state.playerState === 'Airborne') {
      const target = getStone(state.targetStoneId);
      if (target) {
        // Normal arc from BankIdle to Stone 0
        state.arcProgress += TUNING.DT / state.arcDuration;
        const t = Math.min(1, state.arcProgress);
        const ease = 1 - (1 - t) * (1 - t);
        state.playerX = state.arcStartX + (target.x - state.arcStartX) * ease;
        state.playerZ = state.arcStartZ + (target.z - state.arcStartZ) * ease;
        state.playerY = state.arcStartY + (target.y - state.arcStartY) * t + Math.sin(t * Math.PI) * state.arcApex;
        if (t >= 1) {
          landOnStone(target, events);
        }
        return;
      }

      // Leap Gap airborne catch window (interpolate runner along arc toward leap target)
      state.leapTimer -= TUNING.DT;
      const nexts = getNextStones();
      const cur = getStone(state.currentStoneId);
      const leapTargets = nexts.filter((n) => (cur ? isLeapGap(cur, n) : false));
      const leadTarget = leapTargets[0];
      if (cur && leadTarget) {
        const frac = Math.min(1, 1 - state.leapTimer / TUNING.TWISTER_LEAP_WINDOW);
        state.arcProgress = frac;
        state.playerX = cur.x + (leadTarget.x - cur.x) * frac * 0.85;
        state.playerZ = cur.z + (leadTarget.z - cur.z) * frac * 0.85;
        state.playerY =
          cur.y + (leadTarget.y - cur.y) * frac + Math.sin(frac * Math.PI) * TUNING.STEP_APEX_SHORTCUT;
      }
      const caught = leapTargets.find((n) => heldSet.has(n.slot));
      if (caught) {
        landOnStone(caught, events);
        return;
      }
      if (state.leapTimer <= 0) {
        triggerSplash('leap_miss', events);
      }
      return;
    }

    if (state.playerState === 'Grounded') {
      const cur = getStone(state.currentStoneId);
      if (!cur) return;

      if (cur.type === 'sinker') {
        state.sinkElapsed += TUNING.DT;
        if (state.sinkElapsed >= cur.sinkDuration) {
          triggerSplash('sink_timeout', events);
          return;
        }
      }

      // Check if player released current stone
      if (!heldSet.has(cur.slot)) {
        const nexts = getNextStones();
        const hasLeap = nexts.some((n) => isLeapGap(cur, n));
        if (hasLeap) {
          state.playerState = 'Airborne';
          state.targetStoneId = null;
          state.leapTimer = TUNING.TWISTER_LEAP_WINDOW;
          return;
        }
        triggerSplash('released_foot', events);
        return;
      }

      if (heldSet.size >= 3) {
        triggerWobble('tangle', events);
        return;
      }

      if (pressed.length > 0) {
        const nexts = getNextStones();
        const validNext = nexts.find(
          (n) => pressed.includes(n.slot) && !isLeapGap(cur, n)
        );
        if (validNext) {
          state.backStoneId = cur.id;
          state.targetStoneId = validNext.id;
          state.playerState = 'Stretching';
          state.playerX = (cur.x + validNext.x) * 0.5;
          state.playerY = (cur.y + validNext.y) * 0.5;
          state.playerZ = (cur.z + validNext.z) * 0.5;
          events.push({ type: 'STRETCH_START', backId: cur.id, frontId: validNext.id });
          return;
        }
        const wrong = pressed.find((s) => s !== cur.slot);
        if (wrong) {
          triggerWobble('wrong_key', events, wrong);
        }
      }
      return;
    }

    if (state.playerState === 'Stretching') {
      const back = getStone(state.backStoneId);
      const front = getStone(state.targetStoneId);
      if (!back || !front) return;

      if (heldSet.size >= 3) {
        triggerWobble('tangle', events);
        return;
      }

      if (back.type === 'sinker' || front.type === 'sinker') {
        state.sinkElapsed += TUNING.DT;
        const limit = Math.min(
          back.type === 'sinker' ? back.sinkDuration : 99,
          front.type === 'sinker' ? front.sinkDuration : 99
        );
        if (state.sinkElapsed >= limit) {
          triggerSplash('sink_timeout', events);
          return;
        }
      }

      const holdsBack = heldSet.has(back.slot);
      const holdsFront = heldSet.has(front.slot);

      if (!holdsBack && holdsFront) {
        state.backStoneId = null;
        events.push({ type: 'STRETCH_SETTLE', stoneId: front.id, settledBack: false });
        landOnStone(front, events);
        return;
      }

      if (holdsBack && !holdsFront) {
        // Gracefully pulled front foot back onto back stone
        state.currentStoneId = back.id;
        state.backStoneId = null;
        state.targetStoneId = null;
        state.playerX = back.x;
        state.playerY = back.y;
        state.playerZ = back.z;
        state.playerState = 'Grounded';
        events.push({ type: 'STRETCH_SETTLE', stoneId: back.id, settledBack: true });
        return;
      }

      if (!holdsBack && !holdsFront) {
        triggerSplash('released_foot', events);
      }
      return;
    }

    if (state.playerState === 'Wobbling') {
      const cur = getStone(state.currentStoneId);
      if (!cur) return;

      if (cur.type === 'sinker') {
        state.sinkElapsed += TUNING.DT * 2;
        if (state.sinkElapsed >= cur.sinkDuration) {
          triggerSplash('sink_timeout', events);
          return;
        }
      }

      if (!heldSet.has(cur.slot)) {
        triggerSplash('released_foot', events);
        return;
      }

      state.wobbleTimer -= TUNING.DT;
      if (state.wobbleReason === 'tangle') {
        if (heldSet.size <= 2 && heldSet.has(cur.slot)) {
          state.savedCount += 1;
          state.score += TUNING.SCORE_COMPOSED;
          state.wobbleReason = null;
          events.push({ type: 'COMPOSED_SAVE', stoneId: cur.id });
          if (state.backStoneId !== null && state.targetStoneId !== null) {
            state.playerState = 'Stretching';
          } else {
            state.playerState = 'Grounded';
          }
          return;
        }
        if (pressed.length > 0) {
          triggerSplash('mash', events);
          return;
        }
      } else {
        if (pressed.length >= 2) {
          triggerSplash('mash', events);
          return;
        }
        if (pressed.length === 1) {
          const nexts = getNextStones();
          const match = nexts.find((n) => n.slot === pressed[0]);
          if (match) {
            state.savedCount += 1;
            state.score += TUNING.SCORE_COMPOSED;
            state.wobbleReason = null;
            events.push({ type: 'COMPOSED_SAVE', stoneId: cur.id });
            if (isLeapGap(cur, match)) {
              launchJump(match, true, events);
            } else {
              state.backStoneId = cur.id;
              state.targetStoneId = match.id;
              state.playerState = 'Stretching';
              state.playerX = (cur.x + match.x) * 0.5;
              state.playerY = (cur.y + match.y) * 0.5;
              state.playerZ = (cur.z + match.z) * 0.5;
              events.push({ type: 'STRETCH_START', backId: cur.id, frontId: match.id });
            }
            return;
          }
          triggerSplash('mash', events);
          return;
        }
      }

      if (state.wobbleTimer <= 0) {
        triggerSplash('wobble_timeout', events);
      }
    }
  };

  const reset = (newSeed?: number): void => {
    resolvedLanternIds.clear();
    const seedToUse = newSeed ?? state.seed;
    state = makeInitialState({
      crossingId: state.crossingId,
      stage: state.stage,
      mode: state.mode,
      seed: seedToUse,
      chaosKeys: state.chaosKeys,
      extendedWobble,
    });
    rebuildMap();
  };

  const step = (input: InputFrame): SimEvent[] => {
    const events: SimEvent[] = [];

    if (state.paused) return events;

    if (state.playerState === 'Falling') {
      state.splashTimer += TUNING.DT;
      state.fallVelY -= TUNING.GRAVITY * TUNING.DT;
      if (!isSkyEnvironment() && state.playerY < -0.35) {
        // Water buoyancy/drag after plunging below the river surface
        state.fallVelY *= 0.88;
      }
      state.playerY += state.fallVelY * TUNING.DT;
      if (state.splashTimer >= TUNING.SPLASH_RESET_DELAY) {
        reset();
        events.push({ type: 'RESET' });
      }
      return events;
    }

    if (state.playerState === 'Cleared') {
      const prevTimer = state.clearTimer;
      state.clearTimer += TUNING.DT;
      const leapDur = 0.55;
      const targetX = 0;
      const targetY = state.graph.finishY + 1.32;
      const targetZ = state.graph.finishZ + 3.2;
      const t = Math.min(1, state.clearTimer / leapDur);
      const ease = 1 - (1 - t) * (1 - t);
      state.arcProgress = t;
      state.playerX = state.arcStartX + (targetX - state.arcStartX) * ease;
      state.playerZ = state.arcStartZ + (targetZ - state.arcStartZ) * ease;
      state.playerY =
        state.arcStartY + (targetY - state.arcStartY) * t + Math.sin(t * Math.PI) * 1.55;

      if (prevTimer < leapDur && state.clearTimer >= leapDur) {
        state.playerX = targetX;
        state.playerY = targetY;
        state.playerZ = targetZ;
        events.push({
          type: 'VICTORY_LAND',
          x: targetX,
          y: targetY,
          z: targetZ,
          dryshod: state.dryshod,
        });
      }
      return events;
    }

    if (state.playerState !== 'BankIdle' && !state.twisterResumeHoldRequired) {
      state.elapsedTime += TUNING.DT;

      // 1. Spirit Surge countdown (8s of 2× score — no misstep shield)
      if (state.surgeActive) {
        state.surgeTimer = Math.max(0, state.surgeTimer - TUNING.DT);
        if (state.surgeTimer === 0) {
          state.surgeActive = false;
          events.push({ type: 'SURGE_END' });
        }
      }

      // 2. Fading Golden Lantern countdown once player is within 5 stones ahead
      if (state.activeLanternStoneId === null && isEndlessMode()) {
        const upcoming = state.graph.stones.find(
          (s) =>
            s.hasLantern &&
            !resolvedLanternIds.has(s.id) &&
            s.index >= state.stonesCrossed &&
            s.index <= state.stonesCrossed + 4
        );
        if (upcoming) {
          state.activeLanternStoneId = upcoming.id;
          state.lanternTimer = state.lanternDuration;
        }
      } else if (state.activeLanternStoneId !== null) {
        state.lanternTimer = Math.max(0, state.lanternTimer - TUNING.DT);
        if (state.lanternTimer === 0) {
          resolvedLanternIds.add(state.activeLanternStoneId);
          state.activeLanternStoneId = null;
        }
      }

      // 3. Chasing Current (activates after Torii Gate 1 / Stone 25 in Endless & Daily)
      if (isEndlessMode() && state.stonesCrossed >= 25) {
        if (!state.currentActive) {
          state.currentActive = true;
          state.currentZ = state.playerZ - 7.8;
        }
        const currentSpeed =
          state.altitudeTier >= 3 ? 3.15 : state.altitudeTier >= 2 ? 2.65 : 2.15;
        state.currentZ += currentSpeed * TUNING.DT;
        state.currentZ = Math.max(state.currentZ, state.playerZ - 8.5);
        if (
          (state.playerState === 'Grounded' || state.playerState === 'Wobbling') &&
          state.currentZ >= state.playerZ - 0.15
        ) {
          triggerSplash('current_swept', events);
          return events;
        }
      }
    }

    if (state.mode === 'twister') {
      stepTwister(input, events);
    } else {
      stepFlowOrStride(input, events);
    }

    return events;
  };

  const setPaused = (paused: boolean): void => {
    if (state.paused && !paused && state.mode === 'twister' && state.currentStoneId !== null) {
      if (state.playerState === 'Grounded' || state.playerState === 'Stretching' || state.playerState === 'Wobbling') {
        state.twisterResumeHoldRequired = true;
      }
    }
    state.paused = paused;
  };

  const setExtendedWobble = (enabled: boolean): void => {
    extendedWobble = enabled;
  };

  return {
    step,
    getState: () => state,
    reset,
    setPaused,
    setExtendedWobble,
  };
}
