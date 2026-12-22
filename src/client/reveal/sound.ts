// 効果音。音源ファイルは使わず、その場で合成する。

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let limiter: DynamicsCompressorNode | null = null;
let unlocked = false;
const listeners = new Set<() => void>();

/** 音を鳴らせる状態か（画面に一度も触れていないと、ブラウザは音を鳴らさない）。 */
export const soundOn = () => ctx?.state === 'running';
export const onSoundChange = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

/** ボタンを押したときに呼ぶ（ブラウザは、操作のあとでないと音を鳴らせない）。 */
export function unlockSound(): void {
  unlocked = true;
  try {
    setup();
    resume();
  } catch {
    // 音が使えなくても、発表は始める
  }
}

const resume = () => void ctx?.resume().catch(() => {});

// 別のアプリから戻ったときに、止まった音を戻す
const wake = () => {
  if (unlocked && document.visibilityState === 'visible' && ctx?.state !== 'running') resume();
};
document.addEventListener('visibilitychange', wake);
window.addEventListener('pageshow', wake);

/** 前の再生の音を、短く絞って止める。 */
export function resetSound(): void {
  if (ctx === null || limiter === null) return;
  const old = out;
  if (old !== null) {
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    setTimeout(() => old.disconnect(), 300);
  }
  out = ctx.createGain();
  out.gain.value = 0.7;
  out.connect(limiter);
}

function setup(): void {
  if (ctx === null) {
    ctx = new AudioContext();
    ctx.addEventListener('statechange', () => {
      wake();
      listeners.forEach((l) => l());
    });
    limiter = ctx.createDynamicsCompressor();
    limiter.connect(ctx.destination);
    resetSound();
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
}

function envelope(at: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out!);
  return g;
}

function hiss(delay: number, type: BiquadFilterType, from: number, to: number, peak: number, attack: number, decay: number): void {
  const at = ctx!.currentTime + delay;
  const src = ctx!.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx!.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  src.connect(f).connect(envelope(at, peak, attack, decay));
  src.start(at, Math.random());
  src.stop(at + attack + decay + 0.05);
}

function tone(delay: number, type: OscillatorType, from: number, to: number, peak: number, attack: number, decay: number): void {
  const at = ctx!.currentTime + delay;
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  o.connect(envelope(at, peak, attack, decay));
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}

const brass = (delay: number, notes: number[], length: number) => {
  for (const n of notes) for (const detune of [0.997, 1.003]) tone(delay, 'sawtooth', n * detune, n * detune, 0.07, 0.02, length);
};

const SOUNDS = {
  title: () => (tone(0, 'sine', 90, 38, 0.9, 0.01, 1.4), hiss(0, 'highpass', 5000, 2500, 0.25, 0.01, 1.6), brass(0.02, [110, 164.8, 220], 1.8)),
  /** 題字が1文字回る */
  turn: () => (hiss(0, 'bandpass', 1800, 4200, 0.16, 0.05, 0.14), tone(0.05, 'triangle', 1250, 900, 0.05, 0.004, 0.12)),
  shatter: () => (hiss(0, 'bandpass', 900, 7000, 0.5, 0.05, 0.5), tone(0, 'triangle', 1400, 300, 0.15, 0.01, 0.4)),
  slot: () => tone(0, 'triangle', 520, 340, 0.22, 0.004, 0.09),
  whoosh: () => hiss(0, 'bandpass', 400, 2600, 0.4, 0.12, 0.18),
  /** 溜めの連打 */
  roll: () => {
    for (let i = 0; i < 14; i++) tone(i * 0.045, 'sine', 120, 70, 0.12 + i * 0.016, 0.004, 0.06);
  },
  hit: () => (tone(0, 'sine', 150, 45, 0.95, 0.005, 0.5), hiss(0, 'highpass', 6000, 3500, 0.32, 0.004, 0.5), brass(0, [220, 277.2, 329.6], 0.55)),
  land: () => (tone(0, 'square', 200, 80, 0.14, 0.004, 0.1), hiss(0, 'lowpass', 1800, 300, 0.3, 0.004, 0.1)),
  total: () => {
    tone(0, 'sine', 120, 32, 1, 0.005, 1.6);
    hiss(0, 'highpass', 4500, 2000, 0.4, 0.005, 2.4);
    brass(0, [220, 277.2, 329.6, 440], 0.35);
    brass(0.3, [246.9, 311.1, 370, 493.9], 0.3);
    brass(0.58, [293.7, 370, 440, 587.3], 1.8);
  },
} as const;

export function play(name: keyof typeof SOUNDS): void {
  if (ctx?.state === 'running') SOUNDS[name]();
}
