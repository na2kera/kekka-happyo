// 額縁の中の炎。WebGL で描く（使えなければ暗い背景のまま）。

import { useRef } from 'react';
import { useShader, type Light } from './gl.ts';

const FRAG = `
// 炎の輪。頭が一周し、後ろへ細い筋を引いて消える
float swirl(vec2 p, vec2 c, float r0, float k){
  if(k<=0.||k>=1.) return 0.;
  vec2 d=(p-c)*vec2(1.,1.25); float r=length(d); float a=atan(d.y,d.x)/6.2832;
  float head=k*1.75+.1; float lag=fract(head+a); // 時計回り
  float body=ramp(.0,.03,lag)*pow(1.-lag,1.4)*ramp(k*1.75,k*1.75-.18,lag);
  float n=ridge(vec2(lag*5.-t*.6,r*15.));
  float w=.030+.12*lag; float off=(r-r0-(n-.5)*.10)/w; float band=exp(-off*off);
  return band*body*(.55+1.7*n)*ramp(1.,.80,k);
}
vec3 flame(vec2 uv, vec2 p, float calm){
  float sp=mix(.62,.42,calm); p+=calm*vec2(5.3,2.1);
  vec2 w=vec2(fbm(p*2.2+vec2(0.,-t*sp)),fbm(p*2.2+vec2(5.2,-t*sp*1.3)))-.5;
  vec2 q=p*vec2(3.1,1.15)+w*1.35+vec2(0.,-t*sp*1.7);
  float f=ridge(q)*1.15+fbm(q*2.3+w)*.35;
  float base=1.-ramp(0.,.65,uv.y); // 下ほど熱い
  float mask=mix(.30,1.,ramp(.22,.66,fbm(p*vec2(2.4,1.)+vec2(t*.05,-t*sp*.5))+.15*heat+.16*base));
  // 炎の中の細い舌。明るい所が平らな面にならないようにする
  float lick=ridge(q*vec2(2.3,1.25)+w*3.1+vec2(0.,-t*sp*1.2));
  f=ramp(.27,1.22,f*mask*(.80+.42*heat)+.15*heat*mask+.13*base);
  float g=f*(.60+.62*lick);
  vec3 c=mix(vec3(.075,.010,.008),vec3(.72,.012,.010),ramp(.02,.38,f));
  c=mix(c,vec3(.97,.17,.02),ramp(.34,.70,g)); c=mix(c,vec3(1.,.50,.06),ramp(.62,.86,g)); c=mix(c,vec3(1.,.84,.38),ramp(.82,1.06,g));
  return c*(.74+.5*lick);
}
vec3 aurora(vec2 uv, vec2 p){
  vec2 w=vec2(fbm(p*2.2+vec2(0.,-t*.16)),fbm(p*2.2+vec2(5.2,-t*.21)))-.5;
  float hue=ramp(.35,.65,fbm(p*1.1+9.+t*.04));
  vec3 tint=mix(vec3(1.,.02,.20),vec3(.62,.04,.86),ramp(.48,.95,hue)*(1.-.75*led));
  vec3 dark=mix(vec3(.014,.012,.085),vec3(.045,.035,.23),fbm(p*1.5-t*.03));
  // ときどき、縁から桃色の炎が押し寄せて引く
  float rush=ramp(.35,1.,sin(t*1.7+1.6*sin(t*.31)))*(.35+.65*heat);
  float edge=ramp(.16,.52,length((uv-.5)*vec2(.92,1.)));
  float power=clamp(heat+(rush+led)*edge*.85,0.,1.7);
  float r=ridge(p*vec2(1.5,2.1)+w*2.2+vec2(t*.05,-t*.22)); float wisp=pow(ramp(.45,1.05,r),2.2);
  float fine=ridge(p*vec2(3.4,4.4)+w*4.+vec2(-t*.10,-t*.34)); float hair=pow(ramp(.55,1.05,fine),2.5);
  float veil=ramp(.40,.78,fbm(p*1.4+w*1.5+vec2(0.,-t*.1)));
  float grain=.55+.75*fine;
  vec3 c=dark+led*edge*vec3(.30,.0,.07)*(.4+fine)+tint*(veil*(.06+.80*power)*grain+wisp*(.32+1.15*power)+hair*power*.75);
  return c+vec3(1.,.62,.70)*(wisp*wisp*.7+hair*wisp*1.4)*power;
}
void main(){
  vec2 uv=gl_FragCoord.xy/res; float asp=res.x/res.y; vec2 p=vec2(uv.x*asp,uv.y); vec3 c;
  if(night>.5){
    c=aurora(uv,p);
    // 発表中は、柱の後ろをときどき橙の炎の輪が回る
    float n=floor(t/6.3); float k=fract(t/6.3)*3.4*ring;
    float s=swirl(p,vec2(asp*(.30+.40*hash(vec2(n,3.))),.5),.40,k);
    c+=mix(vec3(1.,.10,.03),vec3(1.,.72,.25),ramp(.35,1.,s))*s*1.25;
  } else {
    float pos=mix(1.30,-.52,wipe)+(.5-uv.y)*.44; float side=uv.x-pos;
    c=flame(uv,p,step(0.,side));
    if(side<0.){ float s=swirl(p,vec2(asp*.5,.56),.36,ring); c=mix(c,mix(vec3(1.,.36,.03),vec3(1.,.93,.55),ramp(.45,1.1,s)),clamp(s*1.5,0.,1.)); }
    else c*=mix(1.,.90,ramp(0.,.02,side));
    // 境目の金の筋
    if(wipe>0.&&wipe<1.){ float l=abs(side+.004); c=mix(c,mix(vec3(.72,.46,.16),vec3(1.,.96,.78),ramp(.010,.001,abs(side+.007))),ramp(.013,.009,l)); c+=vec3(1.,.62,.2)*exp(-l*42.)*.55; }
  }
  // 火の粉。奥の小さい粒と、手前の大きい粒
  for(int i=0;i<4;i++){ float k=float(i); float z=i==3?3.6:7.+k*4.; vec2 g=p*z; g.y-=t*(i==3?1.9:1.6+k*.7); g.x+=sin(t*.8+g.y*.7+k)*.35; vec2 id=floor(g);
    float h=hash(id+k*17.); if(h>(i==3?.86:.88)-.07*heat){ vec2 o=fract(g)-.5-(vec2(hash(id+1.3),hash(id+7.7))-.5)*.6;
      float a=hash(id+4.4)*3.14+t*(hash(id+2.2)-.5)*3.; o=mat2(cos(a),-sin(a),sin(a),cos(a))*o; o.y*=.36+.3*hash(id+9.1);
      float size=(i==3?.055:.13)*(.55+.6*hash(id+5.5)); float b=ramp(size,size*.25,length(o))*(.45+.55*sin(t*9.+h*90.));
      c+=mix(vec3(1.,.50,.14),vec3(1.,.50,.85),night)*max(b,0.)*(i==3?.75:.95); } }
  c*=1.-.32*ramp(.42,.80,length((uv-.5)*vec2(1.,.9))); // 額縁の影
  gl_FragColor=vec4(c,1.);
}`;

export function Fire({ kind, light }: { kind: 'fire' | 'night'; light: Light }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useShader(canvas, { frag: FRAG, night: kind === 'night', light, alpha: false });
  // 炎は細部が要らないので、小さく描いて引き伸ばす
  return <canvas ref={canvas} className="fire" width={960} height={508} />;
}
