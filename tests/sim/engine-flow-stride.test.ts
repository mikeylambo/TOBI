import { describe, it, expect } from 'vitest';
import { createGameEngine } from '../../src/sim/engine';
import { ALL_STANDARD_SLOTS, LEFT_CHAOS_SLOTS, RIGHT_CHAOS_SLOTS } from '../../src/sim/crossings';
import type { InputFrame, LogicalSlot, StoneNode } from '../../src/sim/types';

function emptyInput(overrides: Partial<InputFrame> = {}): InputFrame {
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

function wrongSlotFor(allowed: LogicalSlot[]): LogicalSlot {
  return ALL_STANDARD_SLOTS.find((s) => !allowed.includes(s))!;
}

function getNextStones(engine: ReturnType<typeof createGameEngine>): StoneNode[] {
  const s = engine.getState();
  if (s.currentStoneId === null) return [s.graph.stones[0]];
  const cur = s.graph.stones.find((n) => n.id === s.currentStoneId)!;
  return cur.nextIds.map((id) => s.graph.stones.find((n) => n.id === id)!);
}

describe('GameEngine — Flow & Stride modes', () => {
  it('completes Calm Ford in Flow mode with DRYSHOD bonus when zero wobbles occur', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    expect(engine.getState().playerState).toBe('BankIdle');

    let safety = 0;
    while (engine.getState().playerState !== 'Cleared' && safety < 2000) {
      safety++;
      const state = engine.getState();
      if (state.playerState === 'BankIdle' || state.playerState === 'Grounded') {
        if (state.echoRemaining > 0 && state.currentStoneId !== null) {
          const cur = state.graph.stones.find((n) => n.id === state.currentStoneId)!;
          engine.step(emptyInput({ justPressed: [cur.slot], held: [cur.slot] }));
          continue;
        }
        const nexts = getNextStones(engine);
        if (nexts.length > 0) {
          engine.step(emptyInput({ justPressed: [nexts[0].slot], held: [nexts[0].slot] }));
          continue;
        }
      }
      engine.step(emptyInput());
    }

    const final = engine.getState();
    expect(final.playerState).toBe('Cleared');
    expect(final.dryshod).toBe(true);
    expect(final.wobbleCount).toBe(0);
    expect(final.score).toBeGreaterThan(2000);

    // Stepping 40 frames after Cleared leaps the runner onto the far-bank Torii platform
    for (let i = 0; i < 40; i++) engine.step(emptyInput());
    expect(engine.getState().playerZ).toBeGreaterThanOrEqual(final.graph.finishZ);
    expect(engine.getState().playerY).toBeGreaterThan(final.graph.finishY + 0.8);
  });

  it('triggers Wobbling on wrong press and recovers cleanly with COMPOSED_SAVE on correct press', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    const first = getNextStones(engine)[0];
    engine.step(emptyInput({ justPressed: [first.slot] }));
    // Land on first stone
    for (let i = 0; i < 20; i++) engine.step(emptyInput());
    expect(engine.getState().playerState).toBe('Grounded');

    const nexts = getNextStones(engine);
    const bad = wrongSlotFor(nexts.map((n) => n.slot));
    const wobbleEvents = engine.step(emptyInput({ justPressed: [bad] }));
    expect(engine.getState().playerState).toBe('Wobbling');
    expect(wobbleEvents.some((e) => e.type === 'WOBBLE_START')).toBe(true);

    // Recover within 450ms (wait 10 frames = ~167ms)
    for (let i = 0; i < 10; i++) engine.step(emptyInput());
    const saveEvents = engine.step(emptyInput({ justPressed: [nexts[0].slot] }));
    expect(saveEvents.some((e) => e.type === 'COMPOSED_SAVE')).toBe(true);
    expect(engine.getState().playerState).toBe('Airborne');
    expect(engine.getState().flowMultiplier).toBe(1);
  });

  it('splashes immediately on second wrong press during Wobbling (anti-mash law)', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    const first = getNextStones(engine)[0];
    engine.step(emptyInput({ justPressed: [first.slot] }));
    for (let i = 0; i < 20; i++) engine.step(emptyInput());

    const nexts = getNextStones(engine);
    const bad = wrongSlotFor(nexts.map((n) => n.slot));
    engine.step(emptyInput({ justPressed: [bad] }));
    expect(engine.getState().playerState).toBe('Wobbling');

    const mashEvents = engine.step(emptyInput({ justPressed: [bad] }));
    expect(engine.getState().playerState).toBe('Falling');
    expect(mashEvents.some((e) => e.type === 'SPLASH' && e.reason === 'mash')).toBe(true);
  });

  it('Review Focus #1: simultaneous correct + wrong key on same frame triggers Wobble, never a clean step', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    const first = getNextStones(engine)[0];
    engine.step(emptyInput({ justPressed: [first.slot] }));
    for (let i = 0; i < 20; i++) engine.step(emptyInput());

    const nexts = getNextStones(engine);
    const bad = wrongSlotFor(nexts.map((n) => n.slot));
    engine.step(emptyInput({ justPressed: [nexts[0].slot, bad] }));
    expect(engine.getState().playerState).toBe('Wobbling');
  });

  it('splashes if player stays on a sinker stone past its sinkDuration', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    // Advance until standing on a sinker stone
    let onSinker = false;
    for (let step = 0; step < 600; step++) {
      const s = engine.getState();
      if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const stone = s.graph.stones.find((n) => n.id === s.currentStoneId)!;
        if (stone.type === 'sinker') {
          onSinker = true;
          break;
        }
      }
      if (s.playerState === 'BankIdle' || s.playerState === 'Grounded') {
        if (s.echoRemaining > 0 && s.currentStoneId !== null) {
          const cur = s.graph.stones.find((n) => n.id === s.currentStoneId)!;
          engine.step(emptyInput({ justPressed: [cur.slot] }));
        } else {
          const nexts = getNextStones(engine);
          engine.step(emptyInput({ justPressed: [nexts[0].slot] }));
        }
      } else {
        engine.step(emptyInput());
      }
    }
    expect(onSinker).toBe(true);

    // Wait 120 frames (2 seconds > 1.35s)
    let splashed = false;
    for (let i = 0; i < 120; i++) {
      const ev = engine.step(emptyInput());
      if (ev.some((e) => e.type === 'SPLASH' && e.reason === 'sink_timeout')) {
        splashed = true;
        break;
      }
    }
    expect(splashed).toBe(true);
  });

  it('buffers input pressed within 6 frames before landing', () => {
    const engine = createGameEngine({ crossingId: 'ford', mode: 'flow', seed: 1042, chaosKeys: false });
    const stone0 = getNextStones(engine)[0];
    const stone1 = engine.getState().graph.stones.find((n) => n.id === stone0.nextIds[0])!;
    engine.step(emptyInput({ justPressed: [stone0.slot] }));

    // Step until 3 frames before landing (~12 frames of 15-frame arc)
    for (let i = 0; i < 11; i++) engine.step(emptyInput());
    expect(engine.getState().playerState).toBe('Airborne');
    engine.step(emptyInput({ justPressed: [stone1.slot] }));

    // Advance 6 more frames; buffered jump to stone1 should launch automatically
    for (let i = 0; i < 6; i++) engine.step(emptyInput());
    expect(engine.getState().targetStoneId).toBe(stone1.id);
  });

  it('Stride + Full Keyboard Mode (chaosKeys) maps left/right stones to left/right keyboard hands cleanly', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'stride', seed: 5555, chaosKeys: true });
    const leftSet = new Set<LogicalSlot>(LEFT_CHAOS_SLOTS);
    const rightSet = new Set<LogicalSlot>(RIGHT_CHAOS_SLOTS);

    for (const s of engine.getState().graph.stones.slice(0, 20)) {
      if (s.type === 'chord') continue;
      if (s.side === 'left') {
        expect(leftSet.has(s.slot)).toBe(true);
      } else {
        expect(rightSet.has(s.slot)).toBe(true);
      }
    }

    // Step 6 stones cleanly in Stride + Full Keyboard Mode
    let guard = 0;
    while (engine.getState().stonesCrossed < 6 && guard < 600) {
      guard++;
      const st = engine.getState();
      if (st.playerState === 'BankIdle' || st.playerState === 'Grounded') {
        const next = getNextStones(engine)[0];
        engine.step(emptyInput({ justPressed: [next.slot] }));
      } else {
        engine.step(emptyInput());
      }
    }
    expect(engine.getState().stonesCrossed).toBe(6);
  });
});
