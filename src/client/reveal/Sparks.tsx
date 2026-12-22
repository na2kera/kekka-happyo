// 柱の王冠から出る火花と、光った瞬間に上下へ伸びる光の筋。

import { useEffect, useRef } from 'react';

export type Emitter = { x: number; top: number; bottom: number; width: number; colors: readonly string[]; flashColor: string; beamColor: string; burn: number; flash: number };

/** 番号ごとに決まった 0〜1 の値 */
const rnd = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function draw(g: CanvasRenderingContext2D, e: Emitter, seed: number, t: number) {
  if (e.burn > 0.01) {
    // 王冠の根元の光
    const r = e.width * 0.62;
    const glow = g.createRadialGradient(e.x, e.top, 0, e.x, e.top, r);
    glow.addColorStop(0, `${e.flashColor}cc`);
    glow.addColorStop(0.4, `${e.colors[0]}55`);
    glow.addColorStop(1, `${e.colors[0]}00`);
    g.globalAlpha = Math.min(1, e.burn * (0.5 + 0.1 * Math.sin(t * 23 + seed)));
    g.fillStyle = glow;
    g.fillRect(e.x - r, e.top - r, r * 2, r * 1.25);
    const rays = 84;
    for (let i = 0; i < rays; i++) {
      const id = seed * 100 + i;
      const speed = 2.2 + rnd(id) * 2.6;
      const cycle = t * speed + rnd(id + 0.5);
      const step = Math.floor(cycle);
      const life = cycle - step;
      const angle = ((i + rnd(id + step * 3.7)) / rays - 0.5) * 1.95;
      const reach = e.width * (0.5 + 0.4 * rnd(id + step * 1.9)) * e.burn;
      const from = reach * (0.12 + 0.5 * life);
      const to = reach * Math.min(1, 0.45 + 0.75 * life);
      const [sx, sy] = [Math.sin(angle), -Math.cos(angle)];
      const root = sx * e.width * 0.3;
      g.globalAlpha = (1 - life * life) * 0.95 * Math.min(1, e.burn);
      g.strokeStyle = e.colors[(i + step) % e.colors.length]!;
      // 先の細い針の形。根元の側を太くする
      const half = 1.4 + rnd(id + step) * 2.6;
      g.fillStyle = g.strokeStyle;
      g.beginPath();
      g.moveTo(e.x + root + sx * from - sy * half, e.top + sy * from + sx * half);
      g.lineTo(e.x + root + sx * to, e.top + sy * to);
      g.lineTo(e.x + root + sx * from + sy * half, e.top + sy * from - sx * half);
      g.fill();
    }
  }
  if (e.flash > 0.01) {
    // 窓の上端と下端まで届く、縦の細い光の束。根元は白く、先は選択肢の色
    const lines = 46;
    const wide = e.width * 1.02;
    for (const [y, end] of [[e.top + e.width * 0.55, 100], [e.bottom - e.width * 0.36, 938]] as const) {
      const fade = g.createLinearGradient(0, y, 0, end);
      fade.addColorStop(0, `${e.flashColor}00`);
      fade.addColorStop(0.2, '#ffffffb0');
      fade.addColorStop(0.42, e.flashColor);
      fade.addColorStop(0.7, e.beamColor);
      fade.addColorStop(1, `${e.beamColor}55`);
      g.fillStyle = fade;
      g.globalAlpha = Math.min(1, 0.14 * e.flash);
      // 左右の端がくっきり切れないよう、幅を変えて重ねる
      for (const w of [wide, wide * 0.9, wide * 0.74]) g.fillRect(e.x - w / 2, Math.min(y, end), w, Math.abs(end - y));
      for (let i = 0; i < lines; i++) {
        const id = seed * 300 + i;
        const beat = t * (9 + 7 * rnd(id)) + rnd(id + 0.3);
        const len = (end - y) * Math.min(1, (0.45 + 0.75 * rnd(id + Math.floor(beat) * 0.37)) * e.flash);
        const w = 1.2 + 3.4 * rnd(id + 0.7);
        g.globalAlpha = Math.min(1, (0.18 + 0.62 * rnd(id + Math.floor(beat) * 1.7)) * e.flash);
        g.fillRect(e.x + (rnd(id + 0.9) - 0.5) * wide - w / 2, Math.min(y, y + len), w, Math.abs(len));
      }
    }
  }
}

export function Sparks({ emitters }: { emitters: readonly Emitter[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!;
    let raf = 0;
    const frame = (ms: number) => {
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, 1920, 1080);
      g.globalCompositeOperation = 'lighter';
      emitters.forEach((e, i) => draw(g, e, i + 1, ms / 1000));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [emitters]);
  return <canvas ref={canvas} className="sparks" width={1920} height={1080} />;
}
