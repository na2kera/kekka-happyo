// 得点の発表。時間の割り振りは docs/reveal-spec.md の「得点」の表に合わせている。

import gsap from 'gsap';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Result } from '../../shared/protocol.ts';
import { fitSize, squeeze } from '../lib/text.ts';
import type { Light } from './gl.ts';
import { play, resetSound } from './sound.ts';
import { slotLayout, Stage } from './Stage.tsx';

const CARD = 500;
export const PLATE = 365;
const CENTER_Y = 340;
const START = { value: 0.85, led: 0, ring: 0, wipe: 0 };
/** 題字と札の厚み。同じ形を奥行き方向に重ねて、回したときに側面が見えるようにする。 */
const DEPTH = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];
const EDGE = [-6, -3, 0, 3, 6];
/** 合計の額の、宝石と薔薇の位置（%） */
const GLINTS = [[50, 7], [10, 47], [90, 47], [50, 91], [27, 13], [77, 84]] as const;

export type RevealProps = { title: string; results: Result[]; instant: boolean; onDone: () => void; onTimeline?: (tl: gsap.core.Timeline) => void };

export function ScoreReveal({ title, results: given, instant, onDone, onTimeline }: RevealProps) {
  // 再生中に親が描き直しても、最初の内容のまま続ける
  const [results] = useState(given);
  const [light] = useState<Light>(() => ({ ...START }));
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const total = results.reduce((s, r) => s + r.value, 0);

  useLayoutEffect(() => {
    const L = slotLayout(results.length);
    const g = gsap.context((self) => {
      const all = (q: string) => self.selector!(q) as HTMLElement[];
      const [lits, medals, darks] = [all('.judge .lit'), all('.medal'), all('.dark')];
      const [letters, slots, cards, plates, shines] = [all('.letter'), all('.slot'), all('.card'), all('.plate'), all('.card .number')];
      const small = L.width / CARD;
      const plateSmall = L.width / PLATE;
      const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, onComplete: () => done.current() });

      gsap.set([cards, plates, slots, '.total', '.banner'], { xPercent: -50, yPercent: -50, transformPerspective: 1500 });
      gsap.set([cards, '.total', '.banner'], { visibility: 'hidden' });
      slots.forEach((el, i) => gsap.set(el, { x: L.x(i), y: L.slotY }));
      plates.forEach((el, i) => gsap.set(el, { x: L.x(i), y: L.plateY, scale: plateSmall }));

      // 1. 題字：1文字ずつ順に明るくなる。炎の輪が横切り、斜めの金の筋で背景が切り替わる
      const sweep = (from: number, each: number) =>
        lits.forEach((el, i) => tl.to(el, { opacity: 1, duration: 0.13, ease: 'power1.out' }, from + (i >> 1) * each).to(el, { opacity: 0, duration: 0.34, ease: 'power1.in' }, from + (i >> 1) * each + 0.15));
      tl.call(play, ['title'], 0).from('.judge', { scale: 2.4, autoAlpha: 0, duration: 0.35, ease: 'power3.in' }, 0);
      sweep(0.35, 0.13);
      tl.call(play, ['whoosh'], 1.1)
        .to(light, { ring: 1, duration: 1.15, ease: 'none' }, 0.95)
        .to(light, { wipe: 1, duration: 0.8, ease: 'sine.inOut' }, 1.4);
      sweep(1.3, 0.12);
      // 左から1文字ずつ、縦の軸で1回転する
      letters.forEach((el, i) => {
        const from = 1.8 + i * 0.13;
        tl.to(el, { rotationY: -360, duration: 0.68, ease: 'power1.inOut' }, from).call(play, ['turn'], from + 0.06);
        // 重ねた面は真横から見ると消えるので、その間だけ側面の板を見せる
        const side = el.querySelector('u');
        for (const p of [0.354, 0.646]) tl.set(side, { visibility: 'visible' }, from + 0.68 * (p - 0.045)).set(side, { visibility: 'hidden' }, from + 0.68 * (p + 0.045));
      });
      sweep(2.72, 0.1);
      // 2. 題字が割れて飛び散る
      const burst = 3.5;
      tl.call(play, ['shatter'], burst);
      letters.forEach((el, i) => {
        const d = i - 2;
        tl.to(el, { x: d * 330 + (i % 2 ? 120 : -90), y: i % 2 ? -420 : 380, z: 900, rotationX: 200 + i * 70, rotationY: -360 + d * 130 + 90, duration: 0.42, ease: 'power2.in' }, burst + Math.abs(d) * 0.03);
      });
      tl.set('.judge', { autoAlpha: 0 }, burst + 0.44).to(light, { value: 0.62, duration: 0.8 }, burst);

      // 3. 枠が左から並ぶ
      const line = burst + 0.6;
      results.forEach((_, i) => {
        tl.from([slots[i]!, plates[i]!], { y: '+=260', autoAlpha: 0, duration: 0.3, ease: 'back.out(1.3)' }, line + i * 0.1).call(play, ['slot'], line + i * 0.1 + 0.1);
      });

      // 4〜9. 1人ずつ
      let at = line + results.length * 0.1 + 0.5;
      results.forEach((_, i) => {
        const [card, plate, slot] = [cards[i]!, plates[i]!, slots[i]!];
        const [edges, faces, front] = [card.querySelectorAll('.edge'), card.querySelectorAll('.face'), card.querySelector('.front')!];
        tl.set([card, plate], { zIndex: 20 }, at)
          .set(card, { visibility: 'visible' }, at)
          .call(play, ['whoosh'], at)
          // 札は中央に、暗い状態から大きくなりながら現れる。紋章だけがコインのように回っている
          .fromTo(card, { x: 960, y: CENTER_Y + 26, scale: 0.5, rotationY: -14, rotationZ: 0 }, { y: CENTER_Y, scale: 0.83, rotationY: 0, duration: 0.3, ease: 'power2.out' }, at)
          .fromTo(faces, { filter: 'brightness(0.25)' }, { filter: 'brightness(1)', duration: 0.3, clearProps: 'filter' }, at)
          .fromTo(medals[i]!, { rotationY: 560 }, { rotationY: 0, duration: 0.5, ease: 'power1.out' }, at)
          .to(darks[i]!, { opacity: 0, duration: 0.16 }, at + 0.34)
          // 名前の札は、下段の自分の枠から上がってくる
          .to(plate, { x: 960, y: CENTER_Y + 218, scale: 0.86, duration: 0.3, ease: 'power2.inOut' }, at)
          // 溜め
          .call(play, ['roll'], at + 0.3)
          .to(card, { keyframes: { rotationY: [0, 8, -5, 9] }, scale: 0.86, duration: 0.6, ease: 'sine.inOut' }, at + 0.3)
          // めくり。厚みは回っている間だけ見せる
          .set(edges, { visibility: 'visible' }, at + 0.9)
          .to(card, { rotationY: 180, scale: 1.02, duration: 0.2, ease: 'power1.inOut' }, at + 0.9)
          .to(card, { scale: 1, duration: 0.18 }, at + 1.1)
          .set(edges, { visibility: 'hidden' }, at + 1.1)
          .to(plate, { y: CENTER_Y + 246, scale: 1, duration: 0.2 }, at + 0.9)
          .call(play, ['hit'], at + 1.0)
          .fromTo(shines[i]!, { '--shine': '-40%' }, { '--shine': '140%', duration: 0.6, ease: 'none' }, at + 1.0)
          .fromTo(light, { value: 1 }, { value: 0.62, duration: 0.9, immediateRender: false }, at + 1.0)
          // 収納。すばやく、少し透けながら飛ぶ
          .to([front, plate], { opacity: 0.62, duration: 0.1 }, at + 1.95)
          .to(card, { x: L.x(i), y: L.cardY, scale: small, duration: 0.22, ease: 'power2.in' }, at + 1.95)
          .to(plate, { x: L.x(i), y: L.plateY, scale: plateSmall, duration: 0.22, ease: 'power2.in' }, at + 1.95)
          .to([front, plate], { opacity: 1, duration: 0.06 }, at + 2.13)
          .set(slot, { visibility: 'hidden' }, at + 2.17)
          .set([card, plate], { zIndex: 5 }, at + 2.17)
          .call(play, ['land'], at + 2.14);
        at += 2.85;
      });

      // 10. 題の札：上の奥から、傾いて回りながら出る。少しずつ下がり、最後に下へ収まる
      tl.set('.banner', { visibility: 'visible', x: 960 }, at)
        .call(play, ['whoosh'], at)
        .fromTo('.banner', { y: 230, rotationX: -480, rotationZ: -9, scale: 0.14 }, { y: 412, rotationX: 0, rotationZ: 0, scale: 1.18, duration: 0.5 }, at)
        .to('.banner', { y: 436, scale: 1.12, duration: 0.55, ease: 'none' }, at + 0.5)
        .to('.banner', { y: 645, scale: 1, duration: 0.25, ease: 'power2.inOut' }, at + 1.05);
      // 11. 紋章が落ちてきて回る
      tl.set('.total', { visibility: 'visible', x: 960, y: 372 }, at + 1.35)
        .call(play, ['roll'], at + 1.35)
        .fromTo('.total', { y: 170, scale: 3.6, rotationY: -20 }, { y: 392, scale: 0.9, rotationY: 0, duration: 0.25, ease: 'power3.in' }, at + 1.35)
        .to('.total', { y: 372, scale: 0.95, duration: 0.16 }, at + 1.6)
        .set('.total .edge', { visibility: 'visible' }, at + 1.76)
        .to('.total', { rotationY: 540, duration: 0.8, ease: 'power1.inOut' }, at + 1.76)
        // 1周目は両面とも紋章にしておき、合計が先に見えないようにする
        .set('.total .cover', { visibility: 'hidden' }, at + 2.23)
        .set('.total .edge', { visibility: 'hidden' }, at + 2.56)
        // 12. 合計。左右の光が上から光りきる
        .to('.total', { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1 }, at + 2.5)
        .call(play, ['total'], at + 2.45)
        .fromTo('.total b', { color: '#ffe48a', '--edge': '#ffb300' }, { color: '#ffffff', '--edge': '#e60012', duration: 0.7, ease: 'sine.inOut' }, at + 2.55)
        .to(light, { value: 1, duration: 0.6 }, at + 2.4)
        .to(light, { led: 1, duration: 0.6, ease: 'power1.in' }, at + 2.4)
        // 額の金に光が走り、宝石と薔薇がきらめく
        .fromTo('.total .gleam', { '--shine': '-30%' }, { '--shine': '130%', duration: 0.8, ease: 'none', repeat: 1, repeatDelay: 0.9 }, at + 2.7)
        .fromTo('.glint', { scale: 0, rotation: -40 }, { keyframes: [{ scale: 1, rotation: 10, duration: 0.2, ease: 'power2.out' }, { scale: 0, rotation: 60, duration: 0.45, ease: 'power1.in' }], stagger: { each: 0.24, repeat: 1, repeatDelay: 0.5 } }, at + 2.75)
        .fromTo(shines, { '--shine': '-40%' }, { '--shine': '140%', duration: 0.6, ease: 'none', stagger: 0.07, immediateRender: false }, at + 2.9)
        .to({}, { duration: 0.1 }, at + 5);

      // 結果だけを出すときは、途中の音を鳴らさない
      if (instant) tl.progress(1, true);
      onTimeline?.(tl);
    }, root);
    return () => {
      g.revert();
      Object.assign(light, START);
      resetSound();
    };
  }, [results, light, instant, onTimeline]);

  return (
    <Stage kind="fire" title={title} light={light}>
      <div ref={root} className="layer">
        <div className="judge" aria-hidden>
          {[...'JUDGE'].map((c) => (
            <div key={c} className="letter">
              {DEPTH.map((z) => (
                <i key={z} style={{ transform: `translateZ(${z}px)` }}>{c}</i>
              ))}
              <u />
              {[-34, 34].flatMap((z) => [
                <b key={z} data-c={c} style={{ transform: `translateZ(${z}px)` }}>{c}</b>,
                <b key={`lit${z}`} className="lit" data-c={c} style={{ transform: `translateZ(${z * 1.03}px)` }}>{c}</b>,
              ])}
            </div>
          ))}
        </div>
        {results.map((r) => (
          <img key={r.id} className="slot" src="/stage/slot.webp" alt="" style={{ width: slotLayout(results.length).width }} />
        ))}
        {results.map((r) => (
          <div key={r.id} className="card">
            {EDGE.map((z) => <div key={z} className="edge" style={{ transform: `translateZ(${z}px)` }} />)}
            <div className="face back">
              <div className="dark" />
              <div className="medal" />
            </div>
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
        <div className="clip over">
          <div className="total">
            {EDGE.map((z) => <div key={z} className="edge" style={{ transform: `translateZ(${z * 2}px)` }} />)}
            <div className="face back" />
            <div className="face front">
              <b style={{ fontSize: total >= 1000 ? 190 : 268 }}>{total}</b>
              <div className="gleam" />
              {GLINTS.map(([x, y]) => <div key={`${x} ${y}`} className="glint" style={{ left: `${x}%`, top: `${y}%` }} />)}
            </div>
            <div className="face front cover" />
          </div>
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
