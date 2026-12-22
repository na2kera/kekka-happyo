// WebGL で面いっぱいに模様を描く、Fire と Led の共通部分。

import { useEffect, type RefObject } from 'react';

/** 舞台の光の強さ。演出の時間表（GSAP）が動かし、炎と左右の光が毎コマ読む。 */
export type Light = {
  /** 炎の強さ */
  value: number;
  /** 左右の光。0 = ふだんの模様、1 = 上から下まで光りきる */
  led?: number;
  /** 炎の輪。得点では一周する進み具合 0〜1、選択肢では 1 のときだけ、ときどき回る */
  ring?: number;
  /** 斜めの切り替えの進み具合 0〜1（0 = 題字の炎、1 = 発表中の炎） */
  wipe?: number;
};

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const COMMON = `
precision highp float;
uniform vec2 res; uniform float t; uniform float night; uniform float heat; uniform float led; uniform float ring; uniform float wipe;
// a から b へなめらかに 0〜1。組み込みの smoothstep は a > b のときの結果が決まっていないので、自前で持つ
float ramp(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
// 尾根の形の雑音。炎の舌のような細い筋になる
float ridge(vec2 p){ float a=.55,s=0.; for(int i=0;i<4;i++){ float n=1.-abs(noise(p)*2.-1.); s+=a*n*n*n; p=mat2(1.5,1.1,-1.1,1.5)*p+3.1; a*=.5; } return s; }
`;

type Options = { frag: string; night: boolean; light: Light; alpha: boolean; after?: ((canvas: HTMLCanvasElement) => void) | undefined };

/** canvas に描き続ける。描画の土台が失われたら、戻ったときに作り直す。 */
export function useShader(ref: RefObject<HTMLCanvasElement | null>, { frag, night, light, alpha, after }: Options): void {
  useEffect(() => {
    const el = ref.current!;
    const begin = () => start(el, { frag, night, light, alpha, after });
    let stop = begin();
    const lost = (e: Event) => (e.preventDefault(), stop());
    const back = () => void (stop = begin());
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', back);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', back);
      stop();
    };
  }, [ref, frag, night, light, alpha, after]);
}

/** 描き始めて、止める関数を返す。WebGL が使えなければ何も描かない。 */
function start(canvas: HTMLCanvasElement, { frag, night, light, alpha, after }: Options): () => void {
  const none = () => {};
  const gl = canvas.getContext('webgl', { alpha, antialias: false, powerPreference: 'high-performance' });
  if (gl === null) return none;
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, COMMON + frag]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(sh));
      return none;
    }
    gl.attachShader(program, sh);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const u = (n: string) => gl.getUniformLocation(program, n);
  gl.uniform2f(u('res'), canvas.width, canvas.height);
  gl.uniform1f(u('night'), night ? 1 : 0);
  const [time, heat, led, ring, wipe] = [u('t'), u('heat'), u('led'), u('ring'), u('wipe')];
  let raf = 0;
  let [last, slow, count] = [0, 0, 0];
  const draw = (ms: number) => {
    // 描画が間に合わない端末では、細かさを落としてなめらかさを保つ
    const gap = ms - last;
    last = ms;
    if (gap < 1000) (count++, (slow += gap));
    if (count === 40) {
      if (slow / count > 25 && canvas.width > 400) {
        canvas.width = Math.round(canvas.width * 0.7);
        canvas.height = Math.round(canvas.height * 0.7);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(u('res'), canvas.width, canvas.height);
      }
      count = slow = 0;
    }
    gl.uniform1f(time, (ms / 1000) % 1000);
    gl.uniform1f(heat, light.value);
    gl.uniform1f(led, light.led ?? 0);
    gl.uniform1f(ring, light.ring ?? 0);
    gl.uniform1f(wipe, light.wipe ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    after?.(canvas);
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(raf);
}
