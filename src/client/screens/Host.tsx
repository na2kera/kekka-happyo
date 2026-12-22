import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { encode } from 'uqr';
import { LIMITS, type ClientMessage, type HostView } from '../../shared/protocol.ts';
import { go } from '../lib/router.ts';
import { forget, playerToken, read } from '../lib/storage.ts';
import { ENDED_TEXT, ERROR_TEXT } from '../lib/text.ts';
import { useRoom } from '../lib/useRoom.ts';
import { ChoiceReveal } from '../reveal/ChoiceReveal.tsx';
import { Plate, PLATE, ScoreReveal } from '../reveal/ScoreReveal.tsx';
import { onSoundChange, soundOn, unlockSound } from '../reveal/sound.ts';
import { slotLayout, Stage } from '../reveal/Stage.tsx';
import { ConfigForm } from './ConfigForm.tsx';
import { Invite } from './Invite.tsx';

// 発表が始まってから読み込むと間に合わないので、先に読んでおく
for (const n of ['card-front', 'card-back', 'slot', 'banner', 'total-front', 'total-back', 'pillar', 'frame', 'frame-blue']) new Image().src = `/stage/${n}.webp`;

/** 作った端末なら進行役として、ルームに入っている人なら見る人として開く。どちらでもなければ null。 */
function helloFor(code: string): ClientMessage | null {
  const token = read(`host.${code}`);
  if (token !== null) return { type: 'host', token };
  return read(`joined.${code}`) !== null ? { type: 'watch', token: playerToken() } : null;
}

export default function Host({ code }: { code: string }) {
  const [attempt, setAttempt] = useState(0);
  // 前に作ったルームの鍵が残っていて断られたら、鍵を捨てて参加者として開き直す（コードは使い回される）
  const onStale = useCallback(() => {
    forget(`host.${code}`);
    if (read('lastHost') === code) forget('lastHost');
    setAttempt((n) => n + 1);
  }, [code]);
  return <Main key={attempt} code={code} onStale={onStale} />;
}

