import type { CrossingId, GameMode } from '../sim/types';
import type { ScarfPaletteId } from '../sim/goals';
import type { GamepadLeftLayout } from '../input/inputManager';

export const SAVE_KEY = 'tobi_save_v1';
export const SAVE_VERSION = 1;

export interface CrossingRecord {
  bestTimeSec: number;
  bestScore: number;
  dryshod: boolean;
  maxFlow: number;
}

export interface EndlessRecord {
  stones: number;
  score: number;
}

export interface SaveSettings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  extendedWobble: boolean;
  gamepadLeftLayout: GamepadLeftLayout;
}

export interface SaveData {
  version: number;
  playerName: string;
  selectedScarf: ScarfPaletteId;
  completedGoalIds: string[];
  chaosKeysUnlocked: boolean;
  twisterUnlocked: boolean;
  records: Record<string, CrossingRecord>;
  endlessBest: Record<GameMode, EndlessRecord>;
  dailyBest: Record<string, EndlessRecord>;
  onboarding: {
    steppedFirst: boolean;
    completedIntro: boolean;
    recoveredWobble: boolean;
    seenStride: boolean;
    seenTwister: boolean;
    seenSinker: boolean;
    seenEcho: boolean;
    seenMist: boolean;
    seenChord: boolean;
    seenBridge: boolean;
  };
  settings: SaveSettings;
}

export function getBestOverallStones(data: SaveData): number {
  let best = Math.max(
    data.endlessBest.flow?.stones ?? 0,
    data.endlessBest.stride?.stones ?? 0,
    data.endlessBest.twister?.stones ?? 0
  );
  for (const rec of Object.values(data.dailyBest)) {
    if (rec && rec.stones > best) best = rec.stones;
  }
  return best;
}

export interface SaveStore {
  load(): SaveData;
  save(data: SaveData): void;
  recordCrossingClear(
    crossingId: Exclude<CrossingId, 'endless' | 'daily'>,
    mode: GameMode,
    result: { timeSec: number; score: number; dryshod: boolean; maxFlow: number }
  ): SaveData;
  recordEndlessScore(mode: GameMode, stones: number, score: number): SaveData;
  recordDailyScore(dateKey: string, mode: GameMode, stones: number, score: number): SaveData;
  updateSettings(partial: Partial<SaveSettings>): SaveData;
  setPlayerName(name: string): SaveData;
  setSelectedScarf(scarf: ScarfPaletteId): SaveData;
  completeGoals(goalIds: string[]): SaveData;
  markOnboarding(flag: keyof SaveData['onboarding']): SaveData;
  reset(): SaveData;
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    playerName: '',
    selectedScarf: 'vermilion',
    completedGoalIds: [],
    chaosKeysUnlocked: false,
    twisterUnlocked: false,
    records: {},
    endlessBest: {
      flow: { stones: 0, score: 0 },
      stride: { stones: 0, score: 0 },
      twister: { stones: 0, score: 0 },
    },
    dailyBest: {},
    onboarding: {
      steppedFirst: false,
      completedIntro: false,
      recoveredWobble: false,
      seenStride: false,
      seenTwister: false,
      seenSinker: false,
      seenEcho: false,
      seenMist: false,
      seenChord: false,
      seenBridge: false,
    },
    settings: {
      masterVolume: 0.85,
      sfxVolume: 0.9,
      musicVolume: 0.6,
      hapticsEnabled: true,
      reducedMotion: false,
      extendedWobble: false,
      gamepadLeftLayout: 'dpad',
    },
  };
}

