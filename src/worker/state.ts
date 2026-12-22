// ルームのルール。時計・乱数・通信に触らない純関数だけを置く。

import { cleanText, LIMITS, parseConfig, type ClientMessage, type Config, type ErrorCode, type HostView, type PlayerView, type Result } from '../shared/protocol.ts';

export type Player = { id: string; token: string; name: string; value: number | null };
export type RoomState = {
  code: string;
  hostToken: string;
  round: number;
  config: Config;
  players: Player[];
  /** 発表した時点の値の写し。null なら入力中。発表中に人が抜けても内容は変わらない。 */
  results: Result[] | null;
  /** 新しい人の参加を締め切っているか（前からいる人は戻れる）。 */
  locked: boolean;
};

export type Outcome = { ok: true; state: RoomState } | { ok: false; error: ErrorCode };
const fail = (error: ErrorCode): Outcome => ({ ok: false, error });
const done = (state: RoomState): Outcome => ({ ok: true, state });

export const newRoom = (code: string, hostToken: string, config: Config): RoomState => ({ code, hostToken, round: 1, config, players: [], results: null, locked: false });

export function validValue(config: Config, v: unknown): v is number {
  const max = config.mode === 'score' ? LIMITS.maxScore : config.choices.length - 1;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
}

export const canReveal = (s: RoomState) => s.results === null && s.players.length >= LIMITS.minPlayers && s.players.every((p) => p.value !== null);

export function join(s: RoomState, id: string, token: string, rawName: string): Outcome {
  const name = cleanText(rawName, LIMITS.nameLength);
  if (name === null) return fail('badName');
  const mine = s.players.some((p) => p.token === token);
  // 名前を変えても入れないときは、先にそれを伝える
  if (!mine && s.locked) return fail('locked');
  if (!mine && s.players.length >= LIMITS.maxPlayers) return fail('full');
  if (s.players.some((p) => p.name === name && p.token !== token)) return fail('nameTaken');
  if (mine) return done({ ...s, players: s.players.map((p) => (p.token === token ? { ...p, name } : p)) });
  return done({ ...s, players: [...s.players, { id, token, name, value: null }] });
}

/** 参加者の値を決める（null で取り消す）。 */
export function setValue(s: RoomState, playerId: string, round: number, value: number | null): Outcome {
  if (round !== s.round || s.results !== null) return fail('stale');
  if (!s.players.some((p) => p.id === playerId)) return fail('unknownPlayer');
  if (value !== null && !validValue(s.config, value)) return fail('badMessage');
  return done({ ...s, players: s.players.map((p) => (p.id === playerId ? { ...p, value } : p)) });
}

export function reveal(s: RoomState, round: number): Outcome {
  if (round !== s.round || s.results !== null) return fail('stale');
  if (!canReveal(s)) return fail('notReady');
  return done({ ...s, results: s.players.map((p) => ({ id: p.id, name: p.name, value: p.value as number })) });
}

/** 次の回へ。入力中でも設定を変えてやり直せる。 */
export function next(s: RoomState, round: number, config: Config = s.config): Outcome {
  if (round !== s.round) return fail('stale');
  return done({ ...s, round: s.round + 1, config, results: null, players: s.players.map((p) => ({ ...p, value: null })) });
}

export const kick = (s: RoomState, id: string): RoomState => ({ ...s, players: s.players.filter((p) => p.id !== id) });

export function hostView(s: RoomState, connected: ReadonlySet<string>, canManage: boolean): HostView {
  return {
    role: 'host',
    canManage,
    code: s.code,
    phase: s.results === null ? 'input' : 'reveal',
    round: s.round,
    config: s.config,
    players: s.players.map((p) => ({ id: p.id, name: p.name, submitted: p.value !== null, connected: connected.has(p.id) })),
    canReveal: canReveal(s),
    locked: s.locked,
    results: s.results,
  };
}

export function playerView(s: RoomState, id: string): PlayerView | null {
  const p = s.players.find((x) => x.id === id);
  if (p === undefined) return null;
  return {
    role: 'player',
    code: s.code,
    phase: s.results === null ? 'input' : 'reveal',
    round: s.round,
    config: s.config,
    me: { name: p.name, value: p.value },
    locked: s.locked,
    inResults: s.results?.some((r) => r.id === id) ?? false,
  };
}

const TOKEN = /^[A-Za-z0-9_-]{22,64}$/;

/** 届いた文字列を確かめる。形が違えば null。 */
export function parseMessage(raw: string): ClientMessage | null {
  if (raw.length > 4096) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const { type, token, round, value, name, id } = o;
  const okToken = typeof token === 'string' && TOKEN.test(token);
  const okRound = Number.isInteger(round);
  switch (type) {
    case 'host':
    case 'watch':
    case 'rejoin':
      return okToken ? { type, token } : null;
    case 'join':
      return okToken && typeof name === 'string' ? { type, token, name } : null;
    case 'submit':
      return okRound && typeof value === 'number' ? { type, round: round as number, value } : null;
    case 'withdraw':
    case 'reveal':
      return okRound ? { type, round: round as number } : null;
    case 'next': {
      if (!okRound) return null;
      if (o['config'] === undefined) return { type, round: round as number };
      const config = parseConfig(o['config']);
      return config === null ? null : { type, round: round as number, config };
    }
    case 'kick':
      return typeof id === 'string' ? { type, id } : null;
    case 'check':
      return { type };
    case 'lock':
      return typeof o['locked'] === 'boolean' ? { type, locked: o['locked'] } : null;
    default:
      return null;
  }
}
