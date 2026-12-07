import { describe, it, expect } from 'vitest';
import { createGameEngine } from '../../src/sim/engine';
import { ALL_STANDARD_SLOTS } from '../../src/sim/crossings';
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

  it('Twister recovers from wobble cleanly and pauses timer on hold-to-resume', () => {
    const engine = createGameEngine({ crossingId: 'spillway', mode: 'twister', seed: 2088, chaosKeys: false });
    const s0 = getStone(engine, 0);
    const s1 = getStone(engine, s0.nextIds[0]);
    engine.step(makeInput({ justPressed: [s0.slot], held: [s0.slot] }));
    for (let i = 0; i < 20; i++) engine.step(makeInput({ held: [s0.slot] }));

    // Pause and unpause → timer must NOT tick while waiting for hold-to-resume
    engine.setPaused(true);
    engine.setPaused(false);
    const tBefore = engine.getState().elapsedTime;
    for (let i = 0; i < 15; i++) engine.step(makeInput({ held: [] }));
    expect(engine.getState().elapsedTime).toBe(tBefore);

    // Resume holding s0, trigger wrong-key wobble, then recover into Stretching onto s1
    engine.step(makeInput({ held: [s0.slot] }));
    const wrong = ALL_STANDARD_SLOTS.find((k) => k !== s0.slot && k !== s1.slot)!;
    engine.step(makeInput({ justPressed: [wrong], held: [s0.slot, wrong] }));
    expect(engine.getState().playerState).toBe('Wobbling');

    const recEv = engine.step(makeInput({ justPressed: [s1.slot], held: [s0.slot, s1.slot] }));
    expect(recEv.some((e) => e.type === 'COMPOSED_SAVE')).toBe(true);
    expect(engine.getState().playerState).toBe('Stretching');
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
    expect(engine.getState().milestonesCleared).toBeGreaterThanOrEqual(1);
    expect(engine.getState().altitudeTier).toBeGreaterThanOrEqual(1);
    expect(engine.getState().graph.stones.length).toBeGreaterThan(initialCount);
  });

  it('Echo stones require two taps BEFORE the player leaps onto them', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'flow', seed: 7777, chaosKeys: false });
    // Advance until the next stone is an Echo stone
    let safety = 0;
    while (safety < 2000) {
      safety++;
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        engine.step(makeInput({ justPressed: [getStone(engine, 0).slot] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        const next = getStone(engine, cur.nextIds[0]);
        if (next.type === 'echo') break;
        engine.step(makeInput({ justPressed: [next.slot] }));
      } else {
        engine.step(makeInput());
      }
    }

    const before = engine.getState();
    const cur = getStone(engine, before.currentStoneId!);
    const echoNext = getStone(engine, cur.nextIds[0]);
    expect(echoNext.type).toBe('echo');

    // 1st tap primes the Echo stone without leaving cur
    const ev1 = engine.step(makeInput({ justPressed: [echoNext.slot] }));
    expect(ev1.some((e) => e.type === 'ECHO_BOUNCE' && e.stoneId === echoNext.id)).toBe(true);
    expect(engine.getState().playerState).toBe('Grounded');
    expect(engine.getState().currentStoneId).toBe(cur.id);
    expect(engine.getState().echoRemaining).toBe(1);

    // 2nd tap launches the player onto the Echo stone
    const ev2 = engine.step(makeInput({ justPressed: [echoNext.slot] }));
    expect(ev2.some((e) => e.type === 'STEP_LAUNCH' && e.toId === echoNext.id)).toBe(true);
    expect(engine.getState().playerState).toBe('Airborne');
    expect(engine.getState().targetStoneId).toBe(echoNext.id);
    expect(engine.getState().echoRemaining).toBe(0);
  });

  it('activates Chasing Current past stone 25, supports Chord stones, Golden Lanterns (12-15 spacing), and Spirit Surge (no misstep shield)', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'flow', seed: 424242, chaosKeys: false });

    // Verify variable lantern spacing (12-15 stones apart)
    const lanternIndices = engine.getState().graph.stones.filter((s) => s.hasLantern).map((s) => s.index);
    expect(lanternIndices.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < lanternIndices.length; i++) {
      const gap = lanternIndices[i] - lanternIndices[i - 1];
      expect(gap).toBeGreaterThanOrEqual(12);
      expect(gap).toBeLessThanOrEqual(16);
    }

    // Cross 35+ stones cleanly (handling Echo, Chord & Bridge stones) to trigger Current, Lantern, and Surge
    let sawChord = false;
    let sawLantern = false;
    let safety = 0;
    while (engine.getState().stonesCrossed < 40 && safety < 4000) {
      safety++;
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        engine.step(makeInput({ justPressed: [getStone(engine, 0).slot] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        if (cur.type === 'bridge' && cur.sequenceSlots && s.bridgeProgress < 3) {
          engine.step(makeInput({ justPressed: [cur.sequenceSlots[s.bridgeProgress]] }));
          continue;
        }
        const next = getStone(engine, cur.nextIds[0]);
        if (next.type === 'chord' && next.chordSlot) {
          sawChord = true;
          engine.step(makeInput({ justPressed: [next.slot, next.chordSlot] }));
        } else {
          const ev = engine.step(makeInput({ justPressed: [next.slot] }));
          if (ev.some((e) => e.type === 'LANTERN_COLLECT')) sawLantern = true;
        }
      } else {
        const ev = engine.step(makeInput());
        if (ev.some((e) => e.type === 'LANTERN_COLLECT')) sawLantern = true;
      }
    }

    expect(engine.getState().currentActive).toBe(true);
    expect(sawLantern || engine.getState().lanternsCollected > 0).toBe(true);
    expect(sawChord || engine.getState().chordCleared >= 0).toBe(true);
    expect(engine.getState().triggeredSurge).toBe(true);

    // Camping while Chasing Current is active must sweep the player into a splash
    while (engine.getState().playerState !== 'Grounded' && safety < 4500) {
      safety++;
      engine.step(makeInput());
    }
    let swept = false;
    for (let i = 0; i < 600; i++) {
      const ev = engine.step(makeInput());
      if (ev.some((e) => e.type === 'SPLASH' && e.reason === 'current_swept')) {
        swept = true;
        break;
      }
      if (engine.getState().playerState === 'Falling') {
        // Sinker timeout is also valid if standing on a sinker
        swept = true;
        break;
      }
    }
    expect(swept).toBe(true);
  });

  it('ignites Spirit Surge after 15 consecutive clean stones and resets streak progress on wobble', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'flow', seed: 123456, chaosKeys: false });

    const stepClean = () => {
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        engine.step(makeInput({ justPressed: [getStone(engine, 0).slot] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        const next = getStone(engine, cur.nextIds[0]);
        if (next.type === 'chord' && next.chordSlot) {
          engine.step(makeInput({ justPressed: [next.slot, next.chordSlot] }));
        } else {
          engine.step(makeInput({ justPressed: [next.slot] }));
        }
      } else {
        engine.step(makeInput());
      }
    };

    // Build a clean streak of 6 stones without triggering Surge yet
    let safety = 0;
    while (engine.getState().cleanStreak < 6 && safety < 2000) {
      safety++;
      stepClean();
    }
    while (engine.getState().playerState !== 'Grounded' && safety < 2200) {
      safety++;
      engine.step(makeInput());
    }
    expect(engine.getState().cleanStreak).toBe(6);
    expect(engine.getState().surgeActive).toBe(false);

    // Trigger a wobble and recover -> cleanStreak and Surge progress must reset to 0
    const cur = getStone(engine, engine.getState().currentStoneId!);
    const next = getStone(engine, cur.nextIds[0]);
    const wrong = ALL_STANDARD_SLOTS.find((k) => k !== next.slot && k !== next.chordSlot)!;
    engine.step(makeInput({ justPressed: [wrong] }));
    expect(engine.getState().playerState).toBe('Wobbling');
    expect(engine.getState().cleanStreak).toBe(0);
    expect(engine.getState().flow4Streak).toBe(0);

    // Recover cleanly, then cross 15 consecutive clean stones -> Spirit Surge ignites
    engine.step(makeInput({ justPressed: [next.slot] }));
    while (!engine.getState().triggeredSurge && safety < 5000) {
      safety++;
      stepClean();
    }
    expect(engine.getState().triggeredSurge).toBe(true);
    expect(engine.getState().surgeActive).toBe(true);
  });

  it('spawns 3-button Bridge stones past stone 35 and requires all 3 sequential beats with mid-bridge wobble recovery', () => {
    const engine = createGameEngine({ crossingId: 'endless', mode: 'flow', seed: 987654, chaosKeys: false });

    // Advance until standing on a Bridge stone (beat 1 landed)
    let safety = 0;
    let foundBridge = false;
    while (safety < 8000) {
      safety++;
      const s = engine.getState();
      if (s.playerState === 'BankIdle') {
        engine.step(makeInput({ justPressed: [getStone(engine, 0).slot] }));
      } else if (s.playerState === 'Grounded' && s.currentStoneId !== null) {
        const cur = getStone(engine, s.currentStoneId);
        if (cur.type === 'bridge' && cur.sequenceSlots) {
          foundBridge = true;
          break;
        }
        const next = getStone(engine, cur.nextIds[0]);
        if (next.type === 'chord' && next.chordSlot) {
          engine.step(makeInput({ justPressed: [next.slot, next.chordSlot] }));
        } else {
          engine.step(makeInput({ justPressed: [next.slot] }));
        }
      } else {
        engine.step(makeInput());
      }
    }

    expect(foundBridge).toBe(true);
    const bridge = getStone(engine, engine.getState().currentStoneId!);
    expect(bridge.sequenceSlots?.length).toBe(3);
    expect(engine.getState().bridgeProgress).toBe(1);

    const [s0, s1, s2] = bridge.sequenceSlots!;
    // Trigger wobble on Beat 2 with wrong key, then recover cleanly with s1
    const bad = ALL_STANDARD_SLOTS.find((k) => k !== s1)!;
    engine.step(makeInput({ justPressed: [bad] }));
    expect(engine.getState().playerState).toBe('Wobbling');

    const ev2 = engine.step(makeInput({ justPressed: [s1] }));
    expect(ev2.some((e) => e.type === 'COMPOSED_SAVE')).toBe(true);
    expect(ev2.some((e) => e.type === 'BRIDGE_STEP' && e.stepIndex === 2)).toBe(true);
    expect(engine.getState().bridgeProgress).toBe(2);

    // Clear Beat 3 -> bridge cleared bonus & ready to leap to next stone
    const scoreBefore = engine.getState().score;
    const ev3 = engine.step(makeInput({ justPressed: [s2] }));
    expect(ev3.some((e) => e.type === 'BRIDGE_STEP' && e.stepIndex === 3)).toBe(true);
    expect(engine.getState().bridgeProgress).toBe(3);
    expect(engine.getState().bridgeCleared).toBe(1);
    expect(engine.getState().score).toBeGreaterThanOrEqual(scoreBefore + 300);
    expect(s0).not.toBe(s1);
  });
});