export function createSaveStore(storage?: Storage): SaveStore {
  const backend: Storage | null =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);

  const load = (): SaveData => {
    const fallback = createDefaultSave();
    if (!backend) return fallback;
    try {
      const raw = backend.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (!parsed || parsed.version !== SAVE_VERSION) {
        return fallback;
      }
      return {
        ...fallback,
        ...parsed,
        endlessBest: {
          ...fallback.endlessBest,
          ...(parsed.endlessBest ?? {}),
        },
        onboarding: {
          ...fallback.onboarding,
          ...(parsed.onboarding ?? {}),
        },
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
        },
        records: parsed.records ?? {},
        dailyBest: parsed.dailyBest ?? {},
        completedGoalIds: Array.isArray(parsed.completedGoalIds) ? parsed.completedGoalIds : [],
        selectedScarf: parsed.selectedScarf ?? 'vermilion',
      };
    } catch {
      return fallback;
    }
  };

  const save = (data: SaveData): void => {
    if (!backend) return;
    try {
      backend.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors gracefully
    }
  };

  const countDistinctCrossingsCleared = (records: Record<string, CrossingRecord>): number => {
    const ids = new Set<string>();
    for (const key of Object.keys(records)) {
      const crossingId = key.split(':')[0];
      if (crossingId) ids.add(crossingId);
    }
    return ids.size;
  };

  const recordCrossingClear: SaveStore['recordCrossingClear'] = (crossingId, mode, result) => {
    const data = load();
    const key = `${crossingId}:${mode}`;
    const prev = data.records[key];
    data.records[key] = {
      bestTimeSec: prev ? Math.min(prev.bestTimeSec, result.timeSec) : result.timeSec,
      bestScore: prev ? Math.max(prev.bestScore, result.score) : result.score,
      dryshod: Boolean(prev?.dryshod || result.dryshod),
      maxFlow: prev ? Math.max(prev.maxFlow, result.maxFlow) : result.maxFlow,
    };
    if (countDistinctCrossingsCleared(data.records) >= 2) {
      data.chaosKeysUnlocked = true;
    }
    save(data);
    return data;
  };

  const recordEndlessScore: SaveStore['recordEndlessScore'] = (mode, stones, score) => {
    const data = load();
    const prev = data.endlessBest[mode];
    data.endlessBest[mode] = {
      stones: Math.max(prev.stones, stones),
      score: Math.max(prev.score, score),
    };
    if (stones >= 30) {
      data.chaosKeysUnlocked = true;
    }
    if (stones >= 100) {
      data.twisterUnlocked = true;
    }
    save(data);
    return data;
  };

  const recordDailyScore: SaveStore['recordDailyScore'] = (dateKey, mode, stones, score) => {
    const data = load();
    const key = `${dateKey}:${mode}`;
    const prev = data.dailyBest[key] ?? { stones: 0, score: 0 };
    data.dailyBest[key] = {
      stones: Math.max(prev.stones, stones),
      score: Math.max(prev.score, score),
    };
    if (stones >= 30) {
      data.chaosKeysUnlocked = true;
    }
    if (stones >= 100) {
      data.twisterUnlocked = true;
    }
    save(data);
    return data;
  };

  const updateSettings: SaveStore['updateSettings'] = (partial) => {
    const data = load();
    data.settings = { ...data.settings, ...partial };
    save(data);
    return data;
  };

  const setPlayerName: SaveStore['setPlayerName'] = (name) => {
    const data = load();
    data.playerName = name.trim().slice(0, 14).toUpperCase();
    save(data);
    return data;
  };

  const setSelectedScarf: SaveStore['setSelectedScarf'] = (scarf) => {
    const data = load();
    data.selectedScarf = scarf;
    save(data);
    return data;
  };

  const completeGoals: SaveStore['completeGoals'] = (goalIds) => {
    if (goalIds.length === 0) return load();
    const data = load();
    const set = new Set(data.completedGoalIds);
    let changed = false;
    for (const id of goalIds) {
      if (!set.has(id)) {
        set.add(id);
        changed = true;
      }
    }
    if (changed) {
      data.completedGoalIds = Array.from(set);
      save(data);
    }
    return data;
  };

  const markOnboarding: SaveStore['markOnboarding'] = (flag) => {
    const data = load();
    if (!data.onboarding[flag]) {
      data.onboarding[flag] = true;
      save(data);
    }
    return data;
  };

  const reset = (): SaveData => {
    const fresh = createDefaultSave();
    save(fresh);
    return fresh;
  };

  return {
    load,
    save,
    recordCrossingClear,
    recordEndlessScore,
    recordDailyScore,
    updateSettings,
    setPlayerName,
    setSelectedScarf,
    completeGoals,
    markOnboarding,
    reset,
  };
}
