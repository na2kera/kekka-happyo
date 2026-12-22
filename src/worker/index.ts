// Worker の入口。/api/* だけを扱う（ほかは静的ファイル）。
//   POST /api/rooms          本文は Config → 201 { code, hostToken }
//   GET  /api/rooms/:code    ルームがあるか → { exists }
//   GET  /api/rooms/:code/ws WebSocket

import { parseConfig, type CreateRoomResponse } from '../shared/protocol.ts';
export { Room } from './room.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const MAX_BODY = 4096;

/** 同じ回線からの回数を制限する。会場の全員が1つの回線にいても足りる回数にしてある（wrangler.jsonc の ratelimits）。 */
async function allowed(limiter: RateLimit, request: Request): Promise<boolean> {
  return (await limiter.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' })).success;
}

function randomCode(): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 10000).padStart(4, '0');
}

function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  // 長さの分からない本文や大きな本文は、読む前に断る
  const length = Number(request.headers.get('Content-Length') ?? NaN);
  if (!(length <= MAX_BODY)) return json({ error: 'body too large' }, 413);
  const text = await request.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // 下で 400 を返す
  }
  const config = parseConfig(body);
  if (config === null) return json({ error: 'invalid config' }, 400);
  const hostToken = randomToken();
  for (let i = 0; i < 20; i++) {
    const code = randomCode();
    if (await env.ROOM.getByName(code).create(code, hostToken, config)) return json({ code, hostToken } satisfies CreateRoomResponse, 201);
  }
  return json({ error: 'no free code' }, 503);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // ほかのサイトのページからは使わせない（ブラウザ以外は Origin を付けないことがあるので通す）
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== url.origin) return json({ error: 'forbidden origin' }, 403);
    if (url.pathname === '/api/rooms' && request.method === 'POST') return (await allowed(env.CREATE_LIMIT, request)) ? createRoom(request, env) : json({ error: 'too many requests' }, 429);
    const m = /^\/api\/rooms\/(\d{4})(\/ws)?$/.exec(url.pathname);
    if (m === null || request.method !== 'GET') return json({ error: 'not found' }, 404);
    // コードの総当たりを防ぐ
    if (!(await allowed(env.ENTER_LIMIT, request))) return json({ error: 'too many requests' }, 429);
    const stub = env.ROOM.getByName(m[1]!);
    if (m[2] === undefined) return json({ exists: await stub.exists() });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected websocket' }, 426);
    return stub.fetch(request);
  },
} satisfies ExportedHandler<Env>;
