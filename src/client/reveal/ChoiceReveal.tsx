// 選択肢の発表。時間の割り振りは docs/reveal-spec.md の「選択肢」の表に合わせている。

import gsap from 'gsap';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CHOICE_COLORS } from '../lib/text.ts';
import type { Light } from './gl.ts';
import type { RevealProps } from './ScoreReveal.tsx';
import { play, resetSound } from './sound.ts';
import { Sparks, type Emitter } from './Sparks.tsx';
import { Stage } from './Stage.tsx';

const RATIO = 1400 / 360;
const START = { value: 0.12, led: 0, ring: 1 };

export function pillarLayout(n: number) {
  const width = Math.min(156, 1500 / n - 6);
  const step = Math.min(width * 1.5, 1540 / n);
  const height = width * RATIO;
  const top = 885 - height - (610 - height) / 2;
  return { width, height, top, x: (i: number) => 960 + (i - (n - 1) / 2) * step };
}

/** 面が n 枚の角柱の、中心から面までの距離。 */
const radius = (n: number, pillarWidth: number) => (pillarWidth * 0.64) / 2 / Math.tan(Math.PI / n);

/** 回っている間に見える面。ほかの選択肢を通って、選んだものの直前は必ず違う選択肢にする。 */
export function spinFaces(final: number, count: number): number[] {
  return [2, 1, 3, 1].slice(0, Math.min(4, count + 1)).map((d) => (final + d) % count).concat(final).filter((c, i, a) => c !== a[i + 1]);
}

/** いちばん多く選ばれた選択肢（同数なら全部）。 */
export function winners(values: number[]): Set<number> {
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  const max = Math.max(...count.values());
  return new Set([...count].filter(([, n]) => n === max).map(([v]) => v));
}

