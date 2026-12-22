// 画面を実際に操作する通しの確認： node scripts/flow.mjs 出力先 http://localhost:19540（先に pnpm preview で公開用のビルドを動かしておく）
import assert from 'node:assert/strict';
import { launch } from './chrome.mjs';
const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:19540';
const chrome = await launch();
const text = (p, t) => p.until(`document.body.innerText.includes(${JSON.stringify(t)})`);
try {
  const host = await chrome.page(base);
  await text(host, 'メイン画面を作る');
  await host.click('メイン画面を作る');
  await text(host, 'お題');
  await host.click('ルームを作る');
  await text(host, 'お題を入れてください');
  await host.type('.form input', 'モノマネ対決');
  await host.click('ルームを作る');
  await host.until('/^\\/host\\/\\d{4}$/.test(location.pathname) && document.querySelector(".qr")');
  const code = (await host.eval('location.pathname')).slice(-4);

  // ルームを作った操作で、音も出せる状態になっている
  await host.until('document.querySelector(".controls") && ![...document.querySelectorAll("button")].some(b=>b.textContent==="音を出す")');

  const phones = [];
  for (const name of ['たろう', 'はなこ', 'けんた']) {
    const p = await chrome.page(phones.length === 0 ? base : `${base}/r/${code}`, 390, 844, 2);
    if (phones.length === 0) {
      await text(p, '参加する');
      await p.type('.code', code);
      await p.until('!document.querySelector(".primary").disabled');
      await p.shot(`${out}/flow-home.png`);
      await p.click('参加する');
    }
    await p.until('[...document.querySelectorAll("label")].some(l=>l.textContent.includes("名前"))');
    if (phones.length === 1) {
      await p.type('.form input', 'たろう');
      await p.until('!document.querySelector(".primary").disabled');
      await p.click('入る');
      await text(p, 'その名前は使われています');
    }
    await p.type('.form input', name);
    await p.until('!document.querySelector(".primary").disabled');
    await p.click('入る');
    await text(p, 'モノマネ対決');
    phones.push(p);
  }
  const enter = async (p, keys) => {
    for (const k of keys) await p.click(k);
    await p.until('!document.querySelector(".primary").disabled');
    await p.click('決定');
    await text(p, '決定しました');
  };
  await phones[0].click('9');
  await phones[0].shot(`${out}/flow-score.png`);
  await enter(phones[0], ['7']);
  await enter(phones[1], ['8', '8']);
  await text(host, '入力済み 2 / 3');
  assert.equal(await host.eval('[...document.querySelectorAll("button")].find(b=>b.textContent==="発表").disabled'), true);
  await host.shot(`${out}/flow-lobby.png`);
  await phones[1].click('変更する');
  await text(host, '入力済み 1 / 3');
  await enter(phones[1], ['C', '100']);
  await enter(phones[2], ['0']);
  await text(host, '入力済み 3 / 3');
  await phones[0].go(`${base}/r/${code}`); // 開き直しても同じ席と値に戻る
  await text(phones[0], '決定しました');
  await host.click('発表');
  await text(phones[0], 'メイン画面を見てください');
  await host.until('document.querySelectorAll(".card").length===3');
  // 題字は開発用の画面で正しくても、公開用のビルドでCSSが壊れることがあるので、ここで大きさと書体を見る
  await host.until('document.querySelector(".judge .lit")?.checkVisibility({ visibilityProperty: true })');
  assert.deepEqual(await host.eval('(()=>{const s=getComputedStyle(document.querySelector(".judge b"));return [s.fontSize,s.fontStyle,s.fontWeight,s.fontStretch,document.fonts.check(s.font,"JUDGE")]})()'), ['250px', 'italic', '900', '125%', true]);
  await host.shot(`${out}/flow-title.png`);
  await host.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="次のお題へ")', 40000);
  assert.deepEqual(await host.eval('[...document.querySelectorAll(".number,.total b")].map(e=>e.textContent)'), ['97', '100', '0', '197']);
  await host.shot(`${out}/flow-score-end.png`);
  await host.go(`${base}/host/${code}`); // 発表のあとに開き直すと、結果がすぐ出る
  await host.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="次のお題へ")', 5000);

  await host.click('次のお題へ');
  await host.click('選択肢');
  await host.type('.form input', '優勝はどっち？');
  await host.type('[aria-label=選択肢1]', 'チームA');
  await host.type('[aria-label=選択肢2]', 'チームB');
  await host.click('この内容で始める');
  for (const [i, pick] of [[0, 'チームA'], [1, 'チームB'], [2, 'チームB']]) {
    await text(phones[i], 'チームA');
    await phones[i].click(pick);
    if (i === 1) await phones[i].shot(`${out}/flow-choice.png`);
    await phones[i].click('決定');
  }
  await text(host, '入力済み 3 / 3');
  await host.shot(`${out}/flow-lobby2.png`);
  await host.click('発表');
  await host.until('document.querySelectorAll(".pillar").length===3');
  await host.until('[...document.querySelectorAll("button")].some(b=>b.textContent==="次のお題へ")', 40000);
  await host.shot(`${out}/flow-choice-end.png`);
  await host.click('同じお題でもう1回');
  await text(host, '入力済み 0 / 3');
  await phones[1].go('about:blank');
  await host.until('document.body.innerText.includes("切断中")', 35000);
  await host.eval('document.querySelector(".kick").click()');
  await host.until('document.querySelector(".kick.sure")');
  await host.shot(`${out}/flow-kick.png`);
  await host.eval('document.querySelector(".kick.sure").click()');
  await text(phones[0], 'ルームから外されました');
  await host.click('参加を締め切る');
  await text(host, '参加を受け付ける');
  const late = await chrome.page(`${base}/r/${code}`, 390, 844, 2);
  await late.until('document.querySelector(".form input")');
  await late.type('.form input', 'おそい');
  await late.until('!document.querySelector(".primary").disabled');
  await late.click('入る');
  await text(late, '参加は締め切られています');
  await host.go(base);
  await text(host, `前のメイン画面に戻る（${code}）`);
  assert.deepEqual(chrome.errors, []);
  console.log('ok', code);
} finally {
  await chrome.close();
}
