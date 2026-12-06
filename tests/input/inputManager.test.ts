import { describe, it, expect } from 'vitest';
import { createInputManager } from '../../src/input/inputManager';

function makeFakeGamepad(buttons: Partial<Record<number, number>>, id = 'Xbox Wireless Controller'): Gamepad {
  const list = Array.from({ length: 16 }, (_, idx) => {
    const val = buttons[idx] ?? 0;
    return { pressed: val > 0.5, touched: val > 0.1, value: val };
  });
  return {
    id,
    index: 0,
    connected: true,
    timestamp: 0,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: list,
    hapticActuators: [],
    vibrationActuator: null,
  } as unknown as Gamepad;
}

describe('InputManager', () => {
  it('maps keyboard A S D F / J K L ; and hot-swaps to gamepad on press', () => {
    let pads: (Gamepad | null)[] = [];
    const mgr = createInputManager({
      chaosKeys: false,
      gamepadLeftLayout: 'dpad',
      getGamepads: () => pads,
    });

    mgr.handleKeyDown('KeyA');
    const f1 = mgr.poll();
    expect(f1.justPressed).toEqual(['L0']);
    expect(f1.activeDevice).toBe('keyboard');
    expect(mgr.getGlyphLabel('L0')).toBe('A');
    mgr.handleKeyUp('KeyA');
    mgr.poll();

    // Press Gamepad A (button 0 → R0)
    pads = [makeFakeGamepad({ 0: 1 })];
    const f2 = mgr.poll();
    expect(f2.justPressed).toEqual(['R0']);
    expect(f2.activeDevice).toBe('gamepad');
    expect(mgr.getGlyphLabel('R0')).toBe('A');
  });

  it('Review Focus #3: ignores gamepad hot-swap when chaosKeys is enabled', () => {
    const pads = [makeFakeGamepad({ 0: 1 })];
    const mgr = createInputManager({
      chaosKeys: true,
      gamepadLeftLayout: 'dpad',
      getGamepads: () => pads,
    });

    const f = mgr.poll();
    expect(f.activeDevice).toBe('keyboard');
    expect(f.justPressed).toEqual([]);

    mgr.handleKeyDown('KeyQ');
    const f2 = mgr.poll();
    expect(f2.justPressed).toEqual(['KEY_Q']);
    expect(mgr.getGlyphLabel('KEY_Q')).toBe('Q');
  });

  it('Review Focus #4: suppresses confirmPressed during 10-frame menu guard window', () => {
    const mgr = createInputManager({
      chaosKeys: false,
      gamepadLeftLayout: 'dpad',
      getGamepads: () => [],
    });

    mgr.setMenuGuardFrames(10);
    for (let i = 0; i < 10; i++) {
      mgr.handleKeyDown('Enter');
      const f = mgr.poll();
      expect(f.confirmPressed).toBe(false);
      mgr.handleKeyUp('Enter');
    }

    mgr.handleKeyDown('Enter');
    const f11 = mgr.poll();
    expect(f11.confirmPressed).toBe(true);
  });

  it('applies analog trigger hysteresis (>0.35 press, <0.20 release) in shoulders layout', () => {
    let ltValue = 0;
    const mgr = createInputManager({
      chaosKeys: false,
      gamepadLeftLayout: 'shoulders',
      getGamepads: () => [makeFakeGamepad({ 6: ltValue })],
    });

    ltValue = 0.30;
    expect(mgr.poll().held).toEqual([]);

    ltValue = 0.40;
    expect(mgr.poll().justPressed).toEqual(['L3']);

    // Still held at 0.25 (above 0.20 release threshold)
    ltValue = 0.25;
    expect(mgr.poll().held).toEqual(['L3']);

    // Released below 0.20
    ltValue = 0.15;
    expect(mgr.poll().justReleased).toEqual(['L3']);
  });

  it('supports multi-touch pointer holds and hot-swaps activeDevice to touch', () => {
    const mgr = createInputManager({
      chaosKeys: false,
      gamepadLeftLayout: 'dpad',
      getGamepads: () => [],
    });

    mgr.handleTouchDown('L0', 101);
    const f1 = mgr.poll();
    expect(f1.activeDevice).toBe('touch');
    expect(f1.justPressed).toEqual(['L0']);
    expect(f1.held).toEqual(['L0']);
    expect(mgr.getGlyphLabel('L0')).toBe('◀');
    expect(mgr.getGlyphLabel('R0')).toBe('A');

    // Second thumb presses R1 while first thumb holds L0 (Twister stretch)
    mgr.handleTouchDown('R1', 202);
    const f2 = mgr.poll();
    expect(f2.justPressed).toEqual(['R1']);
    expect(f2.held).toContain('L0');
    expect(f2.held).toContain('R1');

    // Lift first thumb (pointer 101)
    mgr.handleTouchUp(101);
    const f3 = mgr.poll();
    expect(f3.justReleased).toEqual(['L0']);
    expect(f3.held).toEqual(['R1']);
  });

  it('maps Circle/B (button 1) to backPressed and D-Pad to menuNav rising edge', () => {
    let buttons: Record<number, number> = {};
    const mgr = createInputManager({
      chaosKeys: false,
      gamepadLeftLayout: 'dpad',
      getGamepads: () => [makeFakeGamepad(buttons)],
    });

    // Triangle (button 3) does NOT back out; Circle (button 1) triggers backPressed once on rising edge
    buttons = { 3: 1 };
    expect(mgr.poll().backPressed).toBe(false);

    buttons = { 1: 1 };
    expect(mgr.poll().backPressed).toBe(true);
    expect(mgr.poll().backPressed).toBe(false);

    // D-Pad Right (button 15) triggers menuNav 'right' once on rising edge
    buttons = { 15: 1 };
    expect(mgr.poll().menuNav).toBe('right');
    expect(mgr.poll().menuNav).toBe(null);
  });
});
