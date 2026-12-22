import { CONTACTS } from '../../src/core/data';
import { Session } from '../../src/core/session';
import type { Ask, GameEvent, State } from '../../src/core/types';

/** 이 물음에 고를 수 있는 답 전부 */
export function answers(s: State, ask: Ask): string[] {
  switch (ask.kind) {
    case 'note': case 'report': case 'returned': return ['ok'];
    case 'texting': return ['finish', ...(s.textsLeft > 0 ? CONTACTS.filter((c) => !s.sent[c]).flatMap((c) => ['arrival', 'private', 'greeting'].map((t) => `${c}:${t}`)) : [])];
    case 'choice': return ask.options.filter((o) => !o.why).map((o) => o.id);
    case 'offer': return ask.products;
    case 'drawer': return ask.items.length === 1 ? [...ask.items, 'none'] : [...ask.items];
    case 'act': return ['done', 'cancel'];
    case 'reply': return ['close', 'send'];
    case 'end': return [];
  }
}

/** 정해 둔 답이 있으면 그 답, 없으면 기본 답으로 끝까지 간다. pick의 키는 물음 id (뒤 번호는 떼고 찾는다) */
export function play(pick: Record<string, string | string[]>, name = '정연', seed = 1): { g: Session; events: GameEvent[] } {
  const g = new Session(name, seed);
  const events = [...g.begin()];
  const queue = new Map(Object.entries(pick).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  for (let n = 0; n < 400 && g.ask && g.ask.kind !== 'end'; n++) {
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
  'baek.fit': 'hand', 'marsh.fit': 'hand', 'baek.drawer': 'gloves', 'marsh.drawer': 'necklace', reply: 'close', act: 'done',
};
const PERFECT = ['luna_tote_beige', 'tailored_suit', 'blackpearl_ear'];
function DEFAULT(ask: Ask, all: string[]): string {
  if (ask.kind === 'texting') return 'finish';
  if (ask.kind === 'offer') return ask.products.find((p) => PERFECT.includes(p)) as string;
  if (ask.kind === 'act') return 'done';
  const id = ask.id.replace(/\d+$/, '');
  if (id === 'jin.addon') return 'none';
  if (id.endsWith('.close')) return 'red';
  return BEST[ask.id] ?? BEST[id] ?? all[0] as string;
}
