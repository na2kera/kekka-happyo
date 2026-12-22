import { expect, it } from 'vitest';
import { serve, tok, until } from './server.mjs';

const { BASE, create, connect } = serve(19521);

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

it('ルームに入っている人は発表画面を開いて見られる。発表を始めるなどの操作はできず、入っていない人は開けない', async () => {
  const { code, hostToken } = await create();
  const host = connect(code, { type: 'host', token: hostToken });
  const a = connect(code, { type: 'join', token: tok('a'), name: 'あ' });
  await until(() => a.view); // 並び順を決めるため、1人ずつ入る
  const b = connect(code, { type: 'join', token: tok('b'), name: 'い' });
  await until(() => host.view?.players.length === 2 && a.view && b.view);
  const outsider = connect(code, { type: 'watch', token: tok('z') });
  await until(() => outsider.errors.includes('unknownPlayer'));
  a.send({ type: 'submit', round: 1, value: 10 });
  b.send({ type: 'submit', round: 1, value: 20 });
  await until(() => host.view.canReveal);
  a.send({ type: 'reveal', round: 1 }); // 入力画面からは始められない
  await until(() => a.errors.includes('notAllowed'));

  const va = connect(code, { type: 'watch', token: tok('a') });
  const vb = connect(code, { type: 'watch', token: tok('b') });
  await until(() => va.view && vb.view);
  expect(va.view).toMatchObject({ role: 'host', canManage: false, results: null });
  expect(host.view.canManage).toBe(true);
  expect(JSON.stringify(va.views)).not.toContain('value');
  const seen = host.views.length;
  a.ws.close(); // 入力画面を閉じても、発表画面を開いていれば切断とみなさない
  await until(() => host.views.length > seen);
  for (const m of [{ type: 'reveal', round: 1 }, { type: 'next', round: 1 }, { type: 'lock', locked: true }, { type: 'kick', id: host.view.players.find((p) => p.name === 'い').id }, { type: 'host', token: hostToken }]) va.send(m);
  await until(() => va.errors.length === 5);
  expect(va.errors.every((e) => e === 'notAllowed')).toBe(true);
  expect(host.view.players.map((p) => p.connected)).toEqual([true, true]);
  expect(host.view.results).toBe(null);

  // 作った端末で始めると、開いている全員の画面で始まる
  host.send({ type: 'reveal', round: 1 });
  await until(() => [host, va, vb].every((c) => c.view.results?.length === 2));
  expect(vb.errors).toEqual([]);
  host.send({ type: 'kick', id: host.view.players.find((p) => p.name === 'い').id });
  await until(() => vb.closed === 4002);
});