function Main({ code, onStale }: { code: string; onStale: () => void }) {
  const [hello] = useState(() => helloFor(code));
  const { view, ready, ended, error, send } = useRoom<HostView>(code, () => hello!, hello !== null);
  // まだルームに入っていない人は、名前を入れる画面へ
  const outside = hello === null || (error?.code === 'unknownPlayer' && view === null);
  useEffect(() => {
    if (!outside) return;
    forget(`joined.${code}`);
    go(`/r/${code}`, true);
  }, [outside, code]);
  // リンクから直接開いたときは、画面のどこかに触れると音が出るようになる
  useEffect(() => {
    window.addEventListener('click', unlockSound);
    return () => window.removeEventListener('click', unlockSound);
  }, []);
  /** 設定の画面。change = いまの回をやり直す、new = 次のお題 */
  const [editing, setEditing] = useState<'change' | 'new' | null>(null);
  const round = view?.round;
  // 新しい回になったのを確かめてから、設定の画面を閉じる
  useEffect(() => setEditing(null), [round]);
  /** 設定を送って、返事を待っている（その間に書き換えても届かないので、触れないようにする）。 */
  const [sending, setSending] = useState(false);
  useEffect(() => setSending(false), [round, error, ready]);
  // 期限が切れたルームの印は消す（最初の画面の「戻る」からも外れる）
  useEffect(() => {
    if (ended === 'kicked' || ended === 'noRoom') forget(`joined.${code}`);
    if (ended === 'badHost') onStale();
    if (ended !== 'noRoom') return;
    forget(`host.${code}`);
    if (read('lastHost') === code) forget('lastHost');
  }, [ended, code, onStale]);

  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => send({ type: 'check' }), 8000);
    return () => clearInterval(timer);
  }, [ready, send]);

  if (ended !== null || view === null)
    return (
      <main className="page">
        <p>{ended === null ? 'つないでいます…' : ENDED_TEXT[ended]}</p>
        {ended === 'replaced' && <button className="secondary" onClick={() => location.reload()}>こちらで続ける</button>}
        {ended !== null && <button className="secondary" onClick={() => go('/')}>最初に戻る</button>}
      </main>
    );

  const next = () => send({ type: 'next', round: view.round });
  return (
    <>
      <div inert={editing !== null}>
      <Show key={view.round} view={view} ready={ready} onLock={() => send({ type: 'lock', locked: !view.locked })} onReveal={() => send({ type: 'reveal', round: view.round })} onKick={(id) => send({ type: 'kick', id })} onNext={next} onEdit={setEditing} />
      </div>
      {(!ready || error) && <div className="controls" style={{ top: 14, bottom: 'auto' }}><span className="error" role="alert">{ready ? ERROR_TEXT[error!.code] : 'つなぎ直しています…'}</span></div>}
      {editing && (
        <div className="sheet">
          <div>
            <ConfigForm
              initial={editing === 'new' ? { ...view.config, title: '' } : view.config}
              note={editing === 'change' && view.players.some((p) => p.submitted) ? 'いま入力済みの内容は消えます' : undefined}
              submitLabel="この内容で始める"
              busy={!ready}
              sending={sending}
              onCancel={() => setEditing(null)}
              onSubmit={(config) => {
                setSending(true);
                send({ type: 'next', round: view.round, config });
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

type ShowProps = { view: HostView; ready: boolean; onLock: () => void; onReveal: () => void; onKick: (id: string) => void; onNext: () => void; onEdit: (kind: 'change' | 'new') => void };

/** 1回ぶんの表示（入力待ち → 発表）。 */
function Show({ view, ready, onLock, onReveal, onKick, onNext, onEdit }: ShowProps) {
  // 発表中に開き直したときは、演出を飛ばして結果を出す
  const [instant, setInstant] = useState(view.results !== null);
  const [take, setTake] = useState(0);
  const [finished, setFinished] = useState(instant);
  const onDone = useCallback(() => setFinished(true), []);
  const { config, results } = view;

  if (results === null) return <Lobby view={view} ready={ready} onLock={onLock} onReveal={() => (unlockSound(), onReveal())} onKick={onKick} onEdit={onEdit} />;
  const props = { title: config.title, results, instant, onDone };
  return (
    <>
      {config.mode === 'score' ? <ScoreReveal key={take} {...props} /> : <ChoiceReveal key={take} {...props} choices={config.choices} />}
      {finished && (
        <div className="controls">
          <button className="secondary" onClick={() => { unlockSound(); setInstant(false); setFinished(false); setTake(take + 1); }}>もう一度見る</button>
          {view.canManage ? (
            <>
              <button className="primary" onClick={() => onEdit('new')}>次のお題へ</button>
              <button className="secondary" disabled={!ready} onClick={onNext}>同じお題でもう1回</button>
            </>
          ) : (
            <button className="secondary" onClick={() => go(`/r/${view.code}`)}>入力画面へ</button>
          )}
        </div>
      )}
    </>
  );
}

function Qr({ text }: { text: string }) {
  const { data, size } = useMemo(() => encode(text, { ecc: 'M', border: 0 }), [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="参加用のQRコード">
      <path d={data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')} fill="#000" />
    </svg>
  );
}

function Lobby({ view, ready, onLock, onReveal, onKick, onEdit }: Omit<ShowProps, 'onNext'>) {
  const [light] = useState({ value: 0.2 });
  const { players, config, code } = view;
  const L = slotLayout(Math.max(players.length, 1));
  const entered = players.filter((p) => p.submitted).length;
  const waiting = players.filter((p) => !p.submitted).map((p) => p.name);
  const sound = useSyncExternalStore(onSoundChange, soundOn);
  /** 「外す」を1度押した人。もう1度押すと外れる。 */
  const [sure, setSure] = useState<string | null>(null);

  return (
    <>
      <Stage kind={config.mode === 'score' ? 'fire' : 'night'} title={config.title} light={light}>
        <div className="layer">
          {/* 題字の書体を先に読み込んでおく。発表が始まってから届くと、途中で字の形が変わる */}
          <span aria-hidden style={{ visibility: 'hidden', font: 'italic 900 10px Archivo' }}>JUDGE</span>
          <div className="lobby">
            <Qr text={`${location.origin}/r/${code}`} />
            <dl>
              <dt>ルームコード</dt>
              <dd>{code}</dd>
              <dd className="url">{location.host}</dd>
              <p>QRを読むか、上のアドレスを開いてコードを入れてください</p>
            </dl>
          </div>
          {players.map((p, i) => (
            <div key={p.id} className={p.submitted ? 'seat' : 'seat waiting'} style={{ left: L.x(i), top: L.slotY, width: L.width }}>
              <img src="/stage/slot.webp" alt="" width="100%" />
              <div style={{ position: 'absolute', left: '50%', top: `calc(50% + ${L.plateY - L.slotY}px)`, transform: `translate(-50%, -50%) scale(${L.width / PLATE})` }}>
                <Plate name={p.name} />
              </div>
              {!p.connected && !p.submitted && <span className="away">切断中</span>}
              {view.canManage && (
                <button className={sure === p.id ? 'kick sure' : 'kick'} disabled={!ready} onClick={() => (sure === p.id ? onKick(p.id) : setSure(p.id))} onBlur={() => setSure(null)} aria-label={`${p.name}を外す`}>
                  {sure === p.id ? '外す？' : '×'}
                </button>
              )}
            </div>
          ))}
        </div>
      </Stage>
      <div className="controls">
        {view.canManage ? <button className="secondary" onClick={() => onEdit('change')}>設定を変える</button> : <button className="secondary" onClick={() => go(`/r/${code}`)}>入力画面へ</button>}
        <span aria-live="polite">{players.length < LIMITS.minPlayers ? `${LIMITS.minPlayers}人から始められます` : `入力済み ${entered} / ${players.length}${waiting.length > 0 && waiting.length <= 3 ? `（あと ${waiting.join('、')}）` : ''}`}</span>
        {view.canManage && <button className="primary" disabled={!ready || !view.canReveal} onClick={onReveal}>発表</button>}
        {!view.locked && <Invite code={code} title={config.title} />}
        {view.canManage && <button className="secondary" disabled={!ready} aria-pressed={view.locked} onClick={onLock}>{view.locked ? '参加を受け付ける' : '参加を締め切る'}</button>}
        {!sound && <button className="secondary" onClick={unlockSound}>音を出す</button>}
        {document.fullscreenEnabled && (
          <button className="secondary" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>全画面</button>
        )}
      </div>
    </>
  );
}
