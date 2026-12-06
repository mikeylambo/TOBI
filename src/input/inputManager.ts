import type {
  ChaosSlot,
  GamepadBrand,
  InputDevice,
  InputFrame,
  LogicalSlot,
  MenuNavDir,
  StandardSlot,
} from '../sim/types';

export type GamepadLeftLayout = 'dpad' | 'shoulders';

export interface InputManagerOptions {
  chaosKeys: boolean;
  gamepadLeftLayout: GamepadLeftLayout;
  getGamepads?: () => readonly (Gamepad | null)[];
}

export interface InputManager {
  attachWindowListeners(win: Window): () => void;
  handleKeyDown(code: string): void;
  handleKeyUp(code: string): void;
  handleTouchDown(slot: StandardSlot, pointerId: number): void;
  handleTouchUp(pointerId: number): void;
  clearTouch(): void;
  poll(): InputFrame;
  setOptions(opts: Partial<Pick<InputManagerOptions, 'chaosKeys' | 'gamepadLeftLayout'>>): void;
  setMenuGuardFrames(frames: number): void;
  getActiveDevice(): InputDevice;
  getGamepadBrand(): GamepadBrand;
  getGlyphLabel(slot: LogicalSlot): string;
}

const KEY_TO_STANDARD: Record<string, StandardSlot> = {
  KeyA: 'L0',
  KeyS: 'L1',
  KeyD: 'L2',
  KeyF: 'L3',
  KeyJ: 'R0',
  KeyK: 'R1',
  KeyL: 'R2',
  Semicolon: 'R3',
};

const STANDARD_TO_KB_LABEL: Record<StandardSlot, string> = {
  L0: 'A',
  L1: 'S',
  L2: 'D',
  L3: 'F',
  R0: 'J',
  R1: 'K',
  R2: 'L',
  R3: ';',
};

const KEY_TO_CHAOS: Record<string, ChaosSlot> = {
  KeyA: 'KEY_A', KeyB: 'KEY_B', KeyC: 'KEY_C', KeyD: 'KEY_D', KeyE: 'KEY_E',
  KeyF: 'KEY_F', KeyG: 'KEY_G', KeyH: 'KEY_H', KeyI: 'KEY_I', KeyJ: 'KEY_J',
  KeyK: 'KEY_K', KeyL: 'KEY_L', KeyM: 'KEY_M', KeyN: 'KEY_N', KeyO: 'KEY_O',
  KeyP: 'KEY_P', KeyQ: 'KEY_Q', KeyR: 'KEY_R', KeyS: 'KEY_S', KeyT: 'KEY_T',
  KeyU: 'KEY_U', KeyV: 'KEY_V', KeyW: 'KEY_W', KeyX: 'KEY_X', KeyY: 'KEY_Y',
  KeyZ: 'KEY_Z',
};

function detectGamepadBrand(id: string): GamepadBrand {
  const lower = id.toLowerCase();
  if (lower.includes('playstation') || lower.includes('dualsense') || lower.includes('dualshock') || lower.includes('054c')) {
    return 'playstation';
  }
  if (lower.includes('nintendo') || lower.includes('pro controller') || lower.includes('joy-con') || lower.includes('057e')) {
    return 'nintendo';
  }
  return 'xbox';
}

