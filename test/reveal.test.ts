import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/reveal/Stage.tsx', () => ({ Stage: null }));
vi.mock('../src/client/reveal/sound.ts', () => ({ play: null }));
const { spinFaces, winners } = await import('../src/client/reveal/ChoiceReveal.tsx');

describe('柱の回転で見える面', () => {
  it('最後は選んだもの。続けて同じ面は出ず、必ずほかの選択肢を通る', () => {
    for (let count = 2; count <= 6; count++)
      for (let v = 0; v < count; v++) {
        const f = spinFaces(v, count);
        expect(f.at(-1)).toBe(v);
        expect(f.length).toBeGreaterThan(1);
        f.forEach((c, i) => (expect(c).not.toBe(f[i + 1]), expect(c).toBeLessThan(count)));
      }
  });
});
it('最多の選択肢。同数なら全部', () => {
  expect(winners([0, 1, 1])).toEqual(new Set([1]));
  expect(winners([0, 1, 1, 0, 2])).toEqual(new Set([0, 1]));
});
