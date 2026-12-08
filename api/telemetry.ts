// Anonymous run-end telemetry: where runs end, why, and on which stone type.
// No names, IDs, IPs or device data are stored — only per-day counters.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TTL_SECONDS = 60 * 60 * 24 * 120; // keep 120 days
const MODES = new Set(['flow', 'stride', 'twister']);
const CROSSINGS = new Set(['endless', 'daily', 'ford', 'spillway', 'cloud']);
const EVENTS = new Set(['end', 'clear']);
const REASONS = new Set(['mash', 'wobble_timeout', 'sink_timeout', 'released_foot', 'leap_miss', 'current_swept', 'none']);
const STONE_TYPES = new Set(['stable', 'sinker', 'echo', 'mist', 'chord', 'bridge', 'bank']);

const memoryStore = new Map<string, Map<string, number>>();

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function redisPipeline(cfg: { url: string; token: string }, cmds: Array<Array<string | number>>): Promise<unknown[]> {
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!res.ok) throw new Error(`Redis REST error: ${res.status}`);
  const data = (await res.json()) as Array<{ result?: unknown }>;
  return data.map((d) => d.result);
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

/** Bucket the stone index so the dashboard shows a readable drop-off curve. */
function stoneBucket(crossing: string, stone: number): string {
  if (crossing === 'endless' || crossing === 'daily') {
    const b = Math.floor(stone / 5) * 5;
    return String(Math.min(b, 300)).padStart(3, '0');
  }
  return String(Math.min(stone, 99)).padStart(3, '0');
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return json({ error: 'too large' }, 413);
  let p: Record<string, unknown>;
  try {
    // Sent as text/plain via sendBeacon (no CORS preflight from itch.io)
    p = JSON.parse(await request.text()) as Record<string, unknown>;
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const c = String(p.c ?? '');
  const m = String(p.m ?? '');
  const ev = String(p.ev ?? '');
  const r = String(p.r ?? 'none');
  const ty = String(p.ty ?? 'bank');
  const stage = Math.floor(Number(p.st) || 1);
  const at = Math.floor(Number(p.at) || 0);
  if (
    !CROSSINGS.has(c) || !MODES.has(m) || !EVENTS.has(ev) || !REASONS.has(r) || !STONE_TYPES.has(ty) ||
    stage < 1 || stage > 3 || at < 0 || at > 5000
  ) {
    return json({ error: 'invalid' }, 400);
  }

  const day = new Date().toISOString().slice(0, 10);
  const key = `tobi:tm:${day}`;
  const run = c === 'endless' || c === 'daily' ? `${c}:${m}` : `${c}${stage}:${m}`;
  const fields =
    ev === 'clear'
      ? [`${run}:clear`]
      : [`${run}:end:${stoneBucket(c, at)}`, `${run}:reason:${r}`, `${run}:type:${ty}`, `${run}:ends`];

  const cfg = getRedisConfig();
  if (cfg) {
    try {
      await redisPipeline(cfg, [...fields.map((f) => ['HINCRBY', key, f, 1]), ['EXPIRE', key, TTL_SECONDS]]);
      return json({ ok: true });
    } catch {
      // fall through to memory
    }
  }
  const h = memoryStore.get(key) ?? new Map<string, number>();
  for (const f of fields) h.set(f, (h.get(f) ?? 0) + 1);
  memoryStore.set(key, h);
  return json({ ok: true, persistent: false });
}

/** Read aggregated counters: GET /api/telemetry?days=7&token=... (token = TELEMETRY_READ_TOKEN env var). */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const expected = process.env.TELEMETRY_READ_TOKEN || '';
  if (!expected || url.searchParams.get('token') !== expected) return json({ error: 'unauthorized' }, 401);
  const days = Math.max(1, Math.min(120, Math.floor(Number(url.searchParams.get('days')) || 7)));

  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    if (DATE_RE.test(d)) keys.push(`tobi:tm:${d}`);
  }
  const totals: Record<string, number> = {};
  const add = (f: string, n: number) => {
    totals[f] = (totals[f] ?? 0) + n;
  };
  const cfg = getRedisConfig();
  if (cfg) {
    try {
      const results = await redisPipeline(cfg, keys.map((k) => ['HGETALL', k]));
      for (const flat of results) {
        if (!Array.isArray(flat)) continue;
        for (let i = 0; i + 1 < flat.length; i += 2) add(String(flat[i]), Number(flat[i + 1]) || 0);
      }
      return json({ days, persistent: true, totals: sortObj(totals) });
    } catch {
      // fall through
    }
  }
  for (const k of keys) for (const [f, n] of memoryStore.get(k) ?? []) add(f, n);
  return json({ days, persistent: false, totals: sortObj(totals) });
}

function sortObj(o: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
}