export function createInputManager(options: InputManagerOptions): InputManager {
  let chaosKeys = options.chaosKeys;
  let gamepadLeftLayout = options.gamepadLeftLayout;
  const getGamepads =
    options.getGamepads ??
    (() => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []));

  const detectInitialTouch = (): boolean =>
    typeof window !== 'undefined' &&
    (Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      new URLSearchParams(window.location.search).get('touch') === '1');

  let activeDevice: InputDevice = !chaosKeys && detectInitialTouch() ? 'touch' : 'keyboard';
  let gamepadBrand: GamepadBrand = 'xbox';
  let hadConnectedPad = false;
  let menuGuardFrames = 0;

  const kbHeldCodes = new Set<string>();
  const kbPrevHeldCodes = new Set<string>();
  const kbPendingDown = new Set<string>();
  const touchPointers = new Map<number, StandardSlot>();
  const touchPrevHeldSlots = new Set<StandardSlot>();
  const touchPendingDown = new Set<StandardSlot>();
  const gpHeldSlots = new Set<LogicalSlot>();
  const gpPrevHeldSlots = new Set<LogicalSlot>();
  let gpPrevPause = false;
  let gpPrevRetry = false;
  let gpPrevConfirm = false;
  let gpPrevBack = false;
  let gpPrevNav: MenuNavDir | null = null;
  let ltLatched = false;

  const handleKeyDown = (code: string): void => {
    if (!kbHeldCodes.has(code)) {
      kbPendingDown.add(code);
    }
    kbHeldCodes.add(code);
  };

  const handleKeyUp = (code: string): void => {
    kbHeldCodes.delete(code);
  };

  const handleTouchDown = (slot: StandardSlot, pointerId: number): void => {
    if (chaosKeys) return;
    touchPointers.set(pointerId, slot);
    touchPendingDown.add(slot);
    activeDevice = 'touch';
  };

  const handleTouchUp = (pointerId: number): void => {
    touchPointers.delete(pointerId);
  };

  const clearTouch = (): void => {
    touchPointers.clear();
    touchPendingDown.clear();
  };

  const attachWindowListeners = (win: Window): (() => void) => {
    const onDown = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      handleKeyDown(e.code);
    };
    const onUp = (e: KeyboardEvent): void => {
      handleKeyUp(e.code);
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (e.pointerType === 'touch' && !chaosKeys) {
        activeDevice = 'touch';
      }
    };
    const onBlur = (): void => {
      kbHeldCodes.clear();
      clearTouch();
    };
    win.addEventListener('keydown', onDown);
    win.addEventListener('keyup', onUp);
    win.addEventListener('pointerdown', onPointerDown, { passive: true });
    win.addEventListener('blur', onBlur);
    return () => {
      win.removeEventListener('keydown', onDown);
      win.removeEventListener('keyup', onUp);
      win.removeEventListener('pointerdown', onPointerDown);
      win.removeEventListener('blur', onBlur);
    };
  };

  const poll = (): InputFrame => {
    const justPressed = new Set<LogicalSlot>();
    const justReleased = new Set<LogicalSlot>();
    const held = new Set<LogicalSlot>();

    let pausePressed = false;
    let retryPressed = false;
    let confirmPressed = false;
    let backPressed = false;
    let menuNav: MenuNavDir | null = null;
    let controllerDisconnected = false;

    // 1. Keyboard slots
    const kbMap = chaosKeys ? KEY_TO_CHAOS : KEY_TO_STANDARD;
    for (const code of kbHeldCodes) {
      const slot = kbMap[code];
      if (slot) held.add(slot);
    }
    for (const code of kbPendingDown) {
      const slot = kbMap[code];
      if (slot) {
        justPressed.add(slot);
        activeDevice = 'keyboard';
      }
      if (code === 'Escape') pausePressed = true;
      if (code === 'KeyR' && !chaosKeys) retryPressed = true;
      if (code === 'Enter' || code === 'Space') confirmPressed = true;
      if (code === 'ArrowUp') menuNav = 'up';
      else if (code === 'ArrowDown') menuNav = 'down';
      else if (code === 'ArrowLeft') menuNav = 'left';
      else if (code === 'ArrowRight') menuNav = 'right';
    }
    kbPendingDown.clear();
    for (const prev of kbPrevHeldCodes) {
      if (!kbHeldCodes.has(prev)) {
        const slot = kbMap[prev];
        if (slot) justReleased.add(slot);
      }
    }
    kbPrevHeldCodes.clear();
    for (const code of kbHeldCodes) kbPrevHeldCodes.add(code);

    // 1b. Multi-touch thumb pads (disabled in Chaos Keys)
    const touchCurrentHeld = new Set<StandardSlot>();
    if (!chaosKeys) {
      for (const slot of touchPointers.values()) {
        touchCurrentHeld.add(slot);
        held.add(slot);
      }
      for (const slot of touchPendingDown) {
        justPressed.add(slot);
        activeDevice = 'touch';
      }
      touchPendingDown.clear();
      for (const prev of touchPrevHeldSlots) {
        if (!touchCurrentHeld.has(prev)) {
          justReleased.add(prev);
        }
      }
    }
    touchPrevHeldSlots.clear();
    for (const slot of touchCurrentHeld) touchPrevHeldSlots.add(slot);

    // 2. Gamepad slots (disabled when chaosKeys is active — Review Focus #3)
    const pads = getGamepads();
    const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected)) ?? null;

    if (!pad && hadConnectedPad && activeDevice === 'gamepad' && !chaosKeys) {
      controllerDisconnected = true;
    }
    hadConnectedPad = Boolean(pad);

    gpHeldSlots.clear();
    if (pad && !chaosKeys) {
      gamepadBrand = detectGamepadBrand(pad.id);
      const b = pad.buttons;
      const isDown = (idx: number): boolean => Boolean(b[idx]?.pressed || (b[idx]?.value ?? 0) > 0.5);

      // Left hand mapping
      if (gamepadLeftLayout === 'dpad') {
        if (isDown(14)) gpHeldSlots.add('L0'); // D-Pad Left
        if (isDown(13)) gpHeldSlots.add('L1'); // D-Pad Down
        if (isDown(12)) gpHeldSlots.add('L2'); // D-Pad Up
        if (isDown(15)) gpHeldSlots.add('L3'); // D-Pad Right
      } else {
        if (isDown(14)) gpHeldSlots.add('L0'); // D-Pad Left
        if (isDown(15)) gpHeldSlots.add('L1'); // D-Pad Right
        if (isDown(4)) gpHeldSlots.add('L2');  // LB
        const ltVal = b[6]?.value ?? 0;
        if (!ltLatched && ltVal > 0.35) ltLatched = true;
        else if (ltLatched && ltVal < 0.20) ltLatched = false;
        if (ltLatched) gpHeldSlots.add('L3');  // LT
      }

      // Right hand mapping (ABXY)
      if (isDown(0)) gpHeldSlots.add('R0'); // A / Cross
      if (isDown(1)) gpHeldSlots.add('R1'); // B / Circle
      if (isDown(2)) gpHeldSlots.add('R2'); // X / Square
      if (isDown(3)) gpHeldSlots.add('R3'); // Y / Triangle

      for (const slot of gpHeldSlots) {
        held.add(slot);
        if (!gpPrevHeldSlots.has(slot)) {
          justPressed.add(slot);
          activeDevice = 'gamepad';
        }
      }
      for (const prev of gpPrevHeldSlots) {
        if (!gpHeldSlots.has(prev)) {
          justReleased.add(prev);
        }
      }

      const gpPause = isDown(9);
      const gpRetry = isDown(8);
      const gpConfirm = isDown(0);
      const gpBack = isDown(1); // Circle (PS) / B (Xbox) — Back only
      if (gpPause && !gpPrevPause) pausePressed = true;
      if (gpRetry && !gpPrevRetry) retryPressed = true;
      if (gpConfirm && !gpPrevConfirm) confirmPressed = true;
      if (gpBack && !gpPrevBack) backPressed = true;
      gpPrevPause = gpPause;
      gpPrevRetry = gpRetry;
      gpPrevConfirm = gpConfirm;
      gpPrevBack = gpBack;

      // D-Pad + Left Stick menu navigation (rising edge so each tap moves once)
      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;
      let curNav: MenuNavDir | null = null;
      if (isDown(12) || axY < -0.55) curNav = 'up';
      else if (isDown(13) || axY > 0.55) curNav = 'down';
      else if (isDown(14) || axX < -0.55) curNav = 'left';
      else if (isDown(15) || axX > 0.55) curNav = 'right';
      if (curNav && curNav !== gpPrevNav) {
        menuNav = curNav;
        activeDevice = 'gamepad';
      }
      gpPrevNav = curNav;
    } else {
      ltLatched = false;
      gpPrevPause = false;
      gpPrevRetry = false;
      gpPrevConfirm = false;
      gpPrevBack = false;
      gpPrevNav = null;
    }

    gpPrevHeldSlots.clear();
    for (const slot of gpHeldSlots) gpPrevHeldSlots.add(slot);

    // 3. Menu-open guard frames (Review Focus #4)
    if (menuGuardFrames > 0) {
      menuGuardFrames -= 1;
      confirmPressed = false;
      backPressed = false;
      menuNav = null;
    }

    return {
      justPressed: Array.from(justPressed),
      held: Array.from(held),
      justReleased: Array.from(justReleased),
      pausePressed,
      retryPressed,
      confirmPressed,
      backPressed,
      menuNav,
      activeDevice: chaosKeys ? 'keyboard' : activeDevice,
      gamepadBrand,
      controllerDisconnected,
    };
  };

  const getGlyphLabel = (slot: LogicalSlot): string => {
    if (slot.startsWith('KEY_')) {
      return slot.slice(4);
    }
    const std = slot as StandardSlot;
    if (chaosKeys || activeDevice === 'keyboard') {
      return STANDARD_TO_KB_LABEL[std];
    }

    if (activeDevice === 'touch') {
      if (std === 'L0') return '◀';
      if (std === 'L1') return '▼';
      if (std === 'L2') return '▲';
      if (std === 'L3') return '▶';
      if (std === 'R0') return 'A';
      if (std === 'R1') return 'B';
      if (std === 'R2') return 'X';
      return 'Y';
    }

    // Gamepad glyphs
    if (std === 'L0') return '◀';
    if (std === 'L1') return gamepadLeftLayout === 'dpad' ? '▼' : '▶';
    if (std === 'L2') return gamepadLeftLayout === 'dpad' ? '▲' : 'LB';
    if (std === 'L3') return gamepadLeftLayout === 'dpad' ? '▶' : 'LT';

    if (gamepadBrand === 'playstation') {
      if (std === 'R0') return '✕';
      if (std === 'R1') return '○';
      if (std === 'R2') return '□';
      return '△';
    }
    if (gamepadBrand === 'nintendo') {
      if (std === 'R0') return 'B';
      if (std === 'R1') return 'A';
      if (std === 'R2') return 'Y';
      return 'X';
    }
    if (std === 'R0') return 'A';
    if (std === 'R1') return 'B';
    if (std === 'R2') return 'X';
    return 'Y';
  };

  return {
    attachWindowListeners,
    handleKeyDown,
    handleKeyUp,
    handleTouchDown,
    handleTouchUp,
    clearTouch,
    poll,
    setOptions: (opts) => {
      if (opts.chaosKeys !== undefined) {
        chaosKeys = opts.chaosKeys;
        if (chaosKeys) activeDevice = 'keyboard';
      }
      if (opts.gamepadLeftLayout !== undefined) {
        gamepadLeftLayout = opts.gamepadLeftLayout;
      }
    },
    setMenuGuardFrames: (frames: number) => {
      menuGuardFrames = Math.max(0, frames);
    },
    getActiveDevice: () => (chaosKeys ? 'keyboard' : activeDevice),
    getGamepadBrand: () => gamepadBrand,
    getGlyphLabel,
  };
}
