import type { ErrorCode } from '../../shared/protocol.ts';
import type { Ended } from './useRoom.ts';

export const ERROR_TEXT: Record<ErrorCode, string> = {
  badMessage: 'うまく送れませんでした。もう一度お試しください',
  badName: '名前は1〜10文字で入れてください',
  nameTaken: 'その名前は使われています',
  full: '満員です（10人まで）',
  locked: '参加は締め切られています',
  unknownPlayer: 'もう一度、名前を入れてください',
  notAllowed: 'この操作はできません',
  stale: '次の回に進んでいます',
  notReady: 'まだ全員の入力が終わっていません',
};

export const ENDED_TEXT: Record<Ended, string> = {
  replaced: '別の画面で開かれたので、こちらは止まりました',
  kicked: 'ルームから外されました',
  noRoom: 'このルームは見つかりません',
  badHost: '前のルームは終わっています。もう一度入ってください',
};

/** 横幅（または縦の長さ）に収まる文字の大きさ。半角は全角の 0.62 倍と見積もる。 */
export function fitSize(text: string, length: number, max: number): number {
  return Math.min(max, length / Math.max(1, unitsOf(text)));
}
const unitsOf = (text: string) => [...text].reduce((n, c) => n + (/[\u0020-\u007e]/.test(c) ? 0.62 : 1), 0);

/** 長い文字は、小さくしすぎずに横へ詰める（最大で、およそ半分の幅まで）。 */
export function squeeze(text: string, length: number, max: number): { fontSize: number; transform: string } {
  const fontSize = fitSize(text, length * 1.75, max);
  return { fontSize, transform: `translate(-50%, -50%) scaleX(${Math.min(1, length / (fontSize * unitsOf(text)))})` };
}

/**
 * 選択肢の色（docs/reveal-spec.md）。文字は面とほぼ同じ色で塗り、縁取りだけを目立たせる。
 * face = 面、fill = 文字、edge = 文字の縁、flash = 光った瞬間の面の色、beam = 上下に伸びる光の色、sparks = 火花の色
 */
export const CHOICE_COLORS = [
  { face: '#d91a36', fill: '#ee2673', edge: '#ffd3e2', flash: '#ff8fa6', beam: '#ff1f4a', sparks: ['#ff3048', '#ff6a80', '#ffd0d8', '#e01040'] },
  { face: '#dba600', fill: '#eab800', edge: '#704a00', flash: '#fff23a', beam: '#ffd21a', sparks: ['#ffe92e', '#5be02a', '#ff9a1a', '#ff4a20'] },
  { face: '#24279a', fill: '#191c80', edge: '#cdd0ff', flash: '#8fa6ff', beam: '#2f6cff', sparks: ['#28c8ff', '#3a6cff', '#a58cff', '#7fe6ff'] },
  { face: '#0c8a45', fill: '#0a7439', edge: '#c8ffd9', flash: '#86ffa8', beam: '#12d060', sparks: ['#2be577', '#b6ff4a', '#d4ffe4', '#12b85a'] },
  { face: '#7a22b8', fill: '#651a9c', edge: '#efd2ff', flash: '#d694ff', beam: '#a52cff', sparks: ['#c05cff', '#ff5ce0', '#f0d4ff', '#8a3cff'] },
  { face: '#dd5a00', fill: '#f06a08', edge: '#ffe2c4', flash: '#ffb870', beam: '#ff6a10', sparks: ['#ff8a2a', '#ffcf3a', '#ff4a1a', '#ffe6c8'] },
] as const;
