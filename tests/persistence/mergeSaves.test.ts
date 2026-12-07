import { describe, expect, it } from 'vitest';
import { createDefaultSave, mergeSaves } from '../../src/persistence/saveStore';

describe('mergeSaves (Playables cloud save)', () => {
  it('keeps the better progress from each side and never drops local progress', () => {
    const local = createDefaultSave();
    local.endlessBest.flow = { stones: 80, score: 50_000 };
    local.records['ford:flow'] = { bestTimeSec: 9, bestScore: 10_000, dryshod: false, maxFlow: 3 };
    local.completedGoalIds = ['a'];
    local.onboarding.seenBridge = true;

    const cloud = createDefaultSave();
    cloud.endlessBest.flow = { stones: 40, score: 90_000 };
    cloud.endlessBest.stride = { stones: 12, score: 4_000 };
    cloud.records['ford:flow'] = { bestTimeSec: 7, bestScore: 8_000, dryshod: true, maxFlow: 4 };
    cloud.records['cloud:flow'] = { bestTimeSec: 16, bestScore: 46_000, dryshod: false, maxFlow: 4 };
    cloud.dailyBest['2026-12-07:flow'] = { stones: 30, score: 20_000 };
    cloud.completedGoalIds = ['b'];
    cloud.twisterUnlocked = true;
    cloud.selectedScarf = 'vermilion';
    cloud.settings.musicVolume = 0.2;

    const m = mergeSaves(local, cloud);
    expect(m.endlessBest.flow).toEqual({ stones: 80, score: 90_000 });
    expect(m.endlessBest.stride).toEqual({ stones: 12, score: 4_000 });
    expect(m.records['ford:flow']).toEqual({ bestTimeSec: 7, bestScore: 10_000, dryshod: true, maxFlow: 4 });
    expect(m.records['cloud:flow'].bestScore).toBe(46_000);
    expect(m.dailyBest['2026-12-07:flow'].stones).toBe(30);
    expect(m.completedGoalIds.sort()).toEqual(['a', 'b']);
    expect(m.twisterUnlocked).toBe(true);
    expect(m.onboarding.seenBridge).toBe(true);
    expect(m.settings.musicVolume).toBe(0.2);
  });

  it('ignores a cloud save from a different save version', () => {
    const local = createDefaultSave();
    local.endlessBest.flow = { stones: 5, score: 500 };
    const m = mergeSaves(local, { version: 999, twisterUnlocked: true });
    expect(m).toBe(local);
  });
});
