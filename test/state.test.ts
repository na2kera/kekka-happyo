import { describe, expect, it } from 'vitest';
import { parseConfig, type Config } from '../src/shared/protocol.ts';
import { canReveal, hostView, join, kick, newRoom, next, parseMessage, playerView, reveal, setValue, type Outcome, type RoomState } from '../src/worker/state.ts';

const score: Config = { mode: 'score', title: 'お題' };
const choice: Config = { mode: 'choice', title: 'お題', choices: ['A', 'B'] };
const must = (o: Outcome): RoomState => {
  if (!o.ok) throw new Error(o.error);
  return o.state;
};
const withPlayers = (n: number, config = score) => {
  let s = newRoom('0001', 'h', config);
  for (let i = 0; i < n; i++) s = must(join(s, `p${i}`, `t${i}`, `人${i}`));
  return s;
};

describe('参加', () => {
  it('締め切り後は断る。前からいる人は戻れる', () => {
    const s = { ...withPlayers(2), locked: true };
    expect(join(s, "x", "x", "x")).toEqual({ ok: false, error: "locked" });
    // 名前が重なっていても、締め切りのほうを伝える
    expect(join(s, "x", "x", "人0")).toEqual({ ok: false, error: "locked" });
    expect(join(s, "x", "t0", "人0").ok).toBe(true);
  });
  it('10人まで。11人目は断る', () => expect(join(withPlayers(10), 'x', 'x', 'x')).toEqual({ ok: false, error: 'full' }));
  it('同じ名前は断る（空白の違いは同じとみなす）', () => expect(join(withPlayers(1), 'x', 'x', ' 人0 ')).toEqual({ ok: false, error: 'nameTaken' }));
  it('同じ端末は、満員でも同じ席に戻り、値が残る', () => {
    const s = must(join(must(setValue(withPlayers(10), 'p3', 1, 50)), 'new', 't3', '改名'));
    expect(s.players).toHaveLength(10);
    expect(s.players[3]).toMatchObject({ id: 'p3', name: '改名', value: 50 });
  });
});

describe('入力と発表', () => {
  it('範囲外・小数は断る', () => {
    for (const v of [-1, 101, 1.5]) expect(setValue(withPlayers(2), 'p0', 1, v).ok).toBe(false);
    expect(setValue(withPlayers(2, choice), 'p0', 1, 2).ok).toBe(false);
    expect(setValue(withPlayers(2, choice), 'p0', 1, 1).ok).toBe(true);
  });
  it('全員が入力するまで発表できない。0点も入力済みに数える', () => {
    let s = must(setValue(withPlayers(2), 'p0', 1, 0));
    expect(reveal(s, 1)).toEqual({ ok: false, error: 'notReady' });
    s = must(setValue(s, 'p1', 1, 100));
    expect(canReveal(s)).toBe(true);
    s = must(reveal(s, 1));
    expect(s.results!.map((r) => r.value)).toEqual([0, 100]);
    expect(setValue(s, 'p0', 1, 5)).toEqual({ ok: false, error: 'stale' });
  });
  it('1人では発表できない', () => expect(canReveal(must(setValue(withPlayers(1), 'p0', 1, 5)))).toBe(false));
  it('入力していない人を外すと発表できる', () => {
    let s = withPlayers(3);
    for (const p of ['p0', 'p1']) s = must(setValue(s, p, 1, 1));
    expect(canReveal(kick(s, 'p2'))).toBe(true);
  });
  it('次の回では値が消える。古い回の操作は断る', () => {
    const s = must(next(must(setValue(withPlayers(2), 'p0', 1, 9)), 1, choice));
    expect(s).toMatchObject({ round: 2, config: choice, results: null });
    expect(s.players.every((p) => p.value === null)).toBe(true);
    expect(setValue(s, 'p0', 1, 1)).toEqual({ ok: false, error: 'stale' });
    expect(next(s, 1)).toEqual({ ok: false, error: 'stale' });
  });
});

describe('外へ見せる内容', () => {
  it('発表するまで、メイン画面にも他の参加者にも値と印を送らない', () => {
    const s = must(setValue(withPlayers(2), 'p0', 1, 77));
    const host = JSON.stringify(hostView(s, new Set(['p0']), true));
    expect(host).not.toContain('77');
    expect(host).not.toContain('"t0"');
    expect(JSON.stringify(playerView(s, 'p1'))).not.toContain('77');
  });
  it('発表中でも、参加者の画面には全員の結果を送らない', () => {
    let s = must(setValue(withPlayers(2), 'p0', 1, 77));
    s = must(reveal(must(setValue(s, 'p1', 1, 5)), 1));
    expect(JSON.stringify(playerView(s, 'p1'))).not.toContain('77');
  });
});

describe('届いた内容の確認', () => {
  it('形の違うものは null', () => {
    for (const x of ['', 'null', '[]', '{}', '{"type":"submit","value":1}', '{"type":"host","token":"short"}']) expect(parseMessage(x)).toBeNull();
  });
  it('設定：選択肢は違う名前で2〜6個', () => {
    const c = (choices: unknown) => parseConfig({ mode: 'choice', title: 'x', choices });
    expect(c(['A'])).toBeNull();
    expect(c(['A', 'A '])).toBeNull();
    expect(c(['1', '2', '3', '4', '5', '6', '7'])).toBeNull();
    expect(c([' A ', 'B'])).toEqual({ mode: 'choice', title: 'x', choices: ['A', 'B'] });
    expect(parseConfig({ mode: 'score', title: '  ' })).toBeNull();
  });
});
