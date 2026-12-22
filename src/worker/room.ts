// 1ルーム = 1つの Durable Object。状態はストレージに置き、入力のたびに読み直す（休止から戻っても続けられる）。

import { DurableObject } from 'cloudflare:workers';
import { CLOSE, type Config, type ErrorCode, type ServerMessage } from '../shared/protocol.ts';
import { hostView, join, kick, newRoom, next, parseMessage, playerView, reveal, setValue, type Outcome, type RoomState } from './state.ts';

/** 最後の操作からこの時間がたったらルームを消し、コードを空ける。 */
const IDLE_MS = 6 * 60 * 60 * 1000;
/** 誰も参加していないルームは早めに消す。 */
const EMPTY_MS = 60 * 60 * 1000;
/** 名前を入れる前の接続の上限。超えたら古いものから閉じる（司会と参加者の席は、これとは別に必ず空いている）。 */
const MAX_WAITING = 20;

/**
 * 生きている印（ping）がこの時間届かなければ、切れているとみなす。
 * スマホの画面を消したときや圏外では、接続が閉じたという知らせは届かない。
 */
const ALIVE_MS = 20_000;

type Who = { role: 'none' } | { role: 'host' } | { role: 'player' | 'viewer'; id: string; at: number };

/** 席のある接続（入力画面か、参加者が開いた発表画面）なら、その席の id。 */
const seatOf = (w: Who): string | null => (w.role === 'player' || w.role === 'viewer' ? w.id : null);

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private load(): RoomState | null {
    return this.ctx.storage.kv.get<RoomState>('room') ?? null;
  }

  private save(s: RoomState): void {
    this.ctx.storage.kv.put('room', s);
    void this.ctx.storage.setAlarm(Date.now() + (s.players.length === 0 ? EMPTY_MS : IDLE_MS));
  }

  /** ルームを作る。このコードが使用中なら false。 */
  async create(code: string, hostToken: string, config: Config): Promise<boolean> {
    if (this.load() !== null) return false;
    this.save(newRoom(code, hostToken, config));
    return true;
  }

  async exists(): Promise<boolean> {
    return this.load() !== null;
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    // ブラウザは接続時の HTTP の状態番号を読めないので、一度つないでから理由の番号で閉じる
    if (this.load() === null) {
      server.accept();
      server.close(CLOSE.noRoom, 'no room');
    } else {
      const waiting = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && this.who(ws).role === 'none');
      for (const ws of waiting.slice(0, Math.max(0, waiting.length - MAX_WAITING + 1))) this.close(ws, 4013, 'too many connections');
      this.ctx.acceptWebSocket(server);
      this.setWho(server, { role: 'none' });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private who(ws: WebSocket): Who {
    return (ws.deserializeAttachment() as Who | null) ?? { role: 'none' };
  }
  private setWho(ws: WebSocket, who: Who): void {
    ws.serializeAttachment(who);
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // 閉じかけの接続
    }
  }

  private close(ws: WebSocket, code: number, reason: string): void {
    this.setWho(ws, { role: 'none' });
    try {
      ws.close(code, reason);
    } catch {
      // すでに閉じている
    }
  }

  private broadcast(s: RoomState, except?: WebSocket, only?: WebSocket): void {
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);
    const connected = new Set<string>();
    for (const ws of sockets) {
      const w = this.who(ws);
      if (w.role !== 'player' && w.role !== 'viewer') continue;
      const seen = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (Date.now() - Math.max(seen, w.at) < ALIVE_MS) connected.add(w.id);
    }
    for (const ws of only === undefined ? sockets : [only]) {
      const w = this.who(ws);
      const view = w.role === 'host' || w.role === 'viewer' ? hostView(s, connected, w.role === 'host') : w.role === 'player' ? playerView(s, w.id) : null;
      if (view !== null) this.send(ws, { type: 'state', view });
    }
  }

  /** この接続に役割を付ける。同じ席の、同じ種類の古い接続は閉じる。 */
  private bind(ws: WebSocket, who: Who): void {
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const o = this.who(other);
      if (o.role === who.role && seatOf(o) === seatOf(who)) this.close(other, CLOSE.replaced, 'replaced');
    }
    this.setWho(ws, who);
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const s = this.load();
    if (s === null) return this.close(ws, CLOSE.noRoom, 'no room');
    const error = (code: ErrorCode) => this.send(ws, { type: 'error', code });
    const msg = typeof raw === 'string' ? parseMessage(raw) : null;
    if (msg === null) return error('badMessage');
    const who = this.who(ws);

    const apply = (out: Outcome) => {
      if (!out.ok) return error(out.error);
      this.save(out.state);
      this.broadcast(out.state);
    };

    switch (msg.type) {
      case 'host':
        if (who.role === 'player' || who.role === 'viewer') return error('notAllowed');
        if (msg.token !== s.hostToken) return this.close(ws, CLOSE.badHost, 'bad host');
        this.bind(ws, { role: 'host' });
        return this.broadcast(s);
      case 'watch': {
        if (who.role !== 'none') return error('notAllowed');
        const me = s.players.find((p) => p.token === msg.token);
        if (me === undefined) return error('unknownPlayer');
        this.bind(ws, { role: 'viewer', id: me.id, at: Date.now() });
        return this.broadcast(s);
      }
      case 'join':
      case 'rejoin': {
        // 1つの接続で席を持てるのは1つだけ
        if (who.role === 'host' || who.role === 'viewer' || (who.role === 'player' && s.players.some((p) => p.id === who.id && p.token !== msg.token))) return error('notAllowed');
        let state = s;
        if (msg.type === 'join') {
          const out = join(s, crypto.randomUUID(), msg.token, msg.name);
          if (!out.ok) return error(out.error);
          state = out.state;
        }
        const me = state.players.find((p) => p.token === msg.token);
        if (me === undefined) return error('unknownPlayer');
        if (state !== s) this.save(state);
        this.bind(ws, { role: 'player', id: me.id, at: Date.now() });
        return this.broadcast(state);
      }
      case 'submit':
      case 'withdraw':
        if (who.role !== 'player') return error('notAllowed');
        return apply(setValue(s, who.id, msg.round, msg.type === 'submit' ? msg.value : null));
      case 'reveal':
        if (who.role !== 'host' && who.role !== 'viewer') return error('notAllowed');
        // 何人かが同時に押したとき、あとの人には何もしない（もう始まっている）
        return s.results !== null && msg.round === s.round ? undefined : apply(reveal(s, msg.round));
      case 'next':
        return who.role === 'host' ? apply(next(s, msg.round, msg.config)) : error('notAllowed');
      case 'check':
        return who.role === 'host' || who.role === 'viewer' ? this.broadcast(s, undefined, ws) : error('notAllowed');
      case 'lock':
        return who.role === 'host' ? apply({ ok: true, state: { ...s, locked: msg.locked } }) : error('notAllowed');
      case 'kick': {
        if (who.role !== 'host') return error('notAllowed');
        for (const other of this.ctx.getWebSockets()) {
          if (seatOf(this.who(other)) === msg.id) this.close(other, CLOSE.kicked, 'kicked');
        }
        return apply({ ok: true, state: kick(s, msg.id) });
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const s = this.load();
    if (s !== null) this.broadcast(s, ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  override async alarm(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) this.close(ws, CLOSE.noRoom, 'expired');
    await this.ctx.storage.deleteAll();
  }
}
