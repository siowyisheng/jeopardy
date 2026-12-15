// Buzzes for one Countdown, kept apart from the game document so they never collide.
// POST /api/buzz { key, deviceId, reactionMs } -> { buzzes }   adds this Buzz (once per device), stamped with the
//                                                               server's arrival time, and returns every Buzz so far
// GET  /api/buzz?key=x                         -> { buzzes }
// A Buzz is { deviceId, reactionMs, at }, in the order they arrived. The game document decides who responds.
// Self-contained on purpose: Vercel compiles each file in /api on its own.
import { Redis } from '@upstash/redis';

const KEY = /^[a-z0-9-]{1,64}$/;
const DEVICE = /^[a-z0-9]{1,40}$/;
const TTL_SECONDS = 3600;
const PREFIX = 'jeo:buzz:';

// Adds the Buzz unless this device already buzzed, then returns the whole list.
const ADD = `
if redis.call('HSETNX', KEYS[2], ARGV[1], '1') == 1 then
  redis.call('RPUSH', KEYS[1], ARGV[2])
end
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return redis.call('LRANGE', KEYS[1], 0, -1)
`;
const LIST = `return redis.call('LRANGE', KEYS[1], 0, -1)`;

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

const keys = (key: string) => [`${PREFIX}${key}`, `${PREFIX}${key}:devices`];
const parse = (list: unknown) => (Array.isArray(list) ? list.map((s) => JSON.parse(String(s))) : []);

export async function GET(request: Request): Promise<Response> {
  const db = redis();
  if (!db) return json({ error: 'No store configured' }, 503);
  const key = new URL(request.url).searchParams.get('key') ?? '';
  if (!KEY.test(key)) return json({ error: 'Bad key' }, 400);
  return json({ buzzes: parse(await db.eval(LIST, keys(key).slice(0, 1), [])) });
}

export async function POST(request: Request): Promise<Response> {
  const at = Date.now();
  const db = redis();
  if (!db) return json({ error: 'No store configured' }, 503);
  const body = (await request.json().catch(() => null)) as { key?: unknown; deviceId?: unknown; reactionMs?: unknown } | null;
  if (!body || typeof body.key !== 'string' || !KEY.test(body.key)) return json({ error: 'Bad key' }, 400);
  if (typeof body.deviceId !== 'string' || !DEVICE.test(body.deviceId)) return json({ error: 'Bad device' }, 400);
  const reactionMs = Number(body.reactionMs);
  if (!Number.isFinite(reactionMs) || reactionMs < 0 || reactionMs > 60_000) return json({ error: 'Bad Reaction Time' }, 400);
  const entry = JSON.stringify({ deviceId: body.deviceId, reactionMs: Math.round(reactionMs), at });
  const list = await db.eval(ADD, keys(body.key), [body.deviceId, entry, String(TTL_SECONDS)]);
  return json({ buzzes: parse(list) });
}
