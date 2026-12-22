// 演出の決まった秒の場面を撮る： node scripts/shots.mjs 出力先 score 9 1.5 4 6.2 …（choice は人数のあとに選択肢の数 9x3）
import { launch, sleep } from './chrome.mjs';
const [out, kind, size, ...times] = process.argv.slice(2);
const [n, k = 3] = size.split('x');
const chrome = await launch();
const page = await chrome.page(`http://localhost:${process.env.PORT ?? 19520}/dev/${kind}?n=${n}&k=${k}&t=0`);
await page.until('window.tl && document.fonts.status==="loaded" && [...document.images].every(i=>i.complete)');
await page.eval('document.fonts.ready');
if (times.length === 0) console.log('duration', await page.eval('tl.duration()'));
for (const t of times) {
  await page.eval(`tl.pause(${t});0`);
  await sleep(120);
  await page.shot(`${out}/${kind}-${size}-${t.padStart(5, '0')}.jpg`, 88);
}
if (chrome.errors.length) console.log('errors', [...new Set(chrome.errors)]);
await chrome.close();
