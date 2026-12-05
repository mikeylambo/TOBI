import { describe, it, expect } from 'vitest';
import { extendEndlessGraph, generateCrossingGraph, getSlotSide, isLeapGap } from '../../src/sim/crossings';

describe('generateCrossingGraph invariants', () => {
  it('produces identical stone coordinates across all 3 modes for the same seed', () => {
    const f = generateCrossingGraph('spillway', 101, 'flow', false);
    const s = generateCrossingGraph('spillway', 101, 'stride', false);
    const t = generateCrossingGraph('spillway', 101, 'twister', false);
    expect(f.stones.map((n) => [n.x, n.y, n.z, n.type])).toEqual(s.stones.map((n) => [n.x, n.y, n.z, n.type]));
    expect(f.stones.map((n) => [n.x, n.y, n.z, n.type])).toEqual(t.stones.map((n) => [n.x, n.y, n.z, n.type]));
  });

  it('keeps first 2 stones stable on every crossing', () => {
    for (const id of ['ford', 'spillway', 'cloud', 'endless'] as const) {
      const g = generateCrossingGraph(id, 7, 'flow', false);
      expect(g.stones[0].type).toBe('stable');
      expect(g.stones[1].type).toBe('stable');
    }
  });

  it('enforces strict L/R hand alternation on all non-leap-gap edges in twister mode (8-key and Chaos Keys)', () => {
    for (const chaos of [false, true]) {
      const g = generateCrossingGraph('cloud', 999, 'twister', chaos);
      const byId = new Map(g.stones.map((n) => [n.id, n]));
      for (const stone of g.stones) {
        for (const nextId of stone.nextIds) {
          const next = byId.get(nextId)!;
          if (!isLeapGap(stone, next)) {
            expect(getSlotSide(stone.slot)).not.toBe(getSlotSide(next.slot));
          }
        }
      }
    }
  });

  it('never assigns identical slots to Split-Pair branches from the same parent stone', () => {
    for (const mode of ['flow', 'stride', 'twister'] as const) {
      const g = generateCrossingGraph('spillway', 555, mode, false);
      const byId = new Map(g.stones.map((n) => [n.id, n]));
      for (const stone of g.stones) {
        if (stone.nextIds.length > 1) {
          const slots = stone.nextIds.map((id) => byId.get(id)!.slot);
          expect(new Set(slots).size).toBe(slots.length);
        }
      }
    }
  });

  it('Critical #1: extendEndlessGraph preserves existing stone IDs, coordinates, and glyph slots without collisions', () => {
    const base = generateCrossingGraph('endless', 7777, 'flow', false);
    const extended = extendEndlessGraph(base, 24);
    const extById = new Map(extended.stones.map((s) => [s.id, s]));
    expect(extById.size).toBe(extended.stones.length);
    for (const oldStone of base.stones) {
      const match = extById.get(oldStone.id);
      expect(match).toBeDefined();
      expect(match!.x).toBe(oldStone.x);
      expect(match!.z).toBe(oldStone.z);
      expect(match!.slot).toBe(oldStone.slot);
      expect(match!.isShortcut).toBe(oldStone.isShortcut);
    }
  });
});
