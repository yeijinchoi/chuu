import { toLines } from './lines';
import { SCORE, VIOLATION, clamp } from './rules';
import type { Ask, CutId, Flow, Message, Option, PersonId, Probe, State, Step } from './types';

// 이야기를 이루는 작은 부품. 낮(afternoon.ts)·밤(dawn.ts)·아침(story.ts)이 함께 쓴다.

/** 몇 번째 줄에서 컷씬 창을 띄우는가. 글이 아니라 줄 순서로 정한다 (편집기로 문장을 고쳐도 어긋나지 않게) */
export type Cues = Readonly<Record<number, CutId>>;

/** 컷씬은 그 줄을 읽는 동안만 떠 있고, 다음 줄이나 물음에서 닫힌다 */
export function* say(s: State, raw: readonly string[], cues: Cues = {}): Flow {
  for (const [i, r] of raw.entries()) {
    const cut = cues[i] ?? null;
    if (cut !== s.cut) { s.cut = cut; yield { type: 'cut' }; }
    for (const line of toLines([r], s.name)) {
      s.lastLine = line;
      yield { type: 'line', line };
    }
  }
}
export function* ask(a: Ask): Flow<string> { return yield { type: 'ask', ask: a }; }
export const opts = (...ids: string[]): Option[] => ids.map((id) => ({ id }));
export const choose = (id: string, menu: string, options: Option[], prompt?: string): Flow<string> =>
  ask({ id, kind: 'choice', menu, options, ...(prompt ? { prompt } : {}) });

export function* clock(s: State, at: string): Flow { s.clock = at; yield { type: 'clock' }; }
export function* scene(s: State, p: Partial<Pick<State, 'slip' | 'mark' | 'breath' | 'fog' | 'gray'>>): Flow { Object.assign(s, p); yield { type: 'scene' }; }
/** 업무폰의 배터리를 바꾼다 */
export function* power(s: State, to: number | null): Flow { s.power = to; yield { type: 'power' }; }
export function* step(s: State, to: Step): Flow { if (s.visitor) { s.visitor.step = to; yield { type: 'step', step: to }; } }
export function* like(s: State, delta: number): Flow {
  const v = s.visitor;
  if (!v || delta === 0) return;
  v.affinity = clamp(v.affinity + delta);
  yield { type: 'affinity', value: v.affinity, delta };
}
export function* look(s: State, id: string): Flow { if (s.visitor && s.visitor.look !== id) { s.visitor.look = id; yield { type: 'look', look: id }; } }
export function* enter(s: State, id: PersonId, sprite: string, o: { affinity?: number; night?: boolean; passing?: boolean; step?: Step; outside?: boolean; whole?: boolean } = {}): Flow {
  s.visitor = { id, look: sprite, step: o.step ?? 'greet', affinity: clamp(o.affinity ?? 0), night: o.night ?? false, passing: o.passing ?? false, ...(o.outside ? { outside: true } : {}), ...(o.whole ? { whole: true } : {}) };
  yield { type: 'enter', id, look: sprite };
}
/** 퇴장 지문은 손님이 있을 때, 속마음은 나간 뒤에 */
export function* leave(s: State, lines: readonly string[], cues: Cues = {}): Flow {
  const think = lines.filter((l) => l.startsWith('(속마음)'));
  yield* say(s, lines.filter((l) => !think.includes(l)), cues);
  s.visitor = null;
  yield { type: 'leave' };
  yield* scene(s, { slip: null, mark: null, gray: { ...s.gray, light: false } });
  yield* say(s, think);
}
export function* message(s: State, m: Omit<Message, 'day' | 'at'>, slow = false): Flow {
  const msg: Message = { ...m, day: s.day, at: s.clock };
  s.messages.push(msg);
  yield { type: 'message', message: msg, slow };
}
export function* violate(s: State, rule: number): Flow {
  s.violations.push({ day: s.day, rule });
  s.calm = clamp(s.calm - VIOLATION);
  yield { type: 'breach', rule };
  yield { type: 'calm', value: s.calm, delta: -VIOLATION };
}
export function* deepen(s: State): Flow { if (s.mark) yield* scene(s, { mark: { ...s.mark, level: Math.min(3, s.mark.level + 1) } }); }

/** 처음 한 번만 알려 주는 말 */
export function* tip(s: State, id: string): Flow {
  if (s.tips.some((x) => x.id === id)) return;
  s.tips.push({ id, day: s.day, at: s.clock });
  yield { type: 'tip', id };
}

/** 1일차 튜토리얼: 처음 해 보는 일 앞에 로즈가 붙여 둔 쪽지. 물음이 아니라서 저장 기록에는 남지 않는다 */
export function* guide(s: State, id: string): Flow { if (s.day === 1) yield* tip(s, id); }

/** 넷 중 둘을 묻는다 */
export function* probing(s: State, id: PersonId, answers: Record<string, string[]>, after: (q: Probe) => Flow, pre = '', cuts: Partial<Record<Probe, Cues>> = {}): Flow {
  const asked: Probe[] = (s.asked[id] = []);
  for (let i = 0; i < SCORE.probes; i++) {
    const options = (['item', 'use', 'budget', 'watch'] as Probe[]).map((q): Option => (asked.includes(q) ? { id: q, why: 'asked' } : { id: q }));
    const q = (yield* choose(`${pre}${id}.probe${i + 1}`, 'probe', options)) as Probe;
    yield* say(s, answers[q] ?? [], cuts[q]);
    yield* after(q);
    asked.push(q);
  }
}

/** 씨앗으로 섞는다: 같은 저장이면 카드 순서도 같다 */
export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let a = seed >>> 0;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
