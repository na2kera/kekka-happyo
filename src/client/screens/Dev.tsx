// 開発用。演出を単体で見る（公開版には入らない）。
//   /dev/score?n=9&t=12.5   t 秒の場面で止める（t なしなら再生する）
//   /dev/choice?n=9&k=3     k は選択肢の数（4つ以上なら、1人ずつ違うものを選ぶ）

import { useCallback, useState } from 'react';
import { ChoiceReveal } from '../reveal/ChoiceReveal.tsx';
import { ScoreReveal } from '../reveal/ScoreReveal.tsx';

const NAMES = ['たろう', 'はなこ', 'けんた', 'みさき', 'りょう', 'ゆうき', 'あおい', 'だいちゃんマン', 'さくら・もえ', 'ABCDEFGHIJ'];
const CHOICES = ['バナナ軍団', 'みかん組', 'ぶどうズ', 'りんごチーム', 'もも', 'いちご同盟'];
const SCORES = [97, 96, 98, 96, 98, 93, 97, 96, 96, 100];
const PICKS = [1, 0, 2, 2, 1, 1, 1, 1, 2, 0];

export default function Dev({ path }: { path: string }) {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number) => Number(q.get(k) ?? d);
  const [k] = useState(() => num('k', 3));
  const [results] = useState(() => NAMES.slice(0, num('n', 9)).map((name, i) => ({ id: String(i), name, value: path.endsWith('score') ? SCORES[i]! : k > 3 ? i % k : PICKS[i]! % k })));
  const onTimeline = useCallback((tl: gsap.core.Timeline) => {
    (window as unknown as { tl: unknown }).tl = tl;
    const t = new URLSearchParams(location.search).get('t');
    if (t !== null) tl.pause(Number(t));
  }, []);
  const props = { title: q.get('title') ?? 'モノマネ王者は？', results, instant: false, onDone: () => {}, onTimeline };
  return path.endsWith('score') ? <ScoreReveal {...props} /> : <ChoiceReveal {...props} choices={CHOICES.slice(0, k)} />;
}
