import { describe, it, expect } from 'vitest';
import { createSaveStore, SAVE_KEY } from '../../src/persistence/saveStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('SaveStore', () => {
  it('Review Focus #5: gracefully falls back to defaults on corrupted JSON or bad schema version', () => {
    const storage = createMemoryStorage();
    storage.setItem(SAVE_KEY, '{corrupt json!!!');
    const store = createSaveStore(storage);
    const data = store.load();
    expect(data.version).toBe(1);
    expect(data.chaosKeysUnlocked).toBe(false);

    storage.setItem(SAVE_KEY, JSON.stringify({ version: 999, chaosKeysUnlocked: true }));
    expect(store.load().chaosKeysUnlocked).toBe(false);
  });

  it('unlocks Chaos Keys after clearing 2 distinct crossings and persists cleanly', () => {
    const storage = createMemoryStorage();
    const store = createSaveStore(storage);

    store.recordCrossingClear('ford', 'flow', { timeSec: 22.5, score: 2500, dryshod: true, maxFlow: 3 });
    expect(store.load().chaosKeysUnlocked).toBe(false);

    store.recordCrossingClear('spillway', 'stride', { timeSec: 31.2, score: 3800, dryshod: false, maxFlow: 2 });
    const loaded = store.load();
    expect(loaded.chaosKeysUnlocked).toBe(true);
    expect(loaded.records['ford:flow'].dryshod).toBe(true);
  });

  it('unlocks Twister at 25 stones / 3,000 score and Chaos Keys at 30 stones in Endless mode', () => {
    const storage = createMemoryStorage();
    const store = createSaveStore(storage);
    store.recordEndlessScore('flow', 25, 3100);
    expect(store.load().twisterUnlocked).toBe(true);
    expect(store.load().chaosKeysUnlocked).toBe(false);

    store.recordEndlessScore('flow', 30, 5000);
    expect(store.load().chaosKeysUnlocked).toBe(true);
    expect(store.load().endlessBest.flow.stones).toBe(30);
  });
});
