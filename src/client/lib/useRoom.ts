// ルームとの WebSocket。切れたら自動でつなぎ直す。

import { useCallback, useEffect, useRef, useState } from 'react';
import { CLOSE, type ClientMessage, type ErrorCode, type ServerMessage, type View } from '../../shared/protocol.ts';

export type Ended = 'replaced' | 'kicked' | 'noRoom' | 'badHost';
const PING_MS = 5_000;
const SILENCE_MS = 15_000;

const endedBy = (code: number): Ended | null => (Object.entries(CLOSE).find(([, c]) => c === code)?.[0] as Ended | undefined) ?? null;

/** hello は、つながるたびに最初に送る内容。active が false の間はつながない。 */
export function useRoom<V extends View>(code: string, hello: () => ClientMessage, active = true) {
  const [view, setView] = useState<V | null>(null);
  const [online, setOnline] = useState(false);
  /** いまの接続で席に着いている（操作が届く）。 */
  const [ready, setReady] = useState(false);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [error, setError] = useState<{ code: ErrorCode; n: number } | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const helloRef = useRef(hello);
  helloRef.current = hello;

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let attempt = 0;
    let retry = 0;
    let ping = 0;
    let silence = 0;
    let greeting = 0;
    /** もうつなぎ直さない（外された、ルームがないなど）。 */
    let over = false;
    let dropCurrent: (() => void) | null = null;

    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/ws`);
      socket.current = ws;
      const lost = (closeCode: number) => {
        if (socket.current !== ws) return;
        socket.current = null;
        clearInterval(ping);
        clearTimeout(silence);
        clearTimeout(greeting);
        setOnline(false);
        setReady(false);
        ws.close();
        const why = endedBy(closeCode);
        if (why !== null) {
          over = true;
          return setEnded(why);
        }
        if (!stopped) retry = window.setTimeout(connect, Math.min(8000, 500 * 2 ** attempt++));
      };
      dropCurrent = () => lost(0);
      const alive = () => {
        clearTimeout(silence);
        silence = window.setTimeout(() => lost(0), SILENCE_MS);
      };
      alive();
      ws.onopen = () => {
        setOnline(true);
        ws.send(JSON.stringify(helloRef.current()));
        // 最初の挨拶に返事がなければ、つなぎ直す
        greeting = window.setTimeout(() => lost(0), 5000);
        ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), PING_MS);
      };
      ws.onmessage = (e) => {
        if (socket.current !== ws) return;
        alive();
        attempt = 0;
        if (e.data === 'pong') return;
        clearTimeout(greeting);
        const msg = JSON.parse(e.data as string) as ServerMessage;
        if (msg.type === 'state') {
          setView(msg.view as V);
          setReady(true);
          setError(null);
        } else {
          // 切れている間に外されていた：古い画面を捨てて、名前を入れる所へ戻す
          if (msg.code === 'unknownPlayer') {
            setView(null);
            setReady(false);
          }
          setError((old) => ({ code: msg.code, n: (old?.n ?? 0) + 1 }));
        }
      };
      ws.onclose = (e) => lost(e.code);
    };
    connect();
    // スマホで別のアプリから戻ったときは、待たずに生きているか確かめる
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      const ws = socket.current;
      if (ws === null) {
        clearTimeout(retry);
        attempt = 0;
        if (!stopped && !over) connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.send('ping');
        clearTimeout(silence);
        silence = window.setTimeout(() => dropCurrent?.(), 3000);
      }
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      stopped = true;
      clearTimeout(retry);
      clearTimeout(silence);
      clearTimeout(greeting);
      clearInterval(ping);
      const ws = socket.current;
      socket.current = null;
      ws?.close();
      setOnline(false);
      setReady(false);
    };
  }, [code, active]);

  const send = useCallback((msg: ClientMessage): void => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg));
  }, []);

  return { view, online, ready, ended, error, send };
}
