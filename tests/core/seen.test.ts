import { describe, expect, it } from 'vitest';
import { SeenLines } from '../../src/ui/seen';
import { sfx } from '../../src/ui/sfx';
import { VOICES, soundPlayer } from '../../src/ui/sounds';

const box = (): { getItem(k: string): string | null; setItem(k: string, v: string): void; n: number } => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem(k, v) { m.set(k, v); this.n++; }, n: 0 };
};

describe('본 대사 기억하기', () => {
  it('넘긴 대사만 본 것으로 치고, 이름을 바꿔 다시 해도 이어진다', () => {
    const b = box();
    const a = new SeenLines(b);
    expect(a.has(null, '정연 님, 오셨어요?', '정연')).toBe(false);
    a.add(null, '정연 님, 오셨어요?', '정연');
    a.flush();
    const next = new SeenLines(b);
    expect(next.has(null, '하나 님, 오셨어요?', '하나')).toBe(true);
    expect(next.has('로즈', '하나 님, 오셨어요?', '하나')).toBe(false);
    expect(next.has(null, '처음 보는 대사', '하나')).toBe(false);
  });
  it('새로 본 것이 없으면 다시 적지 않고, 저장이 막혀도 이번 판에서는 기억한다', () => {
    const b = box();
    const a = new SeenLines(b);
    a.add(null, '가', '');
    a.flush();
    a.add(null, '가', '');
    a.flush();
    expect(b.n).toBe(1);
    const shut = new SeenLines({ getItem: () => null, setItem: () => { throw new Error('막힘'); } });
    shut.add(null, '가', '');
    expect(() => shut.flush()).not.toThrow();
    expect(shut.has(null, '가', '')).toBe(true);
  });
});

describe('효과음', () => {
  it('종소리, 유리, 진동, 불 꺼짐, 도장에 소리가 있다', () => {
    for (const id of ['door_chime', 'glass_tap', 'phone_buzz', 'lights_off', 'stamp']) expect(VOICES[id], id).toBeTypeOf('function');
    expect(new Set(Object.values(VOICES)).size).toBe(5);
    expect(() => sfx.play('door_chime')).not.toThrow();
  });
  it('오디오가 아직 켜지지 않았으면 소리를 쌓지 않고 버린다', () => {
    let made = 0;
    const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const node = () => ({ connect: (x: unknown) => x, start() { made++; }, stop() {}, gain: param, frequency: param });
    const ctx = { state: 'suspended', currentTime: 0, sampleRate: 100, destination: {}, resume: async () => {}, createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createBuffer: () => ({ getChannelData: () => new Float32Array(4) }) };
    const p = soundPlayer(() => ctx as unknown as AudioContext);
    expect(p.play('phone_buzz')).toBe(false); // 아직 누른 적이 없다
    p.unlock();
    expect([p.play('phone_buzz'), p.play('door_chime'), made]).toEqual([false, false, 0]);
    ctx.state = 'running';
    expect(p.play('phone_buzz')).toBe(true);
    expect(made).toBeGreaterThan(0);
    expect(p.play('phone_buzz')).toBe(false); // 바로 겹쳐 울리지 않는다
    ctx.state = 'interrupted';
    expect(p.play('stamp')).toBe(false);
  });
});
