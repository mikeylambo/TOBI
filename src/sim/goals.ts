import type { GameState } from './types.js';

export type ScarfPaletteId = 'vermilion' | 'jade' | 'sakura' | 'gold' | 'violet';

export interface ScarfPalette {
  id: ScarfPaletteId;
  name: string;
  scarfHex: number;
  cssColor: string;
  trailHex: number;
  unlockHint: string;
  isUnlocked(bestStones: number, goalsCompleted: number): boolean;
}

export const SCARF_PALETTES: readonly ScarfPalette[] = [
  {
    id: 'vermilion',
    name: 'Vermilion',
    scarfHex: 0xd94832,
    cssColor: '#d94832',
    trailHex: 0x7ce8f5,
    unlockHint: 'Default',
    isUnlocked: () => true,
  },
  {
    id: 'jade',
    name: 'Jade Mist',
    scarfHex: 0x189ab4,
    cssColor: '#189ab4',
    trailHex: 0x67e8f9,
    unlockHint: '30 stones or 2 goals',
    isUnlocked: (stones, goals) => stones >= 30 || goals >= 2,
  },
  {
    id: 'sakura',
    name: 'Sakura',
    scarfHex: 0xf472b6,
    cssColor: '#f472b6',
    trailHex: 0xfbcfe8,
    unlockHint: '50 stones or 5 goals',
    isUnlocked: (stones, goals) => stones >= 50 || goals >= 5,
  },
  {
    id: 'gold',
    name: 'Gold Leaf',
    scarfHex: 0xeab308,
    cssColor: '#eab308',
    trailHex: 0xfde047,
    unlockHint: '75 stones or 8 goals',
    isUnlocked: (stones, goals) => stones >= 75 || goals >= 8,
  },
  {
    id: 'violet',
    name: 'Twilight',
    scarfHex: 0x8b5cf6,
    cssColor: '#8b5cf6',
    trailHex: 0xc4b5fd,
    unlockHint: '100 stones or 12 goals',
    isUnlocked: (stones, goals) => stones >= 100 || goals >= 12,
  },
];

export function getScarfPalette(id: ScarfPaletteId): ScarfPalette {
  return SCARF_PALETTES.find((p) => p.id === id) ?? SCARF_PALETTES[0];
}

export interface RunGoalDef {
  id: string;
  label: string;
  /** Compact form for the Results banner, e.g. '12 clean stones'. */
  short: string;
  check(state: Readonly<GameState>): boolean;
}

export const RUN_GOALS: readonly RunGoalDef[] = [
  {
    id: 'clean_12',
    label: 'Cross 12 stones without wobbling',
    short: '12 clean stones',
    check: (s) => s.maxCleanStreak >= 12,
  },
  {
    id: 'gate_1',
    label: 'Pass Torii Gate 1 (25 stones)',
    short: 'Torii Gate 1',
    check: (s) => s.stonesCrossed >= 25,
  },
  {
    id: 'lantern_1',
    label: 'Catch a Fading Golden Lantern',
    short: 'Golden Lantern',
    check: (s) => s.lanternsCollected >= 1,
  },
  {
    id: 'echo_3',
    label: 'Clear 3 Echo (×2) stones in one run',
    short: '3 Echo stones',
    check: (s) => s.echoCleared >= 3,
  },
  {
    id: 'save_2',
    label: 'Land 2 Composed Saves in one run',
    short: '2 Composed Saves',
    check: (s) => s.savedCount >= 2,
  },
  {
    id: 'flow_4',
    label: 'Chain 18 clean stones without wobbling',
    short: '18 clean stones',
    check: (s) => s.maxCleanStreak >= 18,
  },
  {
    id: 'chord_2',
    label: 'Land 2 Chord stones in one run',
    short: '2 Chord stones',
    check: (s) => s.chordCleared >= 2,
  },
  {
    id: 'stride_20',
    label: 'Cross 20 stones in Stride mode',
    short: '20 Stride stones',
    check: (s) => s.mode === 'stride' && s.stonesCrossed >= 20,
  },
  {
    id: 'gate_2',
    label: 'Reach Cloud Gorge (50 stones)',
    short: 'Cloud Gorge',
    check: (s) => s.stonesCrossed >= 50,
  },
  {
    id: 'lantern_2',
    label: 'Catch 2 Golden Lanterns in one run',
    short: '2 Golden Lanterns',
    check: (s) => s.lanternsCollected >= 2,
  },
  {
    id: 'surge_1',
    label: 'Ignite Spirit Surge (15 clean stones)',
    short: 'Spirit Surge',
    check: (s) => s.triggeredSurge,
  },
  {
    id: 'clean_25',
    label: 'Cross 25 stones without wobbling',
    short: '25 clean stones',
    check: (s) => s.maxCleanStreak >= 25,
  },
];

export function getActiveGoals(completedIds: string[]): RunGoalDef[] {
  const done = new Set(completedIds);
  const remaining = RUN_GOALS.filter((g) => !done.has(g.id));
  if (remaining.length >= 3) return remaining.slice(0, 3);
  return remaining.length > 0 ? remaining : RUN_GOALS.slice(-3);
}
