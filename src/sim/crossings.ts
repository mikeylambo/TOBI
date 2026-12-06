import { createRng } from './rng';
import { TUNING } from './tuning';
import type {
  ChaosSlot,
  CrossingGraph,
  CrossingId,
  GameMode,
  HandSide,
  LogicalSlot,
  StandardSlot,
  StoneNode,
  StoneType,
} from './types';

export interface CrossingConfig {
  id: CrossingId;
  name: string;
  subtitle: string;
  stages: number;
  stageStoneCounts: readonly [number, number, number];
  stoneCount: number;
  defaultSeed: number;
  sinkDuration: number;
  sinkerWeight: number;
  mossyWeight: number;
  isSky: boolean;
}

export const CROSSING_CONFIGS: Record<CrossingId, CrossingConfig> = {
  ford: {
    id: 'ford',
    name: 'Calm Ford',
    subtitle: 'Sunlit river garden · 3 escalating stages',
    stages: 3,
    stageStoneCounts: [28, 38, 50],
    stoneCount: 28,
    defaultSeed: 1042,
    sinkDuration: TUNING.SINK_TIME_FORD,
    sinkerWeight: 0.22,
    mossyWeight: 0,
    isSky: false,
  },
  spillway: {
    id: 'spillway',
    name: 'Mossy Spillway',
    subtitle: 'Swift concrete current · Sinkers & Mossy stones',
    stages: 3,
    stageStoneCounts: [32, 44, 56],
    stoneCount: 32,
    defaultSeed: 2088,
    sinkDuration: TUNING.SINK_TIME_SPILLWAY,
    sinkerWeight: 0.30,
    mossyWeight: 0.22,
    isSky: false,
  },
  cloud: {
    id: 'cloud',
    name: 'Cloud Crossing',
    subtitle: 'Floating sky-stones · High-altitude gorge',
    stages: 3,
    stageStoneCounts: [36, 48, 62],
    stoneCount: 36,
    defaultSeed: 3199,
    sinkDuration: TUNING.SINK_TIME_CLOUD,
    sinkerWeight: 0.36,
    mossyWeight: 0.26,
    isSky: true,
  },
  endless: {
    id: 'endless',
    name: 'Endless Ascent',
    subtitle: 'Rise from river water into endless sky-stones',
    stages: 1,
    stageStoneCounts: [36, 36, 36],
    stoneCount: 36,
    defaultSeed: 7777,
    sinkDuration: TUNING.SINK_TIME_FORD,
    sinkerWeight: 0.25,
    mossyWeight: 0.15,
    isSky: false,
  },
};

export const LEFT_STANDARD_SLOTS: readonly StandardSlot[] = ['L0', 'L1', 'L2', 'L3'];
export const RIGHT_STANDARD_SLOTS: readonly StandardSlot[] = ['R0', 'R1', 'R2', 'R3'];
export const ALL_STANDARD_SLOTS: readonly StandardSlot[] = [
  ...LEFT_STANDARD_SLOTS,
  ...RIGHT_STANDARD_SLOTS,
];

export const LEFT_CHAOS_SLOTS: readonly ChaosSlot[] = [
  'KEY_Q', 'KEY_W', 'KEY_E', 'KEY_R', 'KEY_T',
  'KEY_A', 'KEY_S', 'KEY_D', 'KEY_F', 'KEY_G',
  'KEY_Z', 'KEY_X', 'KEY_C', 'KEY_V', 'KEY_B',
];

export const RIGHT_CHAOS_SLOTS: readonly ChaosSlot[] = [
  'KEY_Y', 'KEY_U', 'KEY_I', 'KEY_O', 'KEY_P',
  'KEY_H', 'KEY_J', 'KEY_K', 'KEY_L',
  'KEY_N', 'KEY_M',
];

export const ALL_CHAOS_SLOTS: readonly ChaosSlot[] = [
  ...LEFT_CHAOS_SLOTS,
  ...RIGHT_CHAOS_SLOTS,
];

const LEFT_SLOT_SET = new Set<LogicalSlot>([...LEFT_STANDARD_SLOTS, ...LEFT_CHAOS_SLOTS]);

export function isLeftSlot(slot: LogicalSlot): boolean {
  return LEFT_SLOT_SET.has(slot);
}

export function getSlotSide(slot: LogicalSlot): HandSide {
  return isLeftSlot(slot) ? 'left' : 'right';
}

export function stoneDistance(a: Pick<StoneNode, 'x' | 'y' | 'z'>, b: Pick<StoneNode, 'x' | 'y' | 'z'>): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function isLeapGap(from: StoneNode, to: StoneNode): boolean {
  return stoneDistance(from, to) > TUNING.TWISTER_MAX_STRETCH;
}

