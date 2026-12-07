// Fire-and-forget anonymous run-end telemetry (no names, IDs or device data).
import { isPlayablesEnv } from './leaderboardClient';

export interface RunEndTelemetry {
  c: string; // crossing
  st: number; // stage
  m: string; // mode
  ev: 'end' | 'clear';
  at: number; // stone index reached
  ty: string; // stone type stood on (or 'bank')
  r: string; // splash reason, or 'none'
}

function endpoint(): string | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (isPlayablesEnv() || navigator.webdriver) return null; // Playables CSP; automated tests
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return null; // keep dev noise out of the data
  if (host.endsWith('.itch.zone') || host.endsWith('.itch.io') || host === 'itch.io') {
    return 'https://tobi-weld.vercel.app/api/telemetry';
  }
  return '/api/telemetry';
}

export function sendRunTelemetry(payload: RunEndTelemetry): void {
  const url = endpoint();
  if (!url) return;
  try {
    const body = JSON.stringify(payload);
    // text/plain keeps this a CORS "simple request" (no preflight) for the itch.io → Vercel case
    const blob = new Blob([body], { type: 'text/plain' });
    if (!navigator.sendBeacon?.(url, blob)) {
      void fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(
        () => undefined
      );
    }
  } catch {
    // Telemetry must never affect gameplay
  }
}
