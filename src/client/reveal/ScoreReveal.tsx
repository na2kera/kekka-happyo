// 得点の発表。時間の割り振りは docs/reveal-spec.md の「得点」の表に合わせている。

import gsap from 'gsap';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Result } from '../../shared/protocol.ts';
import { fitSize, squeeze } from '../lib/text.ts';
import { play, resetSound } from './sound.ts';
import { slotLayout, Stage } from './Stage.tsx';

const CARD = 500;
export const PLATE = 365;
const CENTER_Y = 340;

export type RevealProps = { title: string; results: Result[]; instant: boolean; onDone: () => void; onTimeline?: (tl: gsap.core.Timeline) => void };

export function ScoreReveal({ title, results: given, instant, onDone, onTimeline }: RevealProps) {
  // 再生中に親が描き直しても、最初の内容のまま続ける
  const [results] = useState(given);
  const [heat] = useState({ value: 0.75 });
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const total = results.reduce((s, r) => s + r.value, 0);

  useLayoutEffect(() => {
    const L = slotLayout(results.length);
    const g = gsap.context((self) => {
      const all = (q: string) => self.selector!(q) as HTMLElement[];
      const [letters, slots, cards, plates, shines] = [all('.judge span'), all('.slot'), all('.card'), all('.plate'), all('.card .number')];
      const small = L.width / CARD;
      const plateSmall = L.width / PLATE;
      const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, onComplete: () => done.current() });

      gsap.set([cards, plates, slots, '.total', '.banner'], { xPercent: -50, yPercent: -50, transformPerspective: 1500 });
      gsap.set([cards, '.total', '.banner'], { visibility: 'hidden' });
      slots.forEach((el, i) => gsap.set(el, { x: L.x(i), y: L.slotY }));
      plates.forEach((el, i) => gsap.set(el, { x: L.x(i), y: L.plateY, scale: plateSmall }));

      // 1. 題字：面の光が流れる
      tl.call(play, ['title'], 0)
        .from('.judge', { scale: 2.4, autoAlpha: 0, duration: 0.35, ease: 'power3.in' }, 0)
        .fromTo(letters, { '--shine': '-40%' }, { '--shine': '140%', duration: 0.55, stagger: { each: 0.14, repeat: 1, repeatDelay: 0.75 }, ease: 'none' }, 0.35);
      // 2. 題字が割れて飛び散る
      const burst = 3;
      tl.call(play, ['shatter'], burst);
      letters.forEach((el, i) => {
        const d = i - 2;
        tl.to(el, { x: d * 330 + (i % 2 ? 120 : -90), y: i % 2 ? -420 : 380, z: 900, rotationX: 200 + i * 70, rotationY: d * 130 + 90, duration: 0.5, ease: 'power2.in' }, burst + Math.abs(d) * 0.03);
      });
      tl.set('.judge', { autoAlpha: 0 }, burst + 0.52).to(heat, { value: 0.62, duration: 0.8 }, burst);

      // 3. 枠が左から並ぶ
      const line = burst + 0.6;
      results.forEach((_, i) => {
        tl.from([slots[i]!, plates[i]!], { y: '+=260', autoAlpha: 0, duration: 0.3, ease: 'back.out(1.3)' }, line + i * 0.1).call(play, ['slot'], line + i * 0.1 + 0.1);
      });

      // 4〜9. 1人ずつ
      let at = line + results.length * 0.1 + 0.6;
      results.forEach((_, i) => {
        const [card, plate, slot] = [cards[i]!, plates[i]!, slots[i]!];
        tl.set([card, plate], { zIndex: 20 }, at)
          .set(card, { visibility: 'visible' }, at)
          .call(play, ['whoosh'], at)
          .fromTo(card, { x: L.x(i), y: L.cardY, scale: small * 0.8, rotationY: -85, rotationZ: -8 }, { x: 960, y: CENTER_Y, scale: 0.83, rotationY: 0, rotationZ: 0, duration: 0.28, ease: 'power2.inOut' }, at)
          // 暗い所から出てくる（立体が崩れないよう、面のほうに掛ける）
          .fromTo(card.children, { filter: 'brightness(0.3)' }, { filter: 'brightness(1)', duration: 0.24, clearProps: 'filter' }, at)
          .to(plate, { x: 960, y: CENTER_Y + 218, scale: 0.86, duration: 0.28, ease: 'power2.inOut' }, at)
          .to(slot, { filter: 'brightness(0.45)', duration: 0.2 }, at)
          // 溜め
          .call(play, ['roll'], at + 0.28)
          .to(card, { keyframes: { rotationY: [0, 8, -5, 9] }, scale: 0.86, duration: 0.6, ease: 'sine.inOut' }, at + 0.28)
          // めくり
          .to(card, { rotationY: 180, scale: 1, duration: 0.25, ease: 'power2.inOut' }, at + 0.88)
          .to(plate, { y: CENTER_Y + 246, scale: 1, duration: 0.25 }, at + 0.88)
          .call(play, ['hit'], at + 1.0)
          .fromTo(shines[i]!, { '--shine': '-40%' }, { '--shine': '140%', duration: 0.6, ease: 'none' }, at + 1.0)
          .fromTo(heat, { value: 1 }, { value: 0.62, duration: 0.9, immediateRender: false }, at + 1.0)
          // 収納
          .to(card, { x: L.x(i), y: L.cardY, scale: small, duration: 0.25, ease: 'power2.in' }, at + 1.95)
          .to(plate, { x: L.x(i), y: L.plateY, scale: plateSmall, duration: 0.25, ease: 'power2.in' }, at + 1.95)
          .set(slot, { visibility: 'hidden' }, at + 2.2)
          .set([card, plate], { zIndex: 5 }, at + 2.2)
          .call(play, ['land'], at + 2.17);
        at += 2.85;
      });

      // 10. 題の札
      tl.set('.banner', { visibility: 'visible', x: 960, y: 430 }, at)
        .call(play, ['whoosh'], at)
        .fromTo('.banner', { rotationX: -300, scale: 0.5 }, { rotationX: 0, scale: 1.18, duration: 0.4 }, at)
        .to('.banner', { y: 645, scale: 1, duration: 0.25, ease: 'power2.inOut' }, at + 1);
      // 11. 紋章が落ちてきて回る
      tl.set('.total', { visibility: 'visible', x: 960, y: 372 }, at + 1.25)
        .call(play, ['roll'], at + 1.25)
        .fromTo('.total', { y: 200, scale: 3.4, rotationY: -20 }, { y: 388, scale: 0.92, rotationY: 0, duration: 0.25, ease: 'power3.in' }, at + 1.25)
        .to('.total', { y: 372, scale: 0.95, duration: 0.14 }, at + 1.5)
        .to('.total', { rotationY: 540, duration: 0.75, ease: 'power1.inOut' }, at + 1.5)
        // 1周目は両面とも紋章にしておき、合計が先に見えないようにする
        .set('.total .cover', { visibility: 'hidden' }, at + 1.94)
        // 12. 合計
        .to('.total', { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1 }, at + 2.2)
        .call(play, ['total'], at + 2.15)
        .fromTo('.total b', { color: '#ffe48a', '--edge': '#ffb300' }, { color: '#ffffff', '--edge': '#e60012', duration: 0.7, ease: 'sine.inOut' }, at + 2.25)
        .to(heat, { value: 1, duration: 0.6 }, at + 2.1)
        .to({}, { duration: 1 }, at + 3);

      // 結果だけを出すときは、途中の音を鳴らさない
      if (instant) tl.progress(1, true);
      onTimeline?.(tl);
    }, root);
    return () => {
      g.revert();
      resetSound();
    };
  }, [results, heat, instant, onTimeline]);

  return (
    <Stage kind="fire" title={title} heat={heat}>
      <div ref={root} className="layer">
        <div className="judge" aria-hidden>
          {[...'JUDGE'].map((c) => (
            <span key={c} data-c={c}>{c}</span>
          ))}
        </div>
        {results.map((r) => (
          <img key={r.id} className="slot" src="/stage/slot.webp" alt="" style={{ width: slotLayout(results.length).width }} />
        ))}
        {results.map((r) => (
          <div key={r.id} className="card">
            <div className="face back" />
            <div className="face front">
              <b className="number" style={{ fontSize: r.value === 100 ? 252 : 352 }}>{r.value}</b>
            </div>
          </div>
        ))}
        {results.map((r) => (
          <Plate key={r.id} name={r.name} />
        ))}
        <div className="banner">
          <span style={{ fontSize: fitSize(title, 600, 70) }}>{title}</span>
        </div>
        <div className="total">
          <div className="face back" />
          <div className="face front">
            <b style={{ fontSize: total >= 1000 ? 190 : 268 }}>{total}</b>
          </div>
          <div className="face front cover" />
        </div>
      </div>
    </Stage>
  );
}

export const Plate = ({ name }: { name: string }) => (
  <div className="plate">
    <span style={squeeze(name, 330, 72)}>{name}</span>
  </div>
);
