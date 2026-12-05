import type { SimEvent } from '../sim/types';

interface DualRumbleActuator {
  playEffect?: (
    type: 'dual-rumble',
    params: { duration: number; weakMagnitude: number; strongMagnitude: number }
  ) => Promise<void>;
}

export function triggerHaptics(events: SimEvent[], enabled: boolean): void {
  if (!enabled || events.length === 0 || typeof navigator === 'undefined' || !navigator.getGamepads) {
    return;
  }

  const pads = navigator.getGamepads();
  const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));
  const actuator = (pad as (Gamepad & { vibrationActuator?: DualRumbleActuator }) | undefined)
    ?.vibrationActuator;
  if (!actuator?.playEffect) return;

  for (const ev of events) {
    if (ev.type === 'LAND') {
      void actuator.playEffect('dual-rumble', {
        duration: ev.isShortcut ? 40 : 25,
        weakMagnitude: ev.isShortcut ? 0.35 : 0.15,
        strongMagnitude: ev.isShortcut ? 0.15 : 0.05,
      });
    } else if (ev.type === 'WOBBLE_START') {
      void actuator.playEffect('dual-rumble', {
        duration: 75,
        weakMagnitude: 0.6,
        strongMagnitude: 0.3,
      });
    } else if (ev.type === 'SPLASH') {
      void actuator.playEffect('dual-rumble', {
        duration: 160,
        weakMagnitude: 0.4,
        strongMagnitude: 0.85,
      });
    } else if (ev.type === 'CROSSING_CLEAR') {
      void actuator.playEffect('dual-rumble', {
        duration: 100,
        weakMagnitude: 0.3,
        strongMagnitude: 0.3,
      });
    }
  }
}
