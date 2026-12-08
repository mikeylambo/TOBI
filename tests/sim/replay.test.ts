import { describe, expect, it } from 'vitest';
import { getDailySeed } from '../../src/sim/crossings';
import { createGameEngine } from '../../src/sim/engine';
import { createRunRecorder, replayRun } from '../../src/sim/replay';
import { createRng } from '../../src/sim/rng';
import type { GameMode, InputFrame, LogicalSlot, StoneNode } from '../../src/sim/types';

const SLOTS: LogicalSlot[] = ['L0', 'L1', 'L2', 'L3', 'R0', 'R1', 'R2', 'R3'];
const frame = (justPressed: LogicalSlot[], held: LogicalSlot[]): InputFrame => ({
  justPressed,
  held,
  justReleased: [],
  pausePressed: false,
  retryPressed: false,
  confirmPressed: false,
  activeDevice: 'keyboard',
  gamepadBrand: 'xbox',
  controllerDisconnected: false,
});
const cfg = (mode: GameMode) => ({ crossingId: 'daily' as const, mode, seed: getDailySeed('2026-12-07'), chaosKeys: false });

describe('run replay (Daily leaderboard verification)', () => {
  for (const mode of ['flow', 'stride', 'twister'] as GameMode[]) {
    it(`reproduces random ${mode} input exactly, including pause/resume`, () => {
      for (let trial = 0; trial < 20; trial++) {
        const rng = createRng(1000 + trial);
        const engine = createGameEngine(cfg(mode));
        const rec = createRunRecorder();
        let held: LogicalSlot[] = [];
        for (let t = 0; t < 900; t++) {
          const pressed: LogicalSlot[] = [];
          if (rng.next() < 0.08) {
            const s = SLOTS[Math.floor(rng.next() * SLOTS.length)];
            pressed.push(s);
            if (!held.includes(s)) held = [...held, s];
          }
          if (rng.next() < 0.05 && held.length > 0) held = held.slice(1);
          if (rng.next() < 0.004) {
            engine.setPaused(true);
            rec.markResume();
            engine.setPaused(false);
          }
          rec.step(engine, frame(pressed, held));
        }
        const st = engine.getState();
        const r = replayRun(cfg(mode), JSON.parse(JSON.stringify(rec.getLog())));
        expect(r.ok).toBe(true);
        expect([r.stones, r.score, r.milestones]).toEqual([st.stonesCrossed, st.score, st.milestonesCleared]);
      }
    });
  }

  it('reproduces a long, skilled Flow run through Bridge stones', () => {
    const engine = createGameEngine(cfg('flow'));
    const rec = createRunRecorder();
    const tick = (p: LogicalSlot[] = []) => rec.step(engine, frame(p, p));
    for (let i = 0; i < 4000; i++) {
      const s = engine.getState();
      if (s.playerState === 'Falling') break;
      if (s.playerState === 'Airborne') { tick(); continue; }
      const cur: StoneNode | undefined = s.graph.stones.find((n) => n.id === s.currentStoneId);
      if (cur?.type === 'bridge' && cur.sequenceSlots && s.bridgeProgress < 3) {
        tick([cur.sequenceSlots[s.bridgeProgress]]);
        for (let k = 0; k < 5; k++) tick();
        continue;
      }
      const next = cur ? s.graph.stones.find((n) => n.id === cur.nextIds[0]) : s.graph.stones[0];
      if (!next) break;
      if (next.type === 'chord' && next.chordSlot) tick([next.slot, next.chordSlot]);
      else if (next.type === 'echo') { tick([next.slot]); tick(); tick([next.slot]); }
      else tick([next.slot]);
      for (let k = 0; k < 6; k++) tick();
    }
    const st = engine.getState();
    expect(st.bridgeCleared).toBeGreaterThan(0);
    const r = replayRun(cfg('flow'), rec.getLog());
    expect([r.stones, r.score]).toEqual([st.stonesCrossed, st.score]);
  });

  it('rejects malformed or tampered logs', () => {
    expect(replayRun(cfg('flow'), null).ok).toBe(false);
    expect(replayRun(cfg('flow'), { v: 1, ticks: 10, entries: [[0, [99], []]] }).ok).toBe(false);
    expect(replayRun(cfg('flow'), { v: 1, ticks: 99_999_999, entries: [] }).ok).toBe(false);
    // An empty-but-valid log replays to zero stones, no matter what score is claimed
    expect(replayRun(cfg('flow'), { v: 1, ticks: 600, entries: [] }).stones).toBe(0);
  });
});
