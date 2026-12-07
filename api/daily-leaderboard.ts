import { getDailySeed } from '../src/sim/crossings.js';
import { replayRun } from '../src/sim/replay.js';

export interface DailyLeaderboardEntry {
  name: string;
  stones: number;
  score: number;
  milestones: number;
  updatedAt: number;
}

type ValidMode = 'flow' | 'stride' | 'twister';

const VALID_MODES = new Set<string>(['flow', 'stride', 'twister']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ENTRIES = 10;
const MAX_BODY_BYTES = 512 * 1024;
const TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

// Warm in-memory fallback when Upstash Redis env vars are not yet provisioned
const memoryStore = new Map<string, DailyLeaderboardEntry[]>();

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function redisCommand(
  cfg: { url: string; token: string },
  args: Array<string | number>
): Promise<unknown> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    throw new Error(`Redis REST error: ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'RUNNER';
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 14)
    .trim();
  return cleaned.length > 0 ? cleaned.toUpperCase() : 'RUNNER';
}

function sortEntries(entries: DailyLeaderboardEntry[]): DailyLeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.stones !== a.stones) return b.stones - a.stones;
    if (b.score !== a.score) return b.score - a.score;
    return a.updatedAt - b.updatedAt;
  });
}

function mergeEntry(
  existing: DailyLeaderboardEntry[],
  incoming: DailyLeaderboardEntry
): DailyLeaderboardEntry[] {
  const map = new Map<string, DailyLeaderboardEntry>();
  for (const e of existing) {
    map.set(e.name.toUpperCase(), e);
  }
  const key = incoming.name.toUpperCase();
  const prev = map.get(key);
  if (
    !prev ||
    incoming.stones > prev.stones ||
    (incoming.stones === prev.stones && incoming.score > prev.score)
  ) {
    map.set(key, incoming);
  }
  return sortEntries(Array.from(map.values())).slice(0, 50);
}

async function loadBoard(key: string): Promise<{ entries: DailyLeaderboardEntry[]; persistent: boolean }> {
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      const raw = await redisCommand(cfg, ['GET', key]);
      if (typeof raw === 'string' && raw.length > 0) {
        const parsed = JSON.parse(raw) as DailyLeaderboardEntry[];
        if (Array.isArray(parsed)) {
          return { entries: sortEntries(parsed), persistent: true };
        }
      }
      return { entries: [], persistent: true };
    } catch {
      // Fall back gracefully if Redis is momentarily unreachable
    }
  }
  return { entries: sortEntries(memoryStore.get(key) ?? []), persistent: false };
}

async function saveBoard(key: string, entries: DailyLeaderboardEntry[]): Promise<boolean> {
  memoryStore.set(key, entries);
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      await redisCommand(cfg, ['SET', key, JSON.stringify(entries), 'EX', TTL_SECONDS]);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const date = url.searchParams.get('date') ?? '';
  const mode = url.searchParams.get('mode') ?? 'flow';

  if (!DATE_RE.test(date) || !VALID_MODES.has(mode)) {
    return jsonResponse({ error: 'Invalid date or mode' }, 400);
  }

  const key = `tobi:daily:${date}:${mode}`;
  const { entries, persistent } = await loadBoard(key);
  return jsonResponse({
    date,
    mode,
    persistent,
    entries: entries.slice(0, MAX_ENTRIES),
  });
}

export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Payload too large' }, 413);
  }
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const date = typeof payload.date === 'string' ? payload.date : '';
  const mode = typeof payload.mode === 'string' ? payload.mode : '';
  if (!DATE_RE.test(date) || !VALID_MODES.has(mode)) {
    return jsonResponse({ error: 'Invalid date or mode' }, 400);
  }

  // Only today's board (±1 day for time zones) accepts posts
  const dayMs = 86_400_000;
  const postedDay = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(postedDay) || Math.abs(postedDay - Date.now()) > dayMs * 1.5) {
    return jsonResponse({ error: 'Daily date is not open' }, 400);
  }

  // Verify by re-simulating the recorded run: the board stores what the sim produces, never the claimed numbers
  const replay = replayRun(
    { crossingId: 'daily', mode: mode as ValidMode, seed: getDailySeed(date), chaosKeys: payload.chaosKeys === true },
    payload.replay
  );
  if (!replay.ok || replay.stones < 1) {
    return jsonResponse({ error: 'Run could not be verified' }, 422);
  }
  const { stones, score, milestones } = replay;

  const entry: DailyLeaderboardEntry = {
    name: sanitizeName(payload.name),
    stones,
    score,
    milestones,
    updatedAt: Date.now(),
  };

  const key = `tobi:daily:${date}:${mode as ValidMode}`;
  const current = await loadBoard(key);
  const merged = mergeEntry(current.entries, entry);
  const persistent = await saveBoard(key, merged);
  const rank = merged.findIndex((e) => e.name === entry.name) + 1;

  return jsonResponse({
    ok: true,
    persistent,
    rank: rank > 0 ? rank : null,
    entries: merged.slice(0, MAX_ENTRIES),
  });
}
