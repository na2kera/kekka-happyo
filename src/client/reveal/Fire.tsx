// 額縁の中の炎。WebGL で描く（使えなければ暗い背景のまま）。

import { useEffect, useRef } from 'react';

export type Heat = { value: number };
type Props = { kind: 'fire' | 'night'; heat: Heat };

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `
precision highp float;
uniform vec2 res; uniform float t; uniform float heat; uniform float night;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
// 尾根の形の雑音。炎の舌のような細い筋になる
float ridge(vec2 p){ float a=.55,s=0.; for(int i=0;i<4;i++){ float n=1.-abs(noise(p)*2.-1.); s+=a*n*n*n; p=mat2(1.5,1.1,-1.1,1.5)*p+3.1; a*=.5; } return s; }
void main(){
  vec2 uv=gl_FragCoord.xy/res; vec2 p=vec2(uv.x*res.x/res.y,uv.y);
  float sp=mix(.55,.16,night);
  vec2 w=vec2(fbm(p*2.2+vec2(0.,-t*sp)),fbm(p*2.2+vec2(5.2,-t*sp*1.3)))-.5;
  vec2 q=p*vec2(3.1,1.15)+w*1.35+vec2(0.,-t*sp*1.7);
  float f=ridge(q)*1.15+fbm(q*2.3+w)*.35;
  float base=1.-smoothstep(0.,.65,uv.y); // 下ほど熱い
  float mask=mix(.30,1.,smoothstep(.22,.66,fbm(p*vec2(2.4,1.)+vec2(t*.05,-t*sp*.5))+.15*heat+.16*base));
  f=smoothstep(.27,1.16,f*mask*(.80+.42*heat)+.15*heat*mask+.13*base);
  // 赤 → 橙 → 黄。夜は紺の地に、赤と紫の筋
  vec3 fire=mix(vec3(.085,.012,.008),vec3(.80,.02,.01),smoothstep(0.,.42,f));
  fire=mix(fire,vec3(1.,.27,.03),smoothstep(.42,.86,f)); fire=mix(fire,vec3(1.,.72,.26),smoothstep(.78,1.04,f));
  float hue=smoothstep(.35,.65,fbm(p*1.1+9.+t*.04));
  vec3 tint=mix(vec3(1.,.03,.12),vec3(.58,.04,.88),smoothstep(.35,.8,hue));
  vec3 dark=mix(vec3(.02,.02,.12),vec3(.05,.045,.27),fbm(p*1.5-t*.03));
  // 夜の炎は面にせず、細い筋だけを見せる
  float r=ridge(p*vec2(1.5,2.1)+w*2.2+vec2(t*.05,-t*.22)); float wisp=pow(smoothstep(.45,1.05,r),2.2);
  float veil=smoothstep(.42,.75,fbm(p*1.4+w*1.5+vec2(0.,-t*.1)));
  vec3 nightc=dark+tint*(veil*(.10+.62*heat)+wisp*(.40+1.2*heat))+vec3(1.,.04,.14)*f*.42*heat+vec3(1.,.55,.6)*wisp*wisp*heat*.6;
  vec3 c=mix(fire,nightc,night);
  // 火の粉
  for(int i=0;i<3;i++){ float k=float(i); vec2 g=p*(7.+k*4.); g.y-=t*(1.6+k*.7); g.x+=sin(t*.8+g.y*.7+k)*.35; vec2 id=floor(g);
    float h=hash(id+k*17.); if(h>.9-.06*heat){ vec2 o=fract(g)-.5-(vec2(hash(id+1.3),hash(id+7.7))-.5)*.6; o.y*=.55;
      float b=smoothstep(.13,.0,length(o))*(.5+.5*sin(t*9.+h*90.)); c+=mix(vec3(1.,.55,.15),vec3(1.,.55,.8),night)*b*.95; } }
  gl_FragColor=vec4(c,1.);
}`;

export function Fire({ kind, heat }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    let stop = start(el, kind, heat);
    const lost = (e: Event) => (e.preventDefault(), stop());
    const back = () => void (stop = start(el, kind, heat));
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', back);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', back);
      stop();
    };
  }, [kind, heat]);
  // 炎は細部が要らないので、小さく描いて引き伸ばす
  return <canvas ref={canvas} className="fire" width={960} height={500} />;
}

/** 描き始めて、止める関数を返す。 */
function start(canvas: HTMLCanvasElement, kind: Props['kind'], heat: Heat): () => void {
  const none = () => {};
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (gl === null) return none;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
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
    gl.enableVertexAttribArray(gl.getAttribLocation(program, 'p'));
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(program, n);
    gl.uniform2f(u('res'), canvas.width, canvas.height);
    gl.uniform1f(u('night'), kind === 'night' ? 1 : 0);
    const time = u('t');
    const hot = u('heat');
    let raf = 0;
    const draw = (ms: number) => {
      gl.uniform1f(time, (ms / 1000) % 1000);
      gl.uniform1f(hot, heat.value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
}
