import { sfx } from './sfx';

/**
 * 효과음 다섯 개를 브라우저에서 바로 만들어 낸다(소리 파일은 없다): 문 종소리, 유리 두드림, 문자 진동, 불 꺼짐, 도장.
 * 나머지 이름은 아직 소리가 없다. 끄기는 배경음악과 같은 버튼을 쓴다.
 */
type Voice = (c: AudioContext, out: AudioNode, at: number) => void;

/** 음 하나: 금세 커졌다가 길이만큼 사라진다 */
const tone = (c: AudioContext, out: AudioNode, at: number, o: { hz: number; to?: number; type?: OscillatorType; vol: number; len: number }): void => {
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.hz, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + o.len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.vol, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.len);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + o.len + 0.02);
};
/** 짧은 잡음: 종이나 유리에 닿는 소리 */
const noise = (c: AudioContext, out: AudioNode, at: number, o: { hz: number; vol: number; len: number }): void => {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * o.len), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf;
  f.type = 'bandpass';
  f.frequency.value = o.hz;
  g.gain.value = o.vol;
  src.connect(f).connect(g).connect(out);
  src.start(at);
};

const chime: Voice = (c, out, at) => {
  for (const [i, hz] of [1318.5, 1046.5].entries()) {
    tone(c, out, at + i * 0.16, { hz, vol: 0.22, len: 1.1 });
    tone(c, out, at + i * 0.16, { hz: hz * 2.76, vol: 0.05, len: 0.4 });
  }
};
const tap: Voice = (c, out, at) => {
  for (const i of [0, 0.19]) {
    tone(c, out, at + i, { hz: 1900, to: 1200, type: 'triangle', vol: 0.2, len: 0.09 });
    noise(c, out, at + i, { hz: 3200, vol: 0.5, len: 0.04 });
  }
};
const buzz: Voice = (c, out, at) => {
  for (const i of [0, 0.26]) {
    tone(c, out, at + i, { hz: 155, type: 'square', vol: 0.07, len: 0.19 });
    tone(c, out, at + i, { hz: 78, type: 'triangle', vol: 0.2, len: 0.19 });
  }
};
const dark: Voice = (c, out, at) => {
  noise(c, out, at, { hz: 1100, vol: 0.7, len: 0.05 });
  tone(c, out, at + 0.03, { hz: 190, to: 42, type: 'triangle', vol: 0.28, len: 0.7 });
};
const stamp: Voice = (c, out, at) => {
  tone(c, out, at, { hz: 150, to: 60, vol: 0.5, len: 0.14 });
  noise(c, out, at, { hz: 700, vol: 0.8, len: 0.07 });
};
export const VOICES: Readonly<Record<string, Voice>> = { door_chime: chime, glass_tap: tap, phone_buzz: buzz, msg_recv: buzz, lights_off: dark, blackout: dark, stamp };

const MASTER = 0.5;
/** 같은 소리가 겹쳐 울리지 않게 두는 간격 */
const GAP_MS = 250;

export function connectSounds(audible: () => boolean): () => void {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  const last = new Map<Voice, number>();
  return sfx.subscribe((id) => {
    const voice = VOICES[id];
    if (!voice || !audible() || document.hidden || typeof AudioContext === 'undefined') return;
    const now = performance.now();
    if (now - (last.get(voice) ?? -GAP_MS) < GAP_MS) return;
    last.set(voice, now);
    try {
      if (!ctx || !out) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = MASTER; out.connect(ctx.destination); }
      if (ctx.state === 'suspended') void ctx.resume();
      voice(ctx, out, ctx.currentTime + 0.01);
    } catch { /* 소리를 낼 수 없는 브라우저: 게임은 그대로 간다 */ }
  });
}
