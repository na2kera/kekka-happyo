import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import { LIMITS, type HostView } from '../../shared/protocol.ts';
import { go } from '../lib/router.ts';
import { read } from '../lib/storage.ts';
import { ENDED_TEXT, ERROR_TEXT } from '../lib/text.ts';
import { useRoom } from '../lib/useRoom.ts';
import { ChoiceReveal } from '../reveal/ChoiceReveal.tsx';
import { Plate, ScoreReveal } from '../reveal/ScoreReveal.tsx';
import { unlockSound } from '../reveal/sound.ts';
import { slotLayout, Stage } from '../reveal/Stage.tsx';
import { ConfigForm } from './ConfigForm.tsx';

// 発表が始まってから読み込むと間に合わないので、先に読んでおく
for (const n of ['card-front', 'card-back', 'slot', 'banner', 'total-front', 'total-back', 'pillar', 'frame', 'frame-blue']) new Image().src = `/stage/${n}.webp`;

export default function Host({ code }: { code: string }) {
  const [token] = useState(() => read(`host.${code}`) ?? '0'.repeat(48));
  const { view, online, ended, error, send } = useRoom<HostView>(code, () => ({ type: 'host', token }));
  const [editing, setEditing] = useState(false);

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
      <Show key={view.round} view={view} onReveal={() => send({ type: 'reveal', round: view.round })} onKick={(id) => send({ type: 'kick', id })} onNext={next} onEdit={() => setEditing(true)} />
      {(!online || error) && <div className="controls" style={{ top: 14, bottom: 'auto' }}><span className="error" role="alert">{online ? ERROR_TEXT[error!.code] : 'つなぎ直しています…'}</span></div>}
      {editing && (
        <div className="sheet">
          <div>
            <ConfigForm
              initial={view.config}
              submitLabel="この内容で始める"
              onCancel={() => setEditing(false)}
              onSubmit={(config) => {
                send({ type: 'next', round: view.round, config });
                setEditing(false);
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

type ShowProps = { view: HostView; onReveal: () => void; onKick: (id: string) => void; onNext: () => void; onEdit: () => void };

/** 1回ぶんの表示（入力待ち → 発表）。 */
function Show({ view, onReveal, onKick, onNext, onEdit }: ShowProps) {
  // 発表中に開き直したときは、演出を飛ばして結果を出す
  const [instant, setInstant] = useState(view.results !== null);
  const [take, setTake] = useState(0);
  const [finished, setFinished] = useState(instant);
  const onDone = useCallback(() => setFinished(true), []);
  const { config, results } = view;

  if (results === null) return <Lobby view={view} onReveal={() => (unlockSound(), onReveal())} onKick={onKick} onEdit={onEdit} />;
  const props = { title: config.title, results, instant, onDone };
  return (
    <>
      {config.mode === 'score' ? <ScoreReveal key={take} {...props} /> : <ChoiceReveal key={take} {...props} choices={config.choices} />}
      {finished && (
        <div className="controls">
          <button className="secondary" onClick={() => { unlockSound(); setInstant(false); setFinished(false); setTake(take + 1); }}>もう一度見る</button>
          <button className="primary" onClick={onNext}>次の回へ</button>
          <button className="secondary" onClick={onEdit}>設定を変える</button>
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

function Lobby({ view, onReveal, onKick, onEdit }: Omit<ShowProps, 'onNext'>) {
  const [heat] = useState({ value: 0.2 });
  const { players, config, code } = view;
  const L = slotLayout(Math.max(players.length, 1));
  const ready = players.filter((p) => p.submitted).length;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (view.canReveal) button.current?.focus();
  }, [view.canReveal]);

  return (
    <>
      <Stage kind={config.mode === 'score' ? 'fire' : 'night'} title={config.title} heat={heat}>
        <div className="layer">
          <div className="lobby">
            <Qr text={`${location.origin}/r/${code}`} />
            <dl>
              <dt>ルームコード</dt>
              <dd>{code}</dd>
              <dd className="url">{location.host}</dd>
            </dl>
          </div>
          {players.map((p, i) => (
            <div key={p.id} className={p.submitted ? 'seat' : 'seat waiting'} style={{ left: L.x(i), top: L.plateY - L.width * 0.33, width: L.width }}>
              <img src="/stage/slot.webp" alt="" width="100%" />
              <div style={{ position: 'absolute', left: '50%', top: `calc(50% + ${L.width * 0.33}px)`, transform: `translate(-50%, -50%) scale(${L.width / 340})` }}>
                <Plate name={p.name} />
              </div>
              <button className="kick" onClick={() => onKick(p.id)} aria-label={`${p.name}を外す`}>外す</button>
            </div>
          ))}
        </div>
      </Stage>
      <div className="controls">
        <button className="secondary" onClick={onEdit}>設定を変える</button>
        <span aria-live="polite">{players.length < LIMITS.minPlayers ? `${LIMITS.minPlayers}人から始められます` : `入力済み ${ready} / ${players.length}`}</span>
        <button ref={button} className="primary" disabled={!view.canReveal} onClick={onReveal}>発表</button>
        <button className="secondary" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>全画面</button>
      </div>
    </>
  );
}
