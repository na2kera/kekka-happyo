import { expect, it } from 'vitest';
import { serve, tok, until } from './server.mjs';

const { create, connect } = serve(19522);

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