function getEndlessPacing(index: number): { sinkDuration: number; sinkerWeight: number; mossyWeight: number; splitChance: number } {
  if (index < 8) {
    return { sinkDuration: 1.35, sinkerWeight: 0.20, mossyWeight: 0.0, splitChance: 0.0 };
  }
  if (index < 18) {
    return { sinkDuration: 1.20, sinkerWeight: 0.35, mossyWeight: 0.0, splitChance: 0.10 };
  }
  if (index < 35) {
    return { sinkDuration: 1.10, sinkerWeight: 0.35, mossyWeight: 0.25, splitChance: 0.18 };
  }
  if (index < 60) {
    return { sinkDuration: 0.95, sinkerWeight: 0.45, mossyWeight: 0.30, splitChance: 0.22 };
  }
  return { sinkDuration: TUNING.SINK_TIME_ENDLESS_FLOOR, sinkerWeight: 0.50, mossyWeight: 0.35, splitChance: 0.25 };
}

function stoneAltitudeY(crossingId: CrossingId, index: number): number {
  if (crossingId === 'cloud') {
    return 10 + Math.sin(index * 0.45) * 0.35;
  }
  if (crossingId === 'endless') {
    if (index < 20) return 0;
    if (index < 40) return ((index - 20) / 20) * 1.5;
    if (index < 60) return 1.5 + ((index - 40) / 20) * 8.5;
    return 10 + Math.sin(index * 0.4) * 0.35;
  }
  return 0;
}

export function generateCrossingGraph(
  crossingId: CrossingId,
  seed: number,
  mode: GameMode,
  chaosKeys: boolean,
  countOverride?: number,
  stage = 1
): CrossingGraph {
  const cfg = CROSSING_CONFIGS[crossingId];
  const clampedStage = Math.max(1, Math.min(3, stage));
  const stageSeed = (seed + (clampedStage - 1) * 7919) >>> 0;
  const mainCount =
    countOverride ??
    (crossingId === 'endless' ? cfg.stoneCount : cfg.stageStoneCounts[clampedStage - 1]);
  const geoRng = createRng(stageSeed);

  // Stage-scaled difficulty for the 3-stage mini-campaign per crossing
  const stageSinkScale = 1 - (clampedStage - 1) * 0.12;
  const stageHazardBoost = (clampedStage - 1) * 0.1;

  const mainStones: StoneNode[] = [];
  let cursorX = 0;
  let cursorZ = 2.0;

  for (let i = 0; i < mainCount; i++) {
    const pacing =
      crossingId === 'endless'
        ? getEndlessPacing(i)
        : {
            sinkDuration: Math.max(0.78, Number((cfg.sinkDuration * stageSinkScale).toFixed(2))),
            sinkerWeight: Math.min(0.55, cfg.sinkerWeight + stageHazardBoost),
            mossyWeight: cfg.mossyWeight > 0 ? Math.min(0.35, cfg.mossyWeight + stageHazardBoost * 0.5) : 0,
            splitChance: 0,
          };

    if (i > 0) {
      // Guaranteed clean non-overlapping spacing (1.95m - 2.28m forward along +Z)
      const dz = 1.95 + geoRng.next() * 0.33;
      const targetSide = i % 2 === 0 ? 1 : -1;
      const lateralJitter = (0.45 + geoRng.next() * 0.65) * targetSide;
      const nextX = Math.max(-1.45, Math.min(1.45, lateralJitter));
      const dx = nextX - cursorX;
      const maxDx = Math.sqrt(Math.max(0.25, 2.38 * 2.38 - dz * dz));
      cursorX = cursorX + Math.max(-maxDx, Math.min(maxDx, dx));
      cursorZ += dz;
    } else {
      cursorX = 0.35;
    }

    let type: StoneType = 'stable';
    if (i >= 2) {
      const r = geoRng.next();
      if (r < pacing.sinkerWeight) {
        type = 'sinker';
      } else if (r < pacing.sinkerWeight + pacing.mossyWeight) {
        type = 'mossy';
      }
    }

    // Camera is at -Z looking toward +Z, so +X is screen-left and -X is screen-right!
    const side: HandSide = cursorX >= 0 ? 'left' : 'right';
    const y = stoneAltitudeY(crossingId, i);

    mainStones.push({
      id: i,
      index: i,
      x: Number(cursorX.toFixed(3)),
      y: Number(y.toFixed(3)),
      z: Number(cursorZ.toFixed(3)),
      type,
      side,
      slot: 'L0',
      isShortcut: false,
      nextIds: i < mainCount - 1 ? [i + 1] : [],
      sinkDuration: pacing.sinkDuration,
      radius: type === 'stable' ? 0.72 : 0.66,
    });
  }

  assignGlyphs(mainStones, stageSeed, mode, chaosKeys);

  const lastMain = mainStones[mainStones.length - 1];
  return {
    crossingId,
    stage: clampedStage,
    seed,
    mode,
    chaosKeys,
    stones: mainStones,
    finishZ: Number((lastMain.z + 2.4).toFixed(3)),
    finishY: lastMain.y,
  };
}

