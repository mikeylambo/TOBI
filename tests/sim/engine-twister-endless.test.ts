import { describe, it, expect } from 'vitest';
import { createGameEngine } from '../../src/sim/engine';
import { ALL_STANDARD_SLOTS, isLeapGap } from '../../src/sim/crossings';
import type { InputFrame, LogicalSlot, StoneNode } from '../../src/sim/types';

function makeInput(overrides: Partial<InputFrame> = {}): InputFrame {
  return {
    justPressed: [],
    held: [],
    justReleased: [],
    pausePressed: false,
    retryPressed: false,
    confirmPressed: false,
    activeDevice: 'keyboard',
    gamepadBrand: 'xbox',
    controllerDisconnected: false,
    ...overrides,
  };
}

function getStone(engine: ReturnType<typeof createGameEngine>, id: number): StoneNode {
  return engine.getState().graph.stones.find((n) => n.id === id)!;
}

describe('GameEngine — Twister & Endless modes', () => {
  it('stretches across two held stones and settles onto front stone on back release', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'twister', seed: 1042, chaosKeys: false });
    const s0 = getStone(engine, 0);
    const s1 = getStone(engine, s0.nextIds[0]);

    // Step onto Stone 0 and hold it
    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));
    expect(engine.getState().playerState).toBe('Grounded');

    // Press & hold Stone 1 while still holding Stone 0 → Stretching
    const stretchEv = engine.step(makeInput({ justPressed: [s1.slot], held: [s0.slot, s1.slot] }));
    expect(engine.getState().playerState).toBe('Stretching');
    expect(stretchEv.some((e) => e.type === 'STRETCH_START')).toBe(true);

    // Release Stone 0 while holding Stone 1 → Grounded on Stone 1
    engine.step(makeInput({ held: [s1.slot], justReleased: [s0.slot] }));
    expect(engine.getState().playerState).toBe('Grounded');
    expect(engine.getState().currentStoneId).toBe(s1.id);
  });

  it('gracefully settles back onto back stone if front foot is released while Stretching', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'twister', seed: 1042, chaosKeys: false });
    const s0 = getStone(engine, 0);
    const s1 = getStone(engine, s0.nextIds[0]);

    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));
    engine.step(makeInput({ justPressed: [s1.slot], held: [s0.slot, s1.slot] }));
    expect(engine.getState().playerState).toBe('Stretching');

    // Release front stone s1 instead of s0
    const ev = engine.step(makeInput({ held: [s0.slot], justReleased: [s1.slot] }));
    expect(engine.getState().playerState).toBe('Grounded');
    expect(engine.getState().currentStoneId).toBe(s0.id);
    expect(ev.some((e) => e.type === 'STRETCH_SETTLE' && e.settledBack)).toBe(true);
  });

  it('splashes if player releases planted foot on a non-Leap-Gap stone', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'twister', seed: 1042, chaosKeys: false });
    const s0 = getStone(engine, 0);
    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));

    const ev = engine.step(makeInput({ held: [], justReleased: [s0.slot] }));
    expect(engine.getState().playerState).toBe('Falling');
    expect(ev.some((e) => e.type === 'SPLASH' && e.reason === 'released_foot')).toBe(true);
  });

  it('triggers tangled wobble on 3+ keys held and recovers when erroneous extra key is released', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'twister', seed: 1042, chaosKeys: false });
    const s0 = getStone(engine, 0);
    const s1 = getStone(engine, s0.nextIds[0]);
    const extra: LogicalSlot = ALL_STANDARD_SLOTS.find((k) => k !== s0.slot && k !== s1.slot)!;

    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));
    engine.step(makeInput({ justPressed: [s1.slot], held: [s0.slot, s1.slot] }));

    // Hold a 3rd key → tangled wobble
    engine.step(makeInput({ justPressed: [extra], held: [s0.slot, s1.slot, extra] }));
    expect(engine.getState().playerState).toBe('Wobbling');

    // Release erroneous 3rd key → recovers cleanly back to Stretching
    const rec = engine.step(makeInput({ held: [s0.slot, s1.slot], justReleased: [extra] }));
    expect(rec.some((e) => e.type === 'COMPOSED_SAVE')).toBe(true);
    expect(engine.getState().playerState).toBe('Stretching');
  });

  it('Review Focus #2: resuming from pause without holding current stone engages hold-to-resume gate instead of splashing', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'twister', seed: 1042, chaosKeys: false });
    const s0 = getStone(engine, 0);
    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));

    engine.setPaused(true);
    engine.setPaused(false);
    expect(engine.getState().twisterResumeHoldRequired).toBe(true);

    // Stepping with no keys held must NOT splash while waiting for hold-to-resume
    for (let i = 0; i < 15; i++) engine.step(makeInput({ held: [] }));
    expect(engine.getState().playerState).toBe('Grounded');
    expect(engine.getState().twisterResumeHoldRequired).toBe(true);

    // Holding s0.slot clears the gate cleanly
    engine.step(makeInput({ held: [s0.slot] }));
    expect(engine.getState().twisterResumeHoldRequired).toBe(false);
  });

  it('supports Leap Gap airborne catch window on Split-Pair shortcuts in Twister', () => {
    const engine = createGameEngine({ crossingId: 'spillway', mode: 'twister', seed: 2088, chaosKeys: false });
    // Find a stone with a Leap Gap child and walk to it
    let reachedSplit = false;
    let curSlot: LogicalSlot | null = null;
    for (let iter = 0; iter < 400; iter++) {
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        const s0 = getStone(engine, 0);
        curSlot = s0.slot;
        engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
      } else if (s.playerState === 'Airborne') {
        engine.step(makeInput({ held: curSlot ? [curSlot] : [] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        const leapChild = cur.nextIds
          .map((id) => getStone(engine, id))
          .find((n) => isLeapGap(cur, n));
        if (leapChild) {
          reachedSplit = true;
          // Release current stone to initiate Leap Gap airborne window
          engine.step(makeInput({ held: [], justReleased: [cur.slot] }));
          expect(engine.getState().playerState).toBe('Airborne');
          // Catch leapChild 5 frames later
          for (let f = 0; f < 5; f++) engine.step(makeInput({ held: [] }));
          engine.step(makeInput({ justPressed: [leapChild.slot], held: [leapChild.slot] }));
          expect(engine.getState().playerState).toBe('Grounded');
          expect(engine.getState().currentStoneId).toBe(leapChild.id);
          break;
        }
        const next = getStone(engine, cur.nextIds[0]);
        engine.step(makeInput({ justPressed: [next.slot], held: [cur.slot, next.slot] }));
        engine.step(makeInput({ held: [next.slot], justReleased: [cur.slot] }));
        curSlot = next.slot;
      }
    }
    expect(reachedSplit).toBe(true);
  });

  it('Endless mode streams new stones ahead and transitions altitudeTier past stone 20', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'flow', seed: 7777, chaosKeys: false });
    const initialCount = engine.getState().graph.stones.length;

    let safety = 0;
    while (engine.getState().stonesCrossed < 26 && safety < 2500) {
      safety++;
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        const s0 = getStone(engine, 0);
        engine.step(makeInput({ justPressed: [s0.slot] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        const next = getStone(engine, cur.nextIds[0]);
        engine.step(makeInput({ justPressed: [next.slot] }));
      } else {
        engine.step(makeInput());
      }
    }

    expect(engine.getState().stonesCrossed).toBeGreaterThanOrEqual(26);
    expect(engine.getState().altitudeTier).toBeGreaterThanOrEqual(1);
    expect(engine.getState().graph.stones.length).toBeGreaterThan(initialCount);
  });

  it('Critical #2 & Important #3: Twister shortcut stone recovers from wobble and does not freeze timer on hold-to-resume', () => {
    const engine = createGameEngine({ crossingId: 'spillway', mode: 'twister', seed: 2088, chaosKeys: false });
    const s0 = getStone(engine, 0);
    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));

    // Pause and unpause → timer must NOT tick while waiting for hold-to-resume
    engine.setPaused(true);
    engine.setPaused(false);
    const tBefore = engine.getState().elapsedTime;
    for (let i = 0; i < 15; i++) engine.step(makeInput({ held: [] }));
    expect(engine.getState().elapsedTime).toBe(tBefore);

    // Resume holding s0 and walk to a shortcut stone
    engine.step(makeInput({ held: [s0.slot] }));
    let testedShortcutRecovery = false;
    let curSlot: LogicalSlot = s0.slot;
    for (let iter = 0; iter < 400; iter++) {
      const s = engine.getState();
      if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        const leapChild = cur.nextIds.map((id) => getStone(engine, id)).find((n) => isLeapGap(cur, n));
        if (leapChild) {
          // Leap onto shortcut
          engine.step(makeInput({ held: [], justReleased: [cur.slot] }));
          const startZ = engine.getState().playerZ;
          for (let f = 0; f < 5; f++) engine.step(makeInput({ held: [] }));
          // Important #3: runner must move during Leap Gap Airborne instead of freezing
          expect(engine.getState().playerZ).toBeGreaterThan(startZ);
          engine.step(makeInput({ justPressed: [leapChild.slot], held: [leapChild.slot] }));
          expect(engine.getState().currentStoneId).toBe(leapChild.id);

          // Critical #2: trigger wrong-key wobble on shortcut stone, then recover with rejoin stone's slot
          const rejoin = getStone(engine, leapChild.nextIds[0]);
          const wrong = ALL_STANDARD_SLOTS.find((k) => k !== leapChild.slot && k !== rejoin.slot)!;
          engine.step(makeInput({ justPressed: [wrong], held: [leapChild.slot, wrong] }));
          expect(engine.getState().playerState).toBe('Wobbling');
          const recEv = engine.step(makeInput({ justPressed: [rejoin.slot], held: [leapChild.slot, rejoin.slot] }));
          expect(recEv.some((e) => e.type === 'COMPOSED_SAVE')).toBe(true);
          expect(engine.getState().playerState).not.toBe('Falling');
          testedShortcutRecovery = true;
          break;
        }
        const next = getStone(engine, cur.nextIds[0]);
        engine.step(makeInput({ justPressed: [next.slot], held: [cur.slot, next.slot] }));
        engine.step(makeInput({ held: [next.slot], justReleased: [cur.slot] }));
        curSlot = next.slot;
      } else {
        engine.step(makeInput({ held: [curSlot] }));
      }
    }
    expect(testedShortcutRecovery).toBe(true);
  });
});
