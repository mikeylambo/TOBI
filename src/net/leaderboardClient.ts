import type { GameMode } from '../sim/types';
import type { RunLog } from '../sim/replay';

export interface DailyLeaderboardEntry {
  name: string;
  stones: number;
  score: number;
  milestones: number;
  updatedAt: number;
}

export interface DailyLeaderboardResponse {
  date: string;
  mode: GameMode;
  persistent: boolean;
  entries: DailyLeaderboardEntry[];
  offline?: boolean;
}

export interface DailySubmitResponse {
  ok: boolean;
  rank: number | null;
  entries: DailyLeaderboardEntry[];
  offline?: boolean;
  /** Server re-simulated the run and could not verify it (HTTP 422). */
  rejected?: boolean;
}

export function isPlayablesEnv(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { ytgame?: { IN_PLAYABLES_ENV?: boolean } }).ytgame?.IN_PLAYABLES_ENV)
  );
}

function getEndpoint(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host.endsWith('.itch.zone') || host.endsWith('.itch.io') || host === 'itch.io') {
      return 'https://tobi-weld.vercel.app/api/daily-leaderboard';
    }
  }
  return '/api/daily-leaderboard';
}

async function fetchWithTimeout(input: string, init?: RequestInit, timeoutMs = 4500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const boardCache = new Map<string, { ts: number; res: DailyLeaderboardResponse }>();
const CACHE_TTL_MS = 30_000;

export async function fetchDailyLeaderboard(
  date: string,
  mode: GameMode
): Promise<DailyLeaderboardResponse> {
  if (isPlayablesEnv()) {
    return { date, mode, persistent: false, entries: [], offline: true };
  }
  const key = `${date}:${mode}`;
  const cached = boardCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.res;
  }
  try {
    const res = await fetchWithTimeout(
      `${getEndpoint()}?date=${encodeURIComponent(date)}&mode=${encodeURIComponent(mode)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as DailyLeaderboardResponse;
    const out: DailyLeaderboardResponse = {
      date,
      mode,
      persistent: Boolean(data.persistent),
      entries: Array.isArray(data.entries) ? data.entries : [],
    };
    boardCache.set(key, { ts: Date.now(), res: out });
    return out;
  } catch {
    return { date, mode, persistent: false, entries: [], offline: true };
  }
}

export async function submitDailyScore(payload: {
  date: string;
  mode: GameMode;
  name: string;
  stones: number;
  score: number;
  milestones: number;
  chaosKeys: boolean;
  replay: RunLog;
}): Promise<DailySubmitResponse> {
  if (isPlayablesEnv()) {
    return { ok: false, rank: null, entries: [], offline: true };
  }
  try {
    const res = await fetchWithTimeout(getEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 422) return { ok: false, rank: null, entries: [], rejected: true };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as DailySubmitResponse;
    const out: DailySubmitResponse = {
      ok: Boolean(data.ok),
      rank: typeof data.rank === 'number' ? data.rank : null,
      entries: Array.isArray(data.entries) ? data.entries : [],
    };
    if (out.ok) {
      boardCache.set(`${payload.date}:${payload.mode}`, {
        ts: Date.now(),
        res: { date: payload.date, mode: payload.mode, persistent: true, entries: out.entries },
      });
    }
    return out;
  } catch {
    return { ok: false, rank: null, entries: [], offline: true };
  }
}
