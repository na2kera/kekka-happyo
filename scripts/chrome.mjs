// 確認用：ヘッドレスの Chrome を動かす小さな道具（追加の依存なし）。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'kekka-chrome-'));
  const child = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // 途中で落ちても Chrome を残さない
  process.on('exit', () => child.kill('SIGKILL'));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(1));
  const url = await new Promise((ok) => {
    let log = '';
    child.stderr.on('data', (d) => {
      const m = /ws:\/\/\S+/.exec((log += d));
      if (m) ok(m[0]);
    });
  });
  const ws = new WebSocket(url);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => (waiting.set(++id, { ok, no }), ws.send(JSON.stringify({ id, method, params, sessionId }))));
  return {
    errors,
    async page(address, width = 1920, height = 1080, scale = 1) {
      const { browserContextId } = await call('Target.createBrowserContext');
      const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => call(m, p, sessionId);
      await s('Runtime.enable');
      await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 600 });
      const page = {
        go: (u) => s('Page.navigate', { url: u }),
        async eval(code) {
          const r = await s('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
          return r.result.value;
        },
        async until(code, ms = 15000) {
          for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await page.eval(`!!(${code})`).catch(() => false)) return;
          throw new Error(`timeout: ${code}`);
        },
        async shot(file, quality) {
          const { data } = await s('Page.captureScreenshot', quality ? { format: 'jpeg', quality } : { format: 'png' });
          writeFileSync(file, Buffer.from(data, 'base64'));
        },
        click: (text) => page.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled);if(!b)throw new Error('no button: '+${JSON.stringify(text)});b.click()})()`),
        type: (selector, text) => page.eval(`(()=>{const i=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(text)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`),
      };
      await page.go(address);
      return page;
    },
    async close() {
      child.kill();
      await new Promise((ok) => child.on('exit', ok));
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
