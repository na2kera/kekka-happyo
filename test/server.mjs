// サーバーを立て、本物の WebSocket で通しに確かめる。
// vite の開発サーバーは、同時につなぐと中継でメッセージを落とすことがあるので、wrangler dev を直接使う。
// -c を付けないと、ソースではなく前回のビルド（dist）が動いてしまう。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';

export const tok = (c) => c.repeat(48);
/** ファイルごとに別のサーバーを使う（ファイルどうしは同時に回る）。 */
export function serve(PORT) {
  const BASE = `http://127.0.0.1:${PORT}`;
  const dir = mkdtempSync(join(tmpdir(), 'kekka-test-'));
  let server;
  let gone;

  beforeAll(async () => {
    server = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'wrangler.jsonc', '--ip', '127.0.0.1', '--port', String(PORT), '--inspector-port', String(PORT + 10), '--assets', 'public', '--persist-to', dir, '--show-interactive-dev-session=false'], { stdio: 'ignore', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
    gone = new Promise((ok) => server.on('exit', ok));
    for (let i = 0; i < 150; i++) {
      if (await fetch(`${BASE}/api/rooms/0000`).then((r) => r.ok, () => false)) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('server did not start');
  });
  afterAll(async () => {
    server.kill();
    await gone;
    rmSync(dir, { recursive: true, force: true });
  });

  async function create(config = { mode: 'score', title: 'お題' }) {
    const r = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify(config) });
    expect(r.status).toBe(201);
    return r.json();
  }
  function connect(code, first) {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${code}/ws`);
    const c = { ws, view: null, views: [], errors: [], closed: null, send: (m) => ws.send(JSON.stringify(m)) };
    ws.onopen = () => first && c.send(first);
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.type === 'state') c.views.push((c.view = m.view));
      else c.errors.push(m.code);
    };
    ws.onclose = (e) => (c.closed = e.code);
    return c;
  }
  return { BASE, create, connect };
}

export const until = (f) => expect.poll(f, { timeout: 5000, interval: 20 }).toBeTruthy();
