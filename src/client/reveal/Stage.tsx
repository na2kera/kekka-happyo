// 1920×1080 の舞台。画面に合わせて全体を拡大・縮小する。

import { useEffect, useState, type ReactNode } from 'react';
import { Fire } from './Fire.tsx';
import type { Light } from './gl.ts';
import { Led } from './Led.tsx';
import { fitSize } from '../lib/text.ts';
import './stage.css';

const scaleNow = () => Math.min(innerWidth / 1920, innerHeight / 1080);

export function Stage({ kind, title, light, children }: { kind: 'fire' | 'night'; title: string; light: Light; children: ReactNode }) {
  const [scale, setScale] = useState(scaleNow);
  useEffect(() => {
    const on = () => setScale(scaleNow());
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return (
    <div className="viewport">
      <div className={`stage ${kind}`} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div className="window">
          <Fire kind={kind} light={light} />
        </div>
        <img className="frame" src={kind === 'fire' ? '/stage/frame.webp' : '/stage/frame-blue.webp'} alt="" />
        <Led kind={kind} light={light} />
        <div className="topic">
          <b>結果発表</b>
          <span style={{ fontSize: fitSize(title, 1000, 50) }}>{title}</span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** 下段の枠の位置。1つの枠の幅と、中心の x。 */
export function slotLayout(n: number) {
  const width = Math.min(164, 1500 / n - 8);
  const cardHeight = (width * 860) / 1200;
  const plateY = 880;
  const plateHeight = (width * 104) / 365;
  return { width, plateY, slotY: plateY - width * 0.26, cardY: plateY - plateHeight / 2 - 4 - cardHeight / 2, x: (i: number) => 960 + (i - (n - 1) / 2) * (width + 8) };
}
