import { textable } from '../../src/core/afternoon';
import { Session } from '../../src/core/session';
import type { Ask, GameEvent, State } from '../../src/core/types';

/** 이 물음에 고를 수 있는 답 전부 */
export function answers(s: State, ask: Ask): string[] {
  switch (ask.kind) {
    case 'note': case 'report': case 'returned': return ['ok'];
    case 'texting': return ['finish', ...textable(s).flatMap((c) => ['arrival', 'private', 'greeting'].map((t) => `${c}:${t}`))];
    case 'choice': return ask.options.filter((o) => !o.why).map((o) => o.id);
    case 'offer': return ask.products;
    case 'drawer': return ask.items.length === 1 ? [...ask.items, 'none'] : [...ask.items];
    case 'act': return ['done', 'cancel'];
    case 'reply': return ['close', 'send'];
    case 'end': return [];
  }
}

/** 어디까지 할까: 1 = 2일차 아침 장면까지, 2 = 3일차 아침 장면까지(지금은 끝), 물음 id = 그 물음 앞까지 */
export type Until = 1 | 2 | string;
const reached = (s: State, ask: Ask, until: Until): boolean =>
  until === 1 ? s.day === 2 && !ask.id.startsWith('returned.') && ask.id !== 'photo' : ask.id === until;

type Picks = Record<string, string | string[]>;
/** 정해 둔 답이 있으면 그 답, 없으면 기본 답으로 간다. pick의 키는 물음 id (뒤 번호는 떼고 찾는다) */
export function play(pick: Picks, until: Until = 1): { g: Session; events: GameEvent[] } {
  const name = '정연', seed = 1;
  const g = new Session(name, seed);
  const events = [...g.begin()];
  const queue = new Map(Object.entries(pick).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  for (let n = 0; n < 600 && g.ask && g.ask.kind !== 'end' && !reached(g.state, g.ask, until); n++) {
    const ask = g.ask;
    const all = answers(g.state, ask);
    const list = queue.get(ask.id) ?? queue.get(ask.id.replace(/\d+$/, ''));
    let a = list && list.length > 0 ? list.shift() as string : undefined;
    if (a !== undefined && !all.includes(a)) throw new Error(`${ask.id}: 고를 수 없는 답 ${a} (${all.join(',')})`);
    a ??= DEFAULT(ask, all);
    events.push(...g.answer(a));
  }
  return { g, events };
}

/** 기본 답: 실수 없이 다 맞히는 길 */
const BEST: Record<string, string> = {
  'hanyeoreum.greet': 'bright', 'kang.greet': 'direct', 'jin.greet': 'nod', 'jin.serve': 'water', 'baek.greet': 'nod', 'marsh.greet': 'nod',
  'baek.fit': 'hand', 'marsh.fit': 'hand', 'baek.drawer': 'gloves', 'marsh.drawer': 'necklace', 'd2.reply': 'close', reply: 'close', act: 'done',
  'oh.greet': 'bright', 'oh.serve': 'choco', 'yoon.greet': 'nod', 'park.greet': 'bright', 'heosu.greet': 'nod', 'heosu.fit': 'offer', 'heosu.drawer': 'tie', 'heosu.pack': 'none',
  'heosu.sure': 'yes', 'heosu.deal': 'back', 'baek.again': 'back', 'marsh.again': 'back',
};
const PERFECT = ['luna_tote_beige', 'tailored_suit', 'blackpearl_ear', 'luna_tote_rose', 'garden_scarf', 'petite_pearl_ring'];
function DEFAULT(ask: Ask, all: string[]): string {
  if (ask.kind === 'texting') return 'finish';
  if (ask.kind === 'offer') return ask.products.find((p) => PERFECT.includes(p) && !(p === 'luna_tote_beige' && ask.id.startsWith('oh.'))) as string;
  if (ask.kind === 'act') return 'done';
  const id = ask.id.replace(/\d+$/, '');
  if (id === 'jin.addon') return 'none';
  if (id.endsWith('.close')) return 'red';
  return BEST[ask.id] ?? BEST[id] ?? all[0] as string;
}
