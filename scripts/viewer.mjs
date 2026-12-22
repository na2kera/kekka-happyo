// 参加者が発表画面を開いて発表を始める確認： node scripts/viewer.mjs 出力先 http://localhost:19540（先に pnpm preview で公開用のビルドを動かしておく）
import assert from 'node:assert/strict';
import { launch } from './chrome.mjs';
const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:19540';
const chrome = await launch();
const text = (p, t) => p.until(`document.body.innerText.includes(${JSON.stringify(t)})`);
const buttons = (p) => p.eval('[...document.querySelectorAll("button")].map(b=>b.textContent.trim())');
try {
  const room = await (await fetch(`${base}/api/rooms`, { method: 'POST', body: JSON.stringify({ mode: 'choice', title: '優勝は？', choices: ['A', 'B'] }) })).json();
  const host = await chrome.page(base);
  await text(host, '参加する');
  await host.eval(`localStorage.setItem('kekka.host.${room.code}', '${room.hostToken}');0`);
  await host.go(`${base}/host/${room.code}`);
  await host.until('document.querySelector(".qr")');

  // ルームに入っていない人がリンクを開くと、名前を入れる画面になる。入ると、同じリンクで発表画面が開く
  const phones = [];
  for (const [i, name] of ['たろう', 'はなこ'].entries()) {
    const p = await chrome.page(`${base}/host/${room.code}`, 390, 844, 2);
    await p.until(`location.pathname==='/r/${room.code}' && document.querySelector('.form input')`);
    await p.type('.form input', name);
    await p.until('!document.querySelector(".primary").disabled');
    await p.click('入る');
    await p.until('document.querySelector(".options")');
    assert.ok(!(await buttons(p)).includes('発表画面を開く'));
    await p.click('AB'[i]);
    await p.click('決定');
    await text(p, '発表画面を開く');
    phones.push(p);
  }
  const [a, b] = phones;
  await a.shot(`${out}/viewer-entry.png`);
  await a.click('発表画面を開く');
  await b.go(`${base}/host/${room.code}`);
  for (const p of phones) await p.until('document.querySelector(".qr") && [...document.images].every(i=>i.complete)');
  await a.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="発表"&&!b.disabled)');
  const seen = await buttons(a);
  for (const t of ['設定を変える', '参加を締め切る', '×']) assert.ok(!seen.includes(t), t);
  await a.shot(`${out}/viewer-lobby.png`);

  // 参加者が始めると、3つの画面で同時に始まる
  await a.click('発表');
  const pages = [host, a, b];
  await Promise.all(pages.map((p) => p.until('document.querySelectorAll(".pillar").length===2', 5000)));
  await Promise.all(pages.map((p) => p.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="もう一度見る")', 30000)));
  assert.deepEqual(await buttons(a), ['もう一度見る', '入力画面へ']);
  assert.ok((await buttons(host)).includes('次のお題へ'));
  await a.shot(`${out}/viewer-end.png`);

  // 次の回になると参加者の画面も入力待ちに戻り、入力画面へ移れる
  await host.click('同じお題でもう1回');
  await text(a, '入力済み 0 / 2');
  await a.click('入力画面へ');
  await a.until('document.querySelector(".options")');
  // 外された人は、発表画面からも出る
  await host.eval('document.querySelectorAll(".kick")[1].click()');
  await host.until('document.querySelector(".kick.sure")');
  await host.eval('document.querySelector(".kick.sure").click()');
  await text(b, 'ルームから外されました');
  assert.deepEqual(chrome.errors, []);
  console.log('viewer ok', room.code);
} finally {
  await chrome.close();
}
process.exit();
