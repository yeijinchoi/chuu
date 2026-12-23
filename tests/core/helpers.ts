import { textable } from '../../src/core/afternoon';
import { dayDef } from '../../src/core/data';
import { Session } from '../../src/core/session';
import type { Ask, DayPerson, GameEvent, State } from '../../src/core/types';

/** 이 물음에 고를 수 있는 답 전부 */
export function answers(s: State, ask: Ask): string[] {
  switch (ask.kind) {
    case 'note': case 'report': case 'returned': case 'week': case 'caption': case 'coda': return ['ok'];
    case 'texting': return ['finish', ...textable(s).flatMap((c) => ['arrival', 'private', 'greeting'].map((t) => `${c}:${t}`))];
    case 'choice': return ask.options.filter((o) => !o.why).map((o) => o.id);
    case 'offer': return ask.products;
    case 'drawer': return ask.items.length === 1 ? [...ask.items, 'none'] : [...ask.items];
    case 'act': return ['done', 'cancel'];
    case 'reply': return ['close', 'send'];
    case 'end': return [];
  }
}

/** n일차 다음 날의 첫 새 손님 앞. 맡긴 물건을 찾으러 온 손님은 그 앞에 다녀간다 */
export const NEXT = { 1: 'oh.greet', 2: 'cha.greet', 3: 'lee.greet', 4: 'yeom.greet', 5: 'gitae.greet', 6: 'hwangbo.greet' } as const;
/** 어디까지 할까: 숫자 n = n일차를 마치고 다음 날 아침(문자 영업 앞)까지, 물음 id = 그 물음 앞까지 */
export type Until = 1 | 2 | 3 | 4 | 5 | 6 | string;
const reached = (s: State, ask: Ask, until: Until): boolean =>
  typeof until === 'number' ? s.day === until + 1 && !/^(d\d\.)?(returned|photo)\b/.test(ask.id) : ask.id === until;

/** play의 oldDays에 넣는다: 이레 내내 낮추기 전의 목표로 센 판. 손님이 넘어가거나 새벽 근무에서 빠지는 장면을 볼 때 쓴다 */
export const OLD = 7;

type Picks = Record<string, string | string[]>;
/** 정해 둔 답이 있으면 그 답, 없으면 기본 답으로 간다. oldDays를 주면 그날까지는 낮추기 전의 목표로 센다. pick의 키는 물음 id (뒤 번호는 떼고 찾는다) */
export function play(pick: Picks, until: Until = 1, oldDays = 0): { g: Session; events: GameEvent[] } {
  const name = '정연', seed = 1;
  const g = new Session(name, seed, oldDays);
  const events = [...g.begin()];
  const queue = new Map(Object.entries(pick).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  for (let n = 0; n < 1000 && g.ask && g.ask.kind !== 'end' && !reached(g.state, g.ask, until); n++) {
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
  'baek.fit': 'hand', 'marsh.fit': 'hand', 'baek.drawer': 'gloves', 'marsh.drawer': 'necklace', 'd2.reply': 'close', 'd3.reply': 'close', 'd4.reply': 'close', 'd5.reply': 'close', 'd6.reply': 'close', 'd7.reply': 'close', reply: 'close', act: 'done',
  'oh.greet': 'bright', 'oh.serve': 'choco', 'yoon.greet': 'nod', 'park.greet': 'bright', 'heosu.greet': 'nod', 'heosu.fit': 'offer', 'heosu.drawer': 'tie', 'heosu.pack': 'none',
  'heosu.sure': 'yes', 'heosu.deal': 'back', 'baek.again': 'back', 'marsh.again': 'back', 'heosu.again': 'back',
  'cha.greet': 'direct', 'song.greet': 'direct', 'song.serve': 'water', 'do.greet': 'nod',
  'sleeper.greet': 'nod', 'sleeper.drawer': 'pajama', 'faceless.greet': 'nod', 'faceless.drawer': 'coat', 'corner.greet': 'direct', 'corner.drawer': 'watch', 'corner.pack': 'none',
  'sleeper.deal': 'back', 'faceless.deal': 'back', 'corner.deal': 'back', 'heosu.door': 'back', 'sleeper.door': 'back', 'faceless.door': 'back',
  'lee.greet': 'bright', 'jamie.greet': 'bright', 'ma.greet': 'direct', 'colour.greet': 'nod', 'colour.drawer': 'box', 'actor.greet': 'nod', 'actor.drawer': 'cape', 'rain.greet': 'nod', 'rain.tea': 'none', 'rain.talk': 'none', 'rain.drawer': 'umbrella',
  'sleeper.again': 'back', 'faceless.again': 'back', 'corner.again': 'back', 'colour.deal': 'back', 'actor.deal': 'back', 'rain.deal': 'back', 'colour.door': 'back', 'actor.door': 'back', 'rain.door': 'back',
  'yeom.greet': 'nod', 'bang.greet': 'bright', 'noh.greet': 'direct', 'actor.again': 'back', 'rain.again': 'back',
  'beyond.greet': 'nod', 'beyond.probe1': 'budget', 'beyond.drawer': 'shoes', 'beyond.deal': 'back', 'beyond.door': 'back',
  'cylinder.greet': 'nod', 'cylinder.probe1': 'item', 'cylinder.probe2': 'watch', 'cylinder.drawer': 'suitcase', 'cylinder.deal': 'back', 'cylinder.door': 'back',
  'cats.greet': 'nod', 'cats.drawer': 'key', 'cats.pack': 'gold', 'cats.deal': 'back', 'cats.door': 'back',
  'gitae.greet': 'direct', 'jang.greet': 'bright', 'shin.greet': 'nod', 'beyond.again': 'back', 'cylinder.again': 'back', 'cats.again': 'back',
  'shades.greet': 'nod', 'shades.fit': 'hand', 'shades.drawer': 'glasses', 'shades.deal': 'back', 'shades.door': 'back',
  'sprout.greet': 'bright', 'sprout.pack': 'soil', 'sprout.drawer': 'pot', 'sprout.deal': 'back', 'sprout.door': 'back',
  'shades.again': 'back', 'sprout.again': 'back', 'echo.again': 'back',
  'hwangbo.greet': 'nod', 'seojin.greet': 'nod', 'jung.greet': 'nod',
  'tag.greet': 'nod', 'tag.probe1': 'item', 'tag.probe2': 'watch', 'tag.drawer': 'nametag', 'tag.deal': 'back',
  'mirror.greet': 'nod', 'mirror.probe1': 'item', 'mirror.probe2': 'use', 'mirror.drawer': 'charger', 'mirror.deal': 'back',
  'echo.greet': 'direct', 'echo.talk': 'none', 'echo.drawer': 'earphone', 'echo.deal': 'back', 'echo.door': 'back',
};
function DEFAULT(ask: Ask, all: string[]): string {
  if (ask.kind === 'texting') return 'finish';
  if (ask.kind === 'offer') return dayDef(ask.id.split('.')[0] as DayPerson).offers.perfect;
  if (ask.kind === 'act') return 'done';
  const id = ask.id.replace(/\d+$/, '').replace(/^d\d\.(?=[a-z]+\.)/, '');
  if (id === 'jin.addon') return 'none';
  if (id === 'gitae.close' || id === 'jung.close') return 'pay';
  if (id.endsWith('.close')) return 'red';
  return BEST[ask.id] ?? BEST[id] ?? all[0] as string;
}
