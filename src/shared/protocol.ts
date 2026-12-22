// 画面とサーバーでやり取りする値の型と、両方で使う上限。

export const LIMITS = {
  minPlayers: 2,
  maxPlayers: 10,
  nameLength: 10,
  titleLength: 24,
  choiceLength: 12,
  minChoices: 2,
  maxChoices: 6,
  maxScore: 100,
} as const;

export type Config =
  | { mode: 'score'; title: string }
  | { mode: 'choice'; title: string; choices: string[] };

export type Phase = 'input' | 'reveal';

/** 発表する1人ぶん。value は、得点モードでは点数、選択肢モードでは選択肢の番号（0 から）。 */
export type Result = { id: string; name: string; value: number };

export type HostView = {
  role: 'host';
  /** 進行役（ルームを作った端末）か。参加者が開いた発表画面では false で、見ることだけができる。 */
  canManage: boolean;
  code: string;
  phase: Phase;
  round: number;
  config: Config;
  /** 値は送らない。入力が済んだかどうかだけを送る。 */
  players: { id: string; name: string; submitted: boolean; connected: boolean }[];
  canReveal: boolean;
  /** 新しい人の参加を締め切っているか。 */
  locked: boolean;
  /** 発表中だけ入る。 */
  results: Result[] | null;
};

export type PlayerView = {
  role: 'player';
  code: string;
  phase: Phase;
  round: number;
  config: Config;
  me: { name: string; value: number | null };
  /** 新しい人の参加を締め切っているか。 */
  locked: boolean;
  /** この回の発表に自分が入っているか（発表中に入ってきた人は false）。 */
  inResults: boolean;
};

export type View = HostView | PlayerView;

export type ClientMessage =
  | { type: 'host'; token: string }
  /** 参加者が発表画面を開く。token は参加者のもの。 */
  | { type: 'watch'; token: string }
  | { type: 'join'; token: string; name: string }
  /** 前に入ったルームへ戻る（名前は送らない）。 */
  | { type: 'rejoin'; token: string }
  | { type: 'submit'; round: number; value: number }
  | { type: 'withdraw'; round: number }
  | { type: 'reveal'; round: number }
  /** 次の回へ。config を付けると設定も変える。 */
  | { type: 'next'; round: number; config?: Config }
  | { type: 'kick'; id: string }
  | { type: 'lock'; locked: boolean }
  /** メイン画面が定期的に送る。参加者がつながっているかを調べ直して返す。 */
  | { type: 'check' };

export type ErrorCode = 'badMessage' | 'badName' | 'nameTaken' | 'full' | 'locked' | 'unknownPlayer' | 'notAllowed' | 'stale' | 'notReady';
export type ServerMessage = { type: 'state'; view: View } | { type: 'error'; code: ErrorCode };

export const CLOSE = { replaced: 4001, kicked: 4002, noRoom: 4004, badHost: 4005 } as const;

export type CreateRoomResponse = { code: string; hostToken: string };

const clean = (s: string) => s.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
/** 前後の空白などを整える。空か長すぎるときは null。 */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  const s = clean(v);
  return s === '' || [...s].length > max ? null : s;
}

export function parseConfig(v: unknown): Config | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const title = cleanText(o['title'], LIMITS.titleLength);
  if (title === null) return null;
  if (o['mode'] === 'score') return { mode: 'score', title };
  if (o['mode'] !== 'choice' || !Array.isArray(o['choices'])) return null;
  const raw = o['choices'];
  if (raw.length < LIMITS.minChoices || raw.length > LIMITS.maxChoices) return null;
  const choices = raw.map((c) => cleanText(c, LIMITS.choiceLength));
  if (choices.some((c) => c === null) || new Set(choices).size !== choices.length) return null;
  return { mode: 'choice', title, choices: choices as string[] };
}
