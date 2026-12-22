// 額縁の左右の、光の柱の模様。額縁の画像に重ねて明るくする。

import { useCallback, useRef } from 'react';
import { useShader, type Light } from './gl.ts';

const FRAG = `
float bar(float x,float c,float w){ return ramp(w,w*.35,abs(x-c)); }
// 金の舞台：白と水色のゆらめきが流れ落ち、虹色の帯がゆっくり動く
vec3 holo(vec2 uv){
  vec2 p=vec2(uv.x*1.1,uv.y*6.5);
  float a=ridge(p*vec2(1.6,.62)+vec2(uv.y*2.4,t*.85)); float b=ridge(p*vec2(2.3,.9)+vec2(-uv.y*3.1,t*1.25)+7.);
  float drift=ramp(.38,.72,fbm(vec2(uv.y*2.6+t*.34,t*.16)));
  float web=pow(ramp(.42,1.05,a+.35*b),1.7)*(.25+.95*drift);
  vec3 rainbow=.5+.5*cos(6.2832*(uv.y*1.7+uv.x*.35+t*.09+vec3(0.,.33,.67)));
  vec3 c=rainbow*.20+mix(vec3(.55,.92,1.),vec3(1.),web)*web*1.15;
  float tube=bar(uv.x,.33,.05)+bar(uv.x,.70,.05); float run=pow(.5+.5*sin(uv.y*9.+t*3.2),10.);
  c+=vec3(.55,1.,.92)*tube*run*.7;
  float fill=ramp(-.12,.06,led*1.25-(1.-uv.y)); // 決着で上から光りきる
  return c+fill*(vec3(.50,.80,.92)*.55+web*.8+.18*rainbow)*(.82+.18*sin(t*7.-uv.y*12.));
}
// 青い舞台：3秒ごとに模様が変わって流れ落ちる
vec3 blue(vec2 uv){
  float n=floor(t/3.1); float k=fract(t/3.1); float kind=mod(n,5.); float y=1.-uv.y; float x=uv.x; float m=0.;
  if(kind<1.){ float d=k*1.9-y; m=ramp(0.,.02,d)*ramp(.85,.55,d); m*=.62+.38*step(.12,fract(x*7.))*step(.14,fract(y*62.)); }
  else if(kind<2.){ for(int i=0;i<9;i++){ float f=float(i); vec2 c=vec2(.12+.76*hash(vec2(f,n)),k*2.1-.1-.95*hash(vec2(f,n+4.))); float r=.10+.12*hash(vec2(f,2.)); m+=ramp(r,r*.45,length((vec2(x,y)-c)*vec2(1.,7.))); } }
  else if(kind<3.){ float d=k*2.-y; float s=ridge(vec2(x*4.2+y*3.,y*5.-t*3.4)); m=ramp(.62,1.05,s)*1.5*ramp(0.,.3,d)*ramp(1.2,.6,d); }
  else if(kind<4.){ float d=k*2.-y; for(int i=0;i<3;i++){ float f=float(i); m+=bar(x,.5+.36*sin(y*15.+f*2.1+t*1.6)*cos(y*6.+f),.075); } m*=ramp(0.,.25,d)*ramp(1.2,.7,d); }
  else { float d=k*2.1-y; float v=abs(fract((y+abs(x-.5)*.10-k*2.1)*7.)-.5); m=ramp(.17,.09,v)*ramp(0.,.08,d)*ramp(.62,.35,d); }
  vec3 c=mix(vec3(.02,.22,1.),vec3(.20,.92,1.),clamp(m*.62+.25*y,0.,1.))*m*1.05;
  // 縦の管。上は水色、下は赤
  float tube=bar(x,.33,.035)+bar(x,.70,.035)+.6*bar(x,.52,.025); float low=ramp(.45,.75,y)*(.55+.45*sin(t*.9));
  c+=mix(vec3(.05,.55,1.),vec3(1.,.08,.10),low)*tube*.75;
  float fill=ramp(-.02,.03,led*1.15-y);
  return c+fill*(vec3(.06,.52,.95)+vec3(.12,.36,.10)*step(.14,fract(y*62.)))*(.80+.20*sin(t*6.-y*14.));
}
void main(){
  vec2 uv=gl_FragCoord.xy/res; float px=uv.x*150.;
  vec2 q=vec2(px/92.,uv.y); vec3 c=night>.5?blue(vec2(min(q.x,1.),q.y)):holo(vec2(min(q.x,1.),q.y));
  // 額縁の彫刻の側へは、光がもれるだけにする
  float spill=ramp(150.,84.,px)*.30; float panel=ramp(93.,80.,px);
  gl_FragColor=vec4(c*max(panel,spill),1.);
}`;

export function Led({ kind, light }: { kind: 'fire' | 'night'; light: Light }) {
  const left = useRef<HTMLCanvasElement>(null);
  const right = useRef<HTMLCanvasElement>(null);
  // 右側は、左側を写して CSS で裏返す
  const copy = useCallback((from: HTMLCanvasElement) => right.current?.getContext('2d', { alpha: false })?.drawImage(from, 0, 0, 150, 720), []);
  useShader(left, { frag: FRAG, night: kind === 'night', light, alpha: false, after: copy });
  return (
    <>
      <canvas ref={left} className="led" width={150} height={720} />
      <canvas ref={right} className="led right" width={150} height={720} />
    </>
  );
}