export function assignGlyphs(
  stones: StoneNode[],
  seed: number,
  mode: GameMode,
  chaosKeys: boolean
): void {
  const leftPool: readonly LogicalSlot[] = chaosKeys ? LEFT_CHAOS_SLOTS : LEFT_STANDARD_SLOTS;
  const rightPool: readonly LogicalSlot[] = chaosKeys ? RIGHT_CHAOS_SLOTS : RIGHT_STANDARD_SLOTS;
  const allPool: readonly LogicalSlot[] = chaosKeys ? ALL_CHAOS_SLOTS : ALL_STANDARD_SLOTS;

  const byId = new Map<number, StoneNode>(stones.map((s) => [s.id, s]));
  const mainStones = stones.filter((s) => !s.isShortcut).sort((a, b) => a.id - b.id);
  const shortcutStones = stones.filter((s) => s.isShortcut);

  const pickDifferent = (
    stoneId: number,
    pool: readonly LogicalSlot[],
    forbidden: Set<LogicalSlot>
  ): LogicalSlot => {
    const stoneRng = createRng((seed ^ Math.imul(stoneId + 17, 0x9e3779b9)) >>> 0);
    const candidates = pool.filter((slot) => !forbidden.has(slot));
    return stoneRng.pick(candidates.length > 0 ? candidates : pool);
  };

  // Assign main-line stones
  for (let i = 0; i < mainStones.length; i++) {
    const stone = mainStones[i];
    const forbidden = new Set<LogicalSlot>();
    if (i >= 2 && mainStones[i - 1].slot === mainStones[i - 2].slot) {
      forbidden.add(mainStones[i - 1].slot);
    }

    if (mode === 'twister') {
      const targetSide: HandSide = i % 2 === 0 ? 'left' : 'right';
      const pool = targetSide === 'left' ? leftPool : rightPool;
      if (i > 0) forbidden.add(mainStones[i - 1].slot);
      stone.slot = pickDifferent(stone.id, pool, forbidden);
    } else if (mode === 'stride') {
      const pool = stone.side === 'left' ? leftPool : rightPool;
      if (i > 0 && mainStones[i - 1].side === stone.side) {
        forbidden.add(mainStones[i - 1].slot);
      }
      stone.slot = pickDifferent(stone.id, pool, forbidden);
    } else {
      stone.slot = pickDifferent(stone.id, allPool, forbidden);
    }
  }

  // Assign shortcut stones with strict distinct-branch and Twister parity guarantees
  for (const shortcut of shortcutStones) {
    const parent = stones.find((s) => s.nextIds.includes(shortcut.id));
    const siblingSlots = new Set<LogicalSlot>();
    if (parent) {
      for (const nextId of parent.nextIds) {
        if (nextId !== shortcut.id) {
          const sib = byId.get(nextId);
          if (sib) siblingSlots.add(sib.slot);
        }
      }
      siblingSlots.add(parent.slot);
    }

    const rejoin = shortcut.nextIds.length > 0 ? byId.get(shortcut.nextIds[0]) : undefined;

    if (mode === 'twister') {
      let desiredSide: HandSide = shortcut.side;
      if (rejoin && !isLeapGap(shortcut, rejoin)) {
        desiredSide = getSlotSide(rejoin.slot) === 'left' ? 'right' : 'left';
      }
      const pool = desiredSide === 'left' ? leftPool : rightPool;
      shortcut.slot = pickDifferent(shortcut.id, pool, siblingSlots);
    } else if (mode === 'stride') {
      const pool = shortcut.side === 'left' ? leftPool : rightPool;
      shortcut.slot = pickDifferent(shortcut.id, pool, siblingSlots);
    } else {
      shortcut.slot = pickDifferent(shortcut.id, allPool, siblingSlots);
    }
  }
}

export function extendEndlessGraph(graph: CrossingGraph, additionalMainStones: number): CrossingGraph {
  const currentMainCount = graph.stones.filter((s) => !s.isShortcut).length;
  const extended = generateCrossingGraph(
    'endless',
    graph.seed,
    graph.mode,
    graph.chaosKeys,
    currentMainCount + additionalMainStones
  );
  return extended;
}
