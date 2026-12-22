import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { LIMITS, type PlayerView } from '../../shared/protocol.ts';
import { go } from '../lib/router.ts';
import { forget, playerToken, read, write } from '../lib/storage.ts';
import { CHOICE_COLORS, ENDED_TEXT, ERROR_TEXT } from '../lib/text.ts';
import { useRoom } from '../lib/useRoom.ts';
import { unlockSound } from '../reveal/sound.ts';
import { Invite } from './Invite.tsx';

export function Player({ code }: { code: string }) {
  const [token] = useState(playerToken);
  const [known, setKnown] = useState(() => read(`joined.${code}`) !== null);
  const [name, setName] = useState(() => read('name') ?? '');
  /** 「入る」を押した名前。決まるまでは、ルームにつながない。 */
  const [joining, setJoining] = useState<string | null>(null);
  /** 「入る」の返事を待っている。 */
  const [asked, setAsked] = useState(false);
  const { view, ready, ended, error, send } = useRoom<PlayerView>(code, () => (known ? { type: 'rejoin', token } : { type: 'join', token, name: joining ?? '' }), known || joining !== null);

  useEffect(() => {
    if (view !== null) {
      write(`joined.${code}`, '1');
      setKnown(true);
      setJoining(null);
    }
  }, [view, code]);
  useEffect(() => {
    setAsked(false);
    // 断られたら接続を手放す（つなぎ直したときに、押していないのに入ってしまわないように）
    if (error !== null) setJoining(null);
  }, [view, error]);
  useEffect(() => {
    if (ended === 'kicked' || ended === 'noRoom' || error?.code === 'unknownPlayer') {
      forget(`joined.${code}`);
      setKnown(false);
    }
  }, [ended, error, code]);

  if (ended !== null)
    return (
      <main className="page">
        <p>{ENDED_TEXT[ended]}</p>
        {ended === 'replaced' ? <button className="secondary" onClick={() => location.reload()}>こちらで続ける</button> : <button className="secondary" onClick={() => go('/')}>最初に戻る</button>}
      </main>
    );

  if (view === null) {
    if (known) return <main className="page"><p>つないでいます…</p></main>;
    const join = (e: FormEvent) => {
      e.preventDefault();
      write('name', name.trim());
      setJoining(name);
      setAsked(true);
    };
    return (
      <main className="page">
        <p className="room-code">{code}</p>
        <form className="form" onSubmit={join}>
          <label>
            名前
            <input value={name} maxLength={LIMITS.nameLength} onChange={(e) => setName(e.target.value)} autoComplete="nickname" autoFocus />
          </label>
          <button className="primary" disabled={asked || name.trim() === ''}>{asked ? 'つないでいます…' : '入る'}</button>
        </form>
        {error && !asked && <p className="error" role="alert">{ERROR_TEXT[error.code]}</p>}
      </main>
    );
  }

  return (
    <main className="page player">
      <header>
        <span>{view.me.name}</span>
        {!ready && <span className="error">つなぎ直しています…</span>}
      </header>
      <h2>{view.config.title}</h2>
      {view.phase === 'reveal' ? (
        <p className="big">{view.inResults ? 'メイン画面を見てください' : '次の回から参加できます'}</p>
      ) : (
        <Entry key={view.round} view={view} online={ready} onSubmit={(value) => send({ type: 'submit', round: view.round, value })} onEdit={() => send({ type: 'withdraw', round: view.round })} />
      )}
      {(view.phase === 'reveal' || view.me.value !== null) && <button className="secondary" onClick={() => (unlockSound(), go(`/host/${code}`))}>発表画面を開く</button>}
      {!view.locked && <Invite code={code} title={view.config.title} />}
      {error && <p className="error" role="alert">{ERROR_TEXT[error.code]}</p>}
    </main>
  );
}

function Entry({ view, online, onSubmit, onEdit }: { view: PlayerView; online: boolean; onSubmit: (v: number) => void; onEdit: () => void }) {
  const { config, me } = view;
  const [draft, setDraft] = useState<number | null>(me.value);
  const shown = me.value ?? draft;
  const locked = me.value !== null;

  const digit = (d: number) => {
    const n = (draft ?? 0) * 10 + d;
    if (n <= LIMITS.maxScore) setDraft(n);
  };

  return (
    <>
      {config.mode === 'score' ? (
        <>
          <output className={locked ? 'score locked' : 'score'}>{shown ?? '–'}</output>
          {!locked && (
            <div className="keypad">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <button key={d} onClick={() => digit(d)}>{d}</button>)}
              <button onClick={() => setDraft(null)} aria-label="消す">C</button>
              <button onClick={() => digit(0)}>0</button>
              <button onClick={() => setDraft(LIMITS.maxScore)}>100</button>
            </div>
          )}
        </>
      ) : (
        <div className="options" role="radiogroup" aria-label={config.title}>
          {config.choices.map((c, i) => (
            <button key={i} role="radio" aria-checked={shown === i} disabled={locked} style={{ '--face': CHOICE_COLORS[i]!.face } as CSSProperties} onClick={() => setDraft(i)}>
              {c}
            </button>
          ))}
        </div>
      )}
      {locked ? (
        <>
          <p className="big">決定しました</p>
          <button className="secondary" disabled={!online} onClick={() => { setDraft(me.value); onEdit(); }}>変更する</button>
        </>
      ) : (
        <button className="primary" disabled={!online || draft === null} onClick={() => draft !== null && onSubmit(draft)}>決定</button>
      )}
    </>
  );
}
