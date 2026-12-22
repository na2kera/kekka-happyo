// 参加者が招待リンクで入り、発表画面を開いて見る確認： node scripts/viewer.mjs 出力先 http://localhost:19540（先に pnpm preview で公開用のビルドを動かしておく）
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
  // 招待リンク：スマホは共有の画面、パソコンはコピー。渡るのは、開くと名前を入れる画面になるリンク
  const link = `${base}/r/${room.code}`;
  await a.eval('Object.defineProperty(navigator,"share",{configurable:true,value:async(d)=>{window.__shared=d.url}});const m=matchMedia;window.matchMedia=(q)=>q==="(pointer: coarse)"?{matches:true}:m.call(window,q);0');
  await a.click('招待リンク');
  await a.until('window.__shared');
  assert.equal(await a.eval('window.__shared'), link);
  await host.eval('Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async(t)=>{window.__copied=t}}});0');
  await host.click('招待リンク');
  await text(host, 'コピーしました');
  assert.equal(await host.eval('window.__copied'), link);
  await host.shot(`${out}/viewer-host.png`);
  // どちらもできない環境では、リンクを見せる
  await a.eval('Object.defineProperty(navigator,"share",{configurable:true,value:async()=>{throw new DOMException("x","NotAllowedError")}});Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async()=>{throw new Error("x")}}});0');
  await a.click('招待リンク');
  await a.until('document.querySelector("dialog").open');
  assert.equal(await a.eval('document.querySelector("dialog input").value'), link);
  await a.click('コピー');
  assert.equal(await a.eval('document.querySelector("dialog").open'), true);
  await a.shot(`${out}/viewer-invite.png`);
  await a.click('閉じる');
  await host.click('参加を締め切る');
  await host.until('![...document.querySelectorAll("button")].some(b=>/招待リンク|コピー/.test(b.textContent))');
  await a.until('![...document.querySelectorAll("button")].some(b=>b.textContent==="招待リンク")');
  await host.click('参加を受け付ける');
  await a.click('発表画面を開く');
  // 前に同じコードのルームを作った鍵が残っていても、参加者として開ける
  await b.eval(`localStorage.setItem('kekka.host.${room.code}', '${'0'.repeat(48)}');0`);
  await b.go(`${base}/host/${room.code}`);
  await b.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="音を出す")');
  await b.click('音を出す');
  await b.until('![...document.querySelectorAll("button")].some(b=>b.textContent==="音を出す")');
  assert.equal(await b.eval(`localStorage.getItem('kekka.host.${room.code}')`), null);
  for (const p of phones) await p.until('document.querySelector(".qr") && [...document.images].every(i=>i.complete)');
  const seen = await buttons(a);
  for (const t of ['発表', '設定を変える', '参加を締め切る', '×']) assert.ok(!seen.includes(t), t);
  await a.shot(`${out}/viewer-lobby.png`);

  // 作った端末で始めると、3つの画面で同時に始まる
  await host.click('発表');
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
