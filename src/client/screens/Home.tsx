import { useEffect, useState, type FormEvent } from 'react';
import type { Config, CreateRoomResponse } from '../../shared/protocol.ts';
import { go } from '../lib/router.ts';
import { read, write } from '../lib/storage.ts';
import { unlockSound } from '../reveal/sound.ts';
import { ConfigForm } from './ConfigForm.tsx';

const BUSY = 'アクセスが集中しています。1分ほど待って、もう一度お試しください';

export function Home({ create }: { create: boolean }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // メイン画面を閉じてしまっても、作った端末なら戻れるようにする
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const code = read('lastHost');
    if (code === null) return;
    fetch(`/api/rooms/${code}`)
      .then((r) => r.json())
      .then((r: { exists?: boolean }) => r.exists && setLast(code))
      .catch(() => {});
  }, []);

  const make = async (config: Config) => {
    // 参加者が発表を始めても、このあとのメイン画面で音が鳴るようにしておく
    unlockSound();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify(config) });
      if (res.status === 429) {
        setError(BUSY);
        return setBusy(false);
      }
      if (!res.ok) throw new Error(String(res.status));
      const room = (await res.json()) as CreateRoomResponse;
      write(`host.${room.code}`, room.hostToken);
      write('lastHost', room.code);
      go(`/host/${room.code}`);
    } catch {
      setError('ルームを作れませんでした。通信を確かめて、もう一度お試しください');
      setBusy(false);
    }
  };

  const enter = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/rooms/${code}`);
      const { exists } = (await res.json()) as { exists?: boolean };
      if (exists) return go(`/r/${code}`);
      setError(res.status === 429 ? BUSY : res.ok ? 'そのコードのルームは見つかりません' : '通信できませんでした');
    } catch {
      setError('通信できませんでした');
    }
    setBusy(false);
  };

  return (
    <main className="page">
      <h1>結果発表</h1>
      {create ? (
        <ConfigForm submitLabel="ルームを作る" sending={busy} onSubmit={make} onCancel={() => go('/')} />
      ) : (
        <>
          <form className="form" onSubmit={enter}>
            <label>
              ルームコード
              <input className="code" inputMode="numeric" autoComplete="off" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.normalize('NFKC').replace(/\D/g, ''))} placeholder="0000" />
            </label>
            <button className="primary" disabled={busy || code.length !== 4}>参加する</button>
          </form>
          <button className="secondary" onClick={() => go('/new')}>メイン画面を作る</button>
          {last && <button className="plain" onClick={() => (unlockSound(), go(`/host/${last}`))}>前のメイン画面に戻る（{last}）</button>}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
