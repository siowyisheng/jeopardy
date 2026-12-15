// A tiny versioned document store for game state that several phones change at once.
// GET  /api/doc?name=x                         -> { doc, version, now }
// PUT  /api/doc  { name, expectedVersion, doc } -> { version, now } or 409 { version } if someone else wrote first
// Clients read, apply their change, and write back with the version they read (compare-and-set).
// Self-contained on purpose: Vercel compiles each file in /api on its own.
import { Redis } from '@upstash/redis';

const NAME = /^[a-z0-9-]{1,32}$/;
const MAX_BYTES = 100_000;

// Writes only if the stored version still equals the expected one.
const COMPARE_AND_SET = `
local current = tonumber(redis.call('GET', KEYS[2]) or '0')
if current ~= tonumber(ARGV[1]) then return {0, current} end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], current + 1)
return {1, current + 1}
`;

function redis(): Redis | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

// Every key starts with this app's own prefix, so it can share a Redis database with other sites
// (such as the Big Meet site, whose Jeopardy Activity uses the same document names).
const PREFIX = 'jeo:';
const keys = (name: string) => [`${PREFIX}doc:${name}`, `${PREFIX}doc:${name}:version`];

export async function GET(request: Request): Promise<Response> {
  const db = redis();
  if (!db) return json({ error: 'No store configured' }, 503);
  const name = new URL(request.url).searchParams.get('name') ?? '';
  if (!NAME.test(name)) return json({ error: 'Bad name' }, 400);
  const [doc, version] = await db.mget<(string | null)[]>(...keys(name));
  return json({ doc: doc ? JSON.parse(doc) : null, version: Number(version ?? 0), now: Date.now() });
}

export async function PUT(request: Request): Promise<Response> {
  const db = redis();
  if (!db) return json({ error: 'No store configured' }, 503);
  const body = (await request.json().catch(() => null)) as
    | { name?: unknown; expectedVersion?: unknown; doc?: unknown }
    | null;
  if (!body || typeof body.name !== 'string' || !NAME.test(body.name)) return json({ error: 'Bad name' }, 400);
  if (typeof body.expectedVersion !== 'number') return json({ error: 'Missing expectedVersion' }, 400);
  const serialized = JSON.stringify(body.doc ?? null);
  if (serialized.length > MAX_BYTES) return json({ error: 'Too large' }, 413);
  const [ok, version] = (await db.eval(COMPARE_AND_SET, keys(body.name), [
    String(body.expectedVersion),
    serialized,
  ])) as [number, number];
  return ok ? json({ version, now: Date.now() }) : json({ version, now: Date.now() }, 409);
}