export function ChoiceReveal({ title, choices, results: given, instant, onDone, onTimeline }: RevealProps & { choices: string[] }) {
  const [results] = useState(given);
  const [names] = useState(choices);
  const [light] = useState<Light>(() => ({ ...START }));
  const L = pillarLayout(results.length);
  const [emitters] = useState<Emitter[]>(() =>
    results.map((r, i) => {
      const c = CHOICE_COLORS[r.value]!;
      return { x: L.x(i), top: L.top + L.width * 0.2, bottom: L.top + L.height, width: L.width, colors: c.sparks, flashColor: c.flash, beamColor: c.beam, burn: 0, flash: 0 };
    }),
  );
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const g = gsap.context((self) => {
      const all = (q: string) => self.selector!(q) as HTMLElement[];
      const [pillars, strips, flashes, tints, glasses] = [all('.pillar'), all('.strip'), all('.flash'), all('.tint'), all('.glass')];
      const tl = gsap.timeline({ onComplete: () => done.current() });
      gsap.set(pillars, { transformPerspective: 1200 });
      strips.forEach((el) => gsap.set(el, { z: -radius(el.children.length, L.width) }));

      // 1. 柱が並ぶ
      tl.call(play, ['title'], 0).from(pillars, { y: 900, duration: 0.55, stagger: 0.07, ease: 'back.out(1.1)' }, 0);
      let at = results.length * 0.07 + 2.4;

      results.forEach((_, i) => {
        const e = emitters[i]!;
        const angle = 360 / strips[i]!.children.length;
        // 2. 金色のガラスをかぶったようになり、手前に出て傾きながら円柱のように回る
        tl.call(play, ['whoosh'], at)
          .set(pillars[i]!, { zIndex: 5 }, at)
          .to(strips[i]!, { rotationY: angle - 360, duration: 0.46, ease: 'power1.inOut' }, at)
          .to(pillars[i]!, { keyframes: [{ scale: 1.14, rotationY: 16, rotationZ: 1.2, duration: 0.14 }, { scale: 1.12, rotationY: -14, rotationZ: -0.8, duration: 0.18 }, { scale: 1, rotationY: 0, rotationZ: 0, duration: 0.16 }] }, at)
          .to(glasses[i]!, { keyframes: { opacity: [0, 0.8, 0.7, 0] }, duration: 0.5 }, at)
          // 3. ひと呼吸おいて面の色が明るくなり、柱全体が白く光る
          .to(tints[i]!, { opacity: 0.6, duration: 0.18, ease: 'power1.in' }, at + 0.62)
          .call(play, ['hit'], at + 0.74)
          .to(e, { flash: 1, burn: 1.5, duration: 0.12, ease: 'power2.out' }, at + 0.76)
          .to(flashes[i]!, { opacity: 1, duration: 0.1 }, at + 0.76)
          // 4. 火花だけが残る
          .to(e, { flash: 0, duration: 0.5, ease: 'power1.in' }, at + 1.12)
          .to(e, { burn: 1, duration: 0.5 }, at + 1.12)
          .to([flashes[i]!, tints[i]!], { opacity: 0, duration: 0.5, ease: 'power1.in' }, at + 1.12)
          .set(pillars[i]!, { zIndex: 0 }, at + 1.62)
          .to(light, { value: 0.85, duration: 0.45 }, at + 0.95)
          .to(light, { value: 0.2, duration: 0.6 }, at + 1.45);
        at += 2;
      });

      // 5. 最多の柱だけが光り続け、光の柱が窓の上下まで届く。左右の光は上から光りきる
      const win = winners(results.map((r) => r.value));
      const top = results.flatMap((r, i) => (win.has(r.value) ? [i] : []));
      const [topLights, topTints, topFlashes] = [top.map((i) => emitters[i]!), top.map((i) => tints[i]!), top.map((i) => flashes[i]!)];
      const end = at + 0.05;
      tl.call(play, ['total'], end)
        .to(topLights, { flash: 1.3, burn: 1.35, duration: 0.14 }, end)
        .to(topFlashes, { opacity: 1, duration: 0.14 }, end)
        .to(topTints, { opacity: 0.6, duration: 0.14 }, end)
        .to('.surge', { opacity: 1, duration: 0.3 }, end)
        .to(light, { value: 1, duration: 0.5 }, end)
        .to(light, { led: 1, duration: 0.7, ease: 'none' }, end)
        .to(topFlashes, { keyframes: { opacity: [1, 0.55, 0.8, 0.5, 0.72, 0.55] }, duration: 3.4, ease: 'sine.inOut' }, end + 0.5)
        .to(topTints, { keyframes: { opacity: [0.6, 0.18, 0.36, 0.14, 0.3, 0.16] }, duration: 3.4, ease: 'sine.inOut' }, end + 0.5);

      // 結果だけを出すときは、途中の音を鳴らさない
      if (instant) tl.progress(1, true);
      onTimeline?.(tl);
    }, root);
    return () => {
      g.revert();
      Object.assign(light, START);
      resetSound();
      for (const e of emitters) e.burn = e.flash = 0;
    };
  }, [results, emitters, light, instant, onTimeline]);

  const turn = (i: number, n: number): CSSProperties => ({ transform: `rotateY(${(i * 360) / n}deg) translateZ(${radius(n, L.width)}px)` });
  const faceStyle = (text: string): CSSProperties => {
    // 短い名前は字間をあけて、柱の面の縦いっぱいに近づける
    // 縦に正立させるので、半角の文字も1文字ぶんの高さを取る
    const length = [...text].length;
    const fontSize = Math.min(L.width * 0.52, (L.height * 0.64) / length);
    const gap = length > 1 ? Math.max(0, Math.min(fontSize * 0.55, (L.height * 0.6 - fontSize * length) / (length - 1))) : 0;
    return { fontSize, letterSpacing: gap, marginBottom: -gap };
  };

  return (
    <Stage kind="night" title={title} light={light}>
      <div ref={root} className="layer">
        <div className="surge" />
        <div className="clip">
        {results.map((r, i) => {
          const faces = spinFaces(r.value, names.length);
          return (
            <div key={r.id} className="pillar" style={{ left: L.x(i) - L.width / 2, top: L.top, width: L.width, height: L.height }}>
              <div className="shaft">
                <div className="strip">
                  <div className="side name" style={turn(0, faces.length + 1)}>
                    <span style={faceStyle(r.name)}>{r.name}</span>
                  </div>
                  {faces.map((c, j) => {
                    const color = CHOICE_COLORS[c]!;
                    return (
                      <div key={j} className="side" style={{ ...turn(j + 1, faces.length + 1), '--face': color.face, '--fill': color.fill, '--edge': color.edge } as CSSProperties}>
                        <span style={faceStyle(names[c]!)}>{names[c]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <img src="/stage/pillar.webp" alt="" />
              <div className="glass" />
              <div className="tint" style={{ '--flash': CHOICE_COLORS[r.value]!.flash } as CSSProperties} />
              <div className="flash" />
            </div>
          );
        })}
        <Sparks emitters={emitters} />
        </div>
      </div>
    </Stage>
  );
}
