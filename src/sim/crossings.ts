import { createRng } from './rng.js';
import { TUNING } from './tuning.js';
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
} from './types.js';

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
  echoWeight: number;
  mistWeight: number;
  isSky: boolean;
}

export function getDailyDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeed(dateKey = getDailyDateKey()): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const CROSSING_CONFIGS: Record<CrossingId, CrossingConfig> = {
  endless: {
    id: 'endless',
    name: 'Endless Ascent',
    subtitle: 'River to sky · How far can you go?',
    stages: 1,
    stageStoneCounts: [36, 36, 36],
    stoneCount: 36,
    defaultSeed: 7777,
    sinkDuration: TUNING.SINK_TIME_FORD,
    sinkerWeight: 0.24,
    echoWeight: 0.14,
    mistWeight: 0.12,
    isSky: false,
  },
  daily: {
    id: 'daily',
    name: 'Daily River',
    subtitle: 'One shared crossing each day',
    stages: 1,
    stageStoneCounts: [36, 36, 36],
    stoneCount: 36,
    defaultSeed: getDailySeed(),
    sinkDuration: TUNING.SINK_TIME_FORD,
    sinkerWeight: 0.26,
    echoWeight: 0.16,
    mistWeight: 0.14,
    isSky: false,
  },
  ford: {
    id: 'ford',
    name: 'Calm Ford',
    subtitle: 'Still water · 3 stages',
    stages: 3,
    stageStoneCounts: [25, 35, 45],
    stoneCount: 25,
    defaultSeed: 1042,
    sinkDuration: TUNING.SINK_TIME_FORD,
    sinkerWeight: 0.25,
    echoWeight: 0.1,
    mistWeight: 0,
    isSky: false,
  },
  spillway: {
    id: 'spillway',
    name: 'Golden Rapids',
    subtitle: 'Swift current · 3 stages',
    stages: 3,
    stageStoneCounts: [30, 40, 50],
    stoneCount: 30,
    defaultSeed: 2088,
    sinkDuration: TUNING.SINK_TIME_SPILLWAY,
    sinkerWeight: 0.30,
    echoWeight: 0.20,
    mistWeight: 0.12,
    isSky: false,
  },
  cloud: {
    id: 'cloud',
    name: 'Cloud Crossing',
    subtitle: 'Sky-borne stones · 3 stages',
    stages: 3,
    stageStoneCounts: [32, 42, 54],
    stoneCount: 32,
    defaultSeed: 3199,
    sinkDuration: TUNING.SINK_TIME_CLOUD,
    sinkerWeight: 0.34,
    echoWeight: 0.20,
    mistWeight: 0.20,
    isSky: true,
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

function getEndlessPacing(index: number): {
  sinkDuration: number;
  sinkerWeight: number;
  echoWeight: number;
  mistWeight: number;
  chordWeight: number;
  bridgeWeight: number;
} {
  // Tier 0 (0-24): Sunlit River — Stable + Sinkers + first Echo stones
  if (index < 10) {
    return { sinkDuration: 1.35, sinkerWeight: 0.22, echoWeight: 0.0, mistWeight: 0.0, chordWeight: 0.0, bridgeWeight: 0.0 };
  }
  if (index < 25) {
    return { sinkDuration: 1.22, sinkerWeight: 0.30, echoWeight: 0.16, mistWeight: 0.0, chordWeight: 0.0, bridgeWeight: 0.0 };
  }
  // Tier 1 (25-49): Golden Rapids — Chasing Current + Sinkers + Echo + Mist + Chord (28+) + Bridge (36+)
  if (index < 50) {
    return {
      sinkDuration: 1.08,
      sinkerWeight: 0.28,
      echoWeight: 0.16,
      mistWeight: 0.14,
      chordWeight: index >= 28 ? 0.11 : 0.0,
      bridgeWeight: index >= 36 ? 0.08 : 0.0,
    };
  }
  // Tier 2 (50-74): Cloud Gorge — Floating sky-stones, faster Droppers + Mist + Echo + Chord + Bridge
  if (index < 75) {
    return { sinkDuration: 0.94, sinkerWeight: 0.32, echoWeight: 0.16, mistWeight: 0.16, chordWeight: 0.13, bridgeWeight: 0.10 };
  }
  // Tier 3 (75+): Twilight Summit — Peak pace
  return {
    sinkDuration: TUNING.SINK_TIME_ENDLESS_FLOOR,
    sinkerWeight: 0.34,
    echoWeight: 0.16,
    mistWeight: 0.18,
    chordWeight: 0.14,
    bridgeWeight: 0.11,
  };
}

function isEndlessType(crossingId: CrossingId): boolean {
  return crossingId === 'endless' || crossingId === 'daily';
}

function stoneAltitudeY(crossingId: CrossingId, index: number): number {
  if (crossingId === 'cloud') {
    return 10 + Math.sin(index * 0.45) * 0.35;
  }
  if (isEndlessType(crossingId)) {
    if (index < 25) return 0;
    if (index < 50) return ((index - 25) / 25) * 2.0;
    if (index < 75) return 2.0 + ((index - 50) / 25) * 8.0;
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
    (isEndlessType(crossingId) ? cfg.stoneCount : cfg.stageStoneCounts[clampedStage - 1]);
  const geoRng = createRng(stageSeed);
  const lanternRng = createRng((stageSeed ^ 0x51a7e29) >>> 0);
  let nextLanternAt = 12 + Math.floor(lanternRng.next() * 4); // Variable 12–15 stones

  const stageSinkScale = 1 - (clampedStage - 1) * 0.12;
  const stageHazardBoost = (clampedStage - 1) * 0.08;

  const mainStones: StoneNode[] = [];
  let cursorX = 0;
  let cursorZ = 2.0;

  for (let i = 0; i < mainCount; i++) {
    const pacing = isEndlessType(crossingId)
      ? getEndlessPacing(i)
      : {
          sinkDuration: Math.max(0.78, Number((cfg.sinkDuration * stageSinkScale).toFixed(2))),
          sinkerWeight: Math.min(0.50, cfg.sinkerWeight + stageHazardBoost),
          echoWeight: cfg.echoWeight > 0 ? Math.min(0.26, cfg.echoWeight + stageHazardBoost * 0.5) : 0,
          mistWeight: cfg.mistWeight > 0 ? Math.min(0.26, cfg.mistWeight + stageHazardBoost * 0.5) : 0,
          chordWeight: 0,
          bridgeWeight: 0,
        };

    const prevType = i > 0 ? mainStones[i - 1].type : 'stable';

    let type: StoneType = 'stable';
    // Every 25th stone (Torii Milestone Gate) and first 2 stones are always Stable
    if (i >= 2 && (i + 1) % 25 !== 0) {
      const r = geoRng.next();
      const c1 = pacing.sinkerWeight;
      const c2 = c1 + pacing.echoWeight;
      const c3 = c2 + pacing.mistWeight;
      const c4 = c3 + pacing.chordWeight;
      const c5 = c4 + pacing.bridgeWeight;
      if (r < c1) {
        type = 'sinker';
      } else if (r < c2) {
        type = 'echo';
      } else if (r < c3) {
        type = 'mist';
      } else if (mode !== 'twister' && r < c4) {
        type = 'chord';
      } else if (mode !== 'twister' && prevType !== 'bridge' && prevType !== 'chord' && r < c5) {
        type = 'bridge';
      }
    }

    if (i > 0) {
      const extraBridgeZ = (type === 'bridge' ? 0.85 : 0) + (prevType === 'bridge' ? 0.85 : 0);
      const dz = 1.95 + geoRng.next() * 0.33 + extraBridgeZ;
      const targetSide = i % 2 === 0 ? 1 : -1;
      const lateralJitter = (0.45 + geoRng.next() * 0.65) * targetSide;
      const rawNextX = Math.max(-1.45, Math.min(1.45, lateralJitter));
      const nextX = type === 'bridge' ? rawNextX * 0.45 : rawNextX;
      const dx = nextX - cursorX;
      const maxDx = Math.sqrt(Math.max(0.25, 2.38 * 2.38 - Math.min(2.28, dz) * Math.min(2.28, dz)));
      cursorX = cursorX + Math.max(-maxDx, Math.min(maxDx, dx));
      cursorZ += dz;
    } else {
      cursorX = 0.35;
    }

    let hasLantern = false;
    if (isEndlessType(crossingId) && i >= nextLanternAt) {
      if ((i + 1) % 25 === 0) {
        nextLanternAt = i + 1;
      } else {
        hasLantern = true;
        nextLanternAt = i + 12 + Math.floor(lanternRng.next() * 4); // Variable 12–15 spacing
      }
    }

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
      hasLantern,
      isShortcut: false,
      nextIds: i < mainCount - 1 ? [i + 1] : [],
      sinkDuration: pacing.sinkDuration,
      radius: type === 'bridge' ? 0.86 : type === 'chord' ? 0.78 : type === 'stable' ? 0.72 : 0.66,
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

    if (stone.type === 'bridge' && mode !== 'twister') {
      // 3-beat alternating hand sequence (L -> R -> L or R -> L -> R) so it flows naturally on keyboard, gamepad, touch & Stride
      const startLeft = stone.side === 'left';
      const p0 = startLeft ? leftPool : rightPool;
      const p1 = startLeft ? rightPool : leftPool;
      const s0 = pickDifferent(stone.id, p0, forbidden);
      const s1 = pickDifferent(stone.id + 1009, p1, new Set([s0]));
      const s2 = pickDifferent(stone.id + 2027, p0, new Set([s0, s1]));
      stone.slot = s0;
      stone.sequenceSlots = [s0, s1, s2];
    } else if (stone.type === 'chord' && mode !== 'twister') {
      // Chord stone always pairs 1 Left-hand slot + 1 Right-hand slot
      stone.slot = pickDifferent(stone.id, leftPool, forbidden);
      stone.chordSlot = pickDifferent(stone.id + 1009, rightPool, forbidden);
    } else if (mode === 'twister') {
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
    graph.crossingId,
    graph.seed,
    graph.mode,
    graph.chaosKeys,
    currentMainCount + additionalMainStones
  );
  return extended;
}
