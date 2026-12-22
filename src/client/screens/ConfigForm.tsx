import { useState, type FormEvent } from 'react';
import { LIMITS, parseConfig, type Config } from '../../shared/protocol.ts';

type Props = { initial?: Config; submitLabel: string; note?: string | undefined; busy?: boolean; sending?: boolean; onSubmit: (c: Config) => void; onCancel: () => void };

export function ConfigForm({ initial, submitLabel, note, busy = false, sending = false, onSubmit, onCancel }: Props) {
  const [mode, setMode] = useState<Config['mode']>(initial?.mode ?? 'score');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [choices, setChoices] = useState(initial?.mode === 'choice' ? initial.choices : ['', '']);
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const config = parseConfig(mode === 'score' ? { mode, title } : { mode, title, choices: choices.filter((c) => c.trim() !== '') });
    if (config !== null) return onSubmit(config);
    setError(title.trim() === '' ? 'お題を入れてください' : '選択肢は、違う名前で2つ以上入れてください');
  };

  return (
    <form className="form" inert={sending} onSubmit={submit}>
      <div className="modes" role="radiogroup" aria-label="発表のしかた">
        {(['score', 'choice'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
            {m === 'score' ? '得点' : '選択肢'}
          </button>
        ))}
      </div>
      <label>
        お題
        <input value={title} maxLength={LIMITS.titleLength} onChange={(e) => setTitle(e.target.value)} placeholder={mode === 'score' ? 'たろうのモノマネ' : '優勝はどっち？'} />
      </label>
      {mode === 'choice' && (
        <fieldset>
          <legend>選択肢</legend>
          {choices.map((c, i) => (
            <div className="choice-row" key={i}>
              <input aria-label={`選択肢${i + 1}`} value={c} maxLength={LIMITS.choiceLength} onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))} />
              {choices.length > LIMITS.minChoices && (
                <button type="button" className="plain" aria-label={`選択肢${i + 1}を消す`} onClick={() => setChoices(choices.filter((_, j) => j !== i))}>
                  ×
                </button>
              )}
            </div>
          ))}
          {choices.length < LIMITS.maxChoices && (
            <button type="button" className="plain" onClick={() => setChoices([...choices, ''])}>
              ＋ 選択肢を足す
            </button>
          )}
        </fieldset>
      )}
      {note && <p className="note">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy || sending}>{submitLabel}</button>
      <button type="button" className="plain" onClick={onCancel}>戻る</button>
    </form>
  );
}
