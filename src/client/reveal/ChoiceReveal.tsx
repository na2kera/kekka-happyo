// 選択肢の発表。時間の割り振りは docs/reveal-spec.md の「選択肢」の表に合わせている。

import gsap from 'gsap';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CHOICE_COLORS, fitSize } from '../lib/text.ts';
import type { RevealProps } from './ScoreReveal.tsx';
import { play } from './sound.ts';
import { Sparks, type Emitter } from './Sparks.tsx';
import { Stage } from './Stage.tsx';

const RATIO = 1400 / 360;

export function pillarLayout(n: number) {
  const width = Math.min(156, 1500 / n - 6);
  const step = Math.min(width * 1.5, 1540 / n);
  const height = width * RATIO;
  const top = 885 - height - (610 - height) / 2;
  return { width, height, top, x: (i: number) => 960 + (i - (n - 1) / 2) * step };
}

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
  const [heat] = useState({ value: 0.12 });
  const L = pillarLayout(results.length);
  const [emitters] = useState<Emitter[]>(() =>
    results.map((r, i) => {
      const c = CHOICE_COLORS[r.value]!;
      return { x: L.x(i), top: L.top + L.width * 0.2, bottom: L.top + L.height, width: L.width, colors: c.sparks, flashColor: c.flash, burn: 0, flash: 0 };
    }),
  );
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const g = gsap.context((self) => {
      const all = (q: string) => self.selector!(q) as HTMLElement[];
      const [pillars, strips, flashes] = [all('.pillar'), all('.strip'), all('.flash')];
      const tl = gsap.timeline({ onComplete: () => done.current() });
      gsap.set(pillars, { transformPerspective: 1200 });

      // 1. 柱が並ぶ
      tl.call(play, ['title'], 0).from(pillars, { y: 900, duration: 0.55, stagger: 0.07, ease: 'back.out(1.1)' }, 0);
      let at = results.length * 0.07 + 2.4;

      results.forEach((_, i) => {
        const e = emitters[i]!;
        const faces = strips[i]!.children.length;
        // 2. 円柱のように回る
        tl.call(play, ['whoosh'], at)
          .to(strips[i]!, { xPercent: (-100 * (faces - 1)) / faces, duration: 0.42, ease: 'power1.inOut' }, at)
          .to(pillars[i]!, { keyframes: [{ scale: 1.05, rotationY: 14, duration: 0.14 }, { rotationY: -14, duration: 0.14 }, { scale: 1, rotationY: 0, duration: 0.14 }] }, at)
          // 3. 光る
          .call(play, ['hit'], at + 0.55)
          .to([e], { flash: 1, burn: 1.5, duration: 0.1, ease: 'power2.out' }, at + 0.55)
          .to(flashes[i]!, { opacity: 0.92, duration: 0.1 }, at + 0.55)
          // 4. 火花だけが残る
          .to(e, { flash: 0, duration: 0.5, ease: 'power1.in' }, at + 0.8)
          .to(e, { burn: 1, duration: 0.5 }, at + 0.8)
          .to(flashes[i]!, { opacity: 0, duration: 0.5, ease: 'power1.in' }, at + 0.8)
          .to(heat, { value: 0.95, duration: 0.45 }, at + 0.8)
          .to(heat, { value: 0.2, duration: 0.6 }, at + 1.35);
        at += 2;
      });

      // 5. 最多の柱が一斉に光り、ゆっくり明滅する
      const win = winners(results.map((r) => r.value));
      const top = results.flatMap((r, i) => (win.has(r.value) ? [i] : []));
      const end = at - 0.05;
      tl.call(play, ['total'], end)
        .to(top.map((i) => emitters[i]!), { flash: 1.25, burn: 1.3, duration: 0.12 }, end)
        .to(top.map((i) => flashes[i]!), { opacity: 0.8, duration: 0.12 }, end)
        .to('.surge', { opacity: 1, duration: 0.3 }, end)
        .to(heat, { value: 1, duration: 0.5 }, end)
        .to(top.map((i) => flashes[i]!), { opacity: 0.42, duration: 0.7, ease: 'sine.inOut', repeat: 3, yoyo: true }, end + 0.5);

      if (instant) tl.progress(1);
      onTimeline?.(tl);
    }, root);
    return () => {
      g.revert();
      for (const e of emitters) e.burn = e.flash = 0;
    };
  }, [results, emitters, heat, instant, onTimeline]);

  const faceStyle = (text: string): CSSProperties => {
    // 短い名前は字間をあけて、柱の面の縦いっぱいに近づける
    const fontSize = fitSize(text, L.height * 0.64, L.width * 0.52);
    const length = [...text].length;
    const gap = length > 1 ? Math.max(0, Math.min(fontSize * 0.55, (L.height * 0.6 - fontSize * length) / (length - 1))) : 0;
    return { fontSize, letterSpacing: gap, marginBottom: -gap };
  };

  return (
    <Stage kind="night" title={title} heat={heat}>
      <div ref={root} className="layer">
        <div className="surge" />
        <div className="clip">
        {results.map((r, i) => {
          const faces = spinFaces(r.value, names.length);
          return (
            <div key={r.id} className="pillar" style={{ left: L.x(i) - L.width / 2, top: L.top, width: L.width, height: L.height }}>
              <div className="shaft">
                <div className="strip" style={{ width: `${(faces.length + 1) * 100}%` }}>
                  <div className="side name">
                    <span style={faceStyle(r.name)}>{r.name}</span>
                  </div>
                  {faces.map((c, j) => {
                    const color = CHOICE_COLORS[c]!;
                    return (
                      <div key={j} className="side" style={{ '--face': color.face, '--fill': color.fill, '--edge': color.edge } as CSSProperties}>
                        <span style={faceStyle(names[c]!)}>{names[c]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <img src="/stage/pillar.webp" alt="" />
              <div className="flash" style={{ '--flash': CHOICE_COLORS[r.value]!.flash } as CSSProperties} />
            </div>
          );
        })}
        </div>
        <Sparks emitters={emitters} />
      </div>
    </Stage>
  );
}
