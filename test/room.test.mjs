// 開発サーバーを立て、本物の WebSocket で通しに確かめる。
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, expect, it } from 'vitest';

const PORT = 19521;
const BASE = `http://127.0.0.1:${PORT}`;
const tok = (c) => c.repeat(48);
let server;

beforeAll(async () => {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 150; i++) {
    if (await fetch(`${BASE}/api/rooms/0000`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});
afterAll(() => server.kill());

async function create(config = { mode: 'score', title: 'お題' }) {
  const r = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify(config) });
  expect(r.status).toBe(201);
  return r.json();
}
function connect(code, first) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${code}/ws`);
  const c = { ws, view: null, errors: [], raw: '', closed: null, send: (m) => ws.send(JSON.stringify(m)) };
  ws.onopen = () => first && c.send(first);
  ws.onmessage = (e) => {
    c.raw += e.data;
    const m = JSON.parse(e.data);
    if (m.type === 'state') c.view = m.view;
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
  expect(host.raw + b.raw).not.toContain('87');
  b.send({ type: 'submit', round: 1, value: 0 });
  await until(() => host.view.canReveal);
  host.send({ type: 'reveal', round: 1 });
  await until(() => host.view.results);
  expect(host.view.results.map((r) => [r.name, r.value])).toEqual([['あ', 87], ['い', 0]]);
  await until(() => b.view.phase === 'reveal');
  expect(b.raw).not.toContain('87');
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
  const taken = (await create()).code;
  const free = String((Number(taken) + 1) % 10000).padStart(4, '0');
  const x = connect(free, null);
  await until(() => x.closed === 4004);
  expect((await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}' })).status).toBe(400);
  expect((await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}', headers: { Origin: 'https://example.com' } })).status).toBe(403);
});
