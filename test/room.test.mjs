// サーバーを立て、本物の WebSocket で通しに確かめる。
// vite の開発サーバーは、同時につなぐと中継でメッセージを落とすことがあるので、wrangler dev を直接使う。
// -c を付けないと、ソースではなく前回のビルド（dist）が動いてしまう。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

const PORT = 19521;
const BASE = `http://127.0.0.1:${PORT}`;
const tok = (c) => c.repeat(48);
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
const until = (f) => expect.poll(f, { timeout: 5000, interval: 20 }).toBeTruthy();

it('作る → 入る → 入力 → 発表 → 次の回。値は発表まで漏れない', async () => {
  const { code, hostToken } = await create();
  const host = connect(code, { type: 'host', token: hostToken });
  const a = connect(code, { type: 'join', token: tok('a'), name: 'あ' });
  await until(() => a.view);
  const b = connect(code, { type: 'join', token: tok('b'), name: 'い' });
  await until(() => host.view?.players.length === 2);
  a.send({ type: 'submit', round: 1, value: 87 });
  await until(() => host.view.players[0].submitted);
  host.send({ type: 'reveal', round: 1 });
  await until(() => host.errors.includes('notReady'));
  a.send({ type: 'reveal', round: 1 });
  await until(() => a.errors.includes('notAllowed'));
  // 発表まで、メイン画面にもほかの参加者にも点数を送っていない
  expect(host.views.every((v) => v.results === null && v.players.every((p) => Object.keys(p).sort().join() === 'connected,id,name,submitted'))).toBe(true);
  b.send({ type: 'submit', round: 1, value: 0 });
  await until(() => host.view.canReveal);
  host.send({ type: 'reveal', round: 1 });
  await until(() => host.view.results);
  expect(host.view.results.map((r) => [r.name, r.value])).toEqual([['あ', 87], ['い', 0]]);
  await until(() => b.view.phase === 'reveal');
  expect(b.views.every((v) => !('results' in v) && !('players' in v) && v.me.value !== 87)).toBe(true);
  host.send({ type: 'next', round: 1, config: { mode: 'choice', title: '次', choices: ['X', 'Y'] } });
  await until(() => b.view.round === 2 && b.view.me.value === null && b.view.config.mode === 'choice');
});

it('戻る・置き換え・外す・偽の司会', async () => {
  const { code, hostToken } = await create();
  const host = connect(code, { type: 'host', token: hostToken });
  const a = connect(code, { type: 'join', token: tok('a'), name: 'あ' });
  await until(() => a.view);
  a.send({ type: 'submit', round: 1, value: 5 });
  await until(() => a.view.me.value === 5);
  const a2 = connect(code, { type: 'rejoin', token: tok('a') });
  await until(() => a2.view?.me.value === 5 && a.closed === 4001);
  a2.ws.close();
  await until(() => host.view.players[0].connected === false);
  const a3 = connect(code, { type: 'rejoin', token: tok('a') });
  await until(() => a3.view);
  host.send({ type: 'kick', id: host.view.players[0].id });
  await until(() => a3.closed === 4002 && host.view.players.length === 0);
  const fake = connect(code, { type: 'host', token: tok('f') });
  await until(() => fake.closed === 4005);
  expect(fake.view).toBeNull();
});

it('ないルームは 4004。ほかのサイトと変な設定は断る', async () => {
  let free = 0;
  while ((await (await fetch(`${BASE}/api/rooms/${String(free).padStart(4, '0')}`)).json()).exists) free++;
  free = String(free).padStart(4, '0');
  const x = connect(free, null);
  await until(() => x.closed === 4004);
  expect((await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}' })).status).toBe(400);
  expect((await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}', headers: { Origin: 'https://example.com' } })).status).toBe(403);
});

it('締め切ると新しい人は入れず、前からいる人は戻れる。1つの接続で2つの席は取れない', async () => {
  const { code, hostToken } = await create();
  const host = connect(code, { type: 'host', token: hostToken });
  const a = connect(code, { type: 'join', token: tok('a'), name: 'あ' });
  await until(() => a.view);
  a.send({ type: 'join', token: tok('z'), name: 'ずる' });
  await until(() => a.errors.includes('notAllowed'));
  a.send({ type: 'lock', locked: true });
  await until(() => a.errors.length === 2);
  a.send({ type: 'host', token: hostToken });
  await until(() => a.errors.length === 3);
  host.send({ type: 'lock', locked: true });
  await until(() => host.view.locked);
  const b = connect(code, { type: 'join', token: tok('b'), name: 'い' });
  await until(() => b.errors.includes('locked'));
  const a2 = connect(code, { type: 'rejoin', token: tok('a') });
  await until(() => a2.view);
  expect(host.view.players).toHaveLength(1);
});

it('名前を入れない接続が増えても、司会は入れる', async () => {
  const { code, hostToken } = await create();
  const idle = Array.from({ length: 25 }, () => connect(code, null));
  await until(() => idle.every((c) => c.ws.readyState !== WebSocket.CONNECTING));
  const host = connect(code, { type: 'host', token: hostToken });
  await until(() => host.view);
  idle.forEach((c) => c.ws.close());
});

it('接続が閉じた知らせがなくても、生きている印が途切れたら切断とみなす', async () => {
  const { code, hostToken } = await create();
  const host = connect(code, { type: 'host', token: hostToken });
  const a = connect(code, { type: 'join', token: tok('a'), name: 'あ' });
  const b = connect(code, { type: 'join', token: tok('b'), name: 'い' });
  await until(() => host.view?.players.length === 2 && a.view && b.view);
  const ping = setInterval(() => a.ws.send('ping'), 5000);
  await new Promise((r) => setTimeout(r, 21_000));
  // メイン画面と同じように、繰り返し確かめる
  const check = setInterval(() => host.send({ type: 'check' }), 500);
  await until(() => host.view.players.find((p) => p.name === 'い').connected === false);
  clearInterval(check);
  expect(host.view.players.find((p) => p.name === 'あ').connected).toBe(true);
  clearInterval(ping);
}, 40_000);
