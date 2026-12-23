import { DAY_PEOPLE, STORY, TEMPLATES, dayDef, productById } from './data';
import { ask, choose, clock, enter, guide, leave, like, look, message, opts, power, probing, say, scene, shuffled, step, tip, type Cues } from './parts';
import { CARD_ASK, SCORE, SMALL, VIP_START } from './rules';
import type { CutId, DayPerson, Flow, KeptCard, KeptId, Option, Probe, State, TemplateId } from './types';

// ---------------------------------------------------------------- 문자 영업

/** 오늘 이미 보냈는가 */
export const textedToday = (s: State, id: DayPerson): boolean => s.sent[id]?.day === s.day;
/** 다시 부를 수 있는 VIP: 아직 맡긴 물건이 없는 손님 */
const recallable = (s: State, id: DayPerson): boolean => s.vips.includes(id) && !!dayDef(id).revisit && !s.cards.some((c) => c.who === id);
/** 지금 문자를 보낼 수 있는 손님. 첫날은 고정 손님, 다음 날부터는 다시 부를 VIP, 마지막 날은 그날 오는 고정 손님뿐이다 */
export const textable = (s: State): DayPerson[] =>
  s.textsLeft > 0 ? s.contacts.filter((id) => !textedToday(s, id) && !!dayDef(id).contact?.reply && (s.day === 1 || (s.day === 7 ? DAY_PEOPLE[7].includes(id) : recallable(s, id)))) : [];

export function* texting(s: State, id: string, tipId: string): Flow {
  yield* tip(s, tipId);
  for (;;) {
    const a = yield* ask({ id, kind: 'texting' });
    if (a === 'finish') return;
    const [who, tpl] = a.split(':') as [DayPerson, TemplateId];
    const c = dayDef(who).contact?.reply;
    const text = TEMPLATES.find((x) => x.id === tpl)?.text.replace(/\{name\}/g, s.name);
    if (!c || !text) continue;
    s.sent[who] = { day: s.day, tpl };
    s.textsLeft--;
    s.liking[who] = tpl === c.likes ? SCORE.textLiked : tpl === c.dislikes ? SCORE.textDisliked : 0;
    const today = dayDef(who).contact?.replyOn?.[s.day] ?? c;
    const reply = tpl === c.likes ? today.good : tpl === c.dislikes ? c.bad : today.ok;
    yield* message(s, { with: who, dir: 'out', text, ...(reply ? {} : { read: true }) });
    if (reply) yield* message(s, { with: who, dir: 'in', text: reply }, true);
    if (s.power !== null && textable(s).length === 0) return; // 배터리가 1%인 아침: 마지막 문자를 보내면 화면이 꺼진다
  }
}
/** 문자를 받고 오늘 다시 오는 손님. 싫어하는 문자를 받으면 오지 않는다 */
export const coming = (s: State): DayPerson[] =>
  s.vips.filter((id) => recallable(s, id) && textedToday(s, id) && s.sent[id]?.tpl !== dayDef(id).contact?.reply?.dislikes);

// ---------------------------------------------------------------- 첫 방문

export function* dayVisit(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  yield* clock(s, p.time);
  yield { type: 'sfx', id: 'door_chime' };
  yield* enter(s, id, p.sprite, { affinity: SCORE.start + (s.liking[id] ?? 0) });
  yield* say(s, p.enter);

  yield* tip(s, 'greet');
  if (!p.fixed && !p.once) yield* guide(s, 'vip');
  const g = yield* choose(`${id}.greet`, 'greet', opts('bright', 'nod', 'direct'));
  yield* like(s, g === p.greetMatch ? SCORE.greetMatch : SCORE.greetMiss);
  yield* say(s, p.greet[g] ?? []);

  if (p.serve) {
    yield* tip(s, 'serve');
    const d = yield* choose(`${id}.serve`, 'serve', opts('water', 'choco', 'none'));
    yield* like(s, d === p.serveMatch ? SCORE.serveMatch : SCORE.serveMiss);
    yield* say(s, p.serve[d] ?? []);
  }

  yield* step(s, 'probe');
  yield* tip(s, 'probe');
  yield* probing(s, id, p.probe, function* (q) {
    if (q !== 'budget') return;
    if (p.budgetKnownAfter === 'enter' || s.asked[id]?.includes(p.budgetKnownAfter as Probe)) return;
    s.mannerSlips.push({ day: s.day, who: id });
    yield { type: 'manner' };
    yield* like(s, SCORE.manner);
  });

  yield* step(s, 'propose');
  yield* tip(s, 'propose');
  yield* offering(s, id);
  yield* step(s, 'close');
  yield* guide(s, 'close');
  const added = yield* checkout(s, id);
  if (p.dress) yield* dressing(s, p.dress);
  if (p.fixed && p.keep) yield* keeping(s, id, added);

  const v = s.visitor;
  if (p.regular && v && v.affinity >= SCORE.regular) {
    const r = yield* choose(`${id}.regular`, 'card', opts('yes', 'no'));
    if (r === 'yes') { s.regulars.push(id); yield { type: 'toast', key: 'vipFixed', vars: { name: p.name } }; }
    yield* say(s, r === 'yes' ? p.regular.yes : p.regular.no);
  }
  // 호감이 충분한 손님에게는 명함을 드릴 수 있다. 명함을 받은 손님이 VIP다. 업무폰을 돌려준 뒤에는 부를 수 없어서 드리지 않는다
  let vip = !p.fixed && !p.once && !s.excluded && !!v && v.affinity >= SCORE.vip && !s.mannerSlips.some((x) => x.who === id);
  if (vip) {
    vip = (yield* choose(`${id}${CARD_ASK}`, 'card', opts('yes', 'no'))) === 'yes';
    if (vip) yield* say(s, STORY.card);
  }
  yield* leave(s, p.leave);
  if (p.fixed && !s.contacts.includes(id) && !s.excluded) { s.contacts.push(id); yield { type: 'toast', key: 'contact', vars: { name: p.name } }; }
  if (vip) { s.vips.push(id); yield { type: 'toast', key: 'vip', vars: { name: p.name } }; }
}

function* offering(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  const role = (pid: string): 'perfect' | 'near' | 'over' | 'wrong' =>
    pid === p.offers.perfect ? 'perfect' : pid === p.offers.near ? 'near' : pid === p.offers.over ? 'over' : 'wrong';
  let products = shuffled(Object.values(p.offers), s.seed + (s.day - 1) * 104729 + DAY_PEOPLE[s.day as keyof typeof DAY_PEOPLE].indexOf(id) * 7919);
  for (let n = 1; ; n++) {
    const pick = yield* ask({ id: `${id}.offer${n}`, kind: 'offer', products });
    const r = role(pick);
    yield* like(s, r === 'perfect' ? SCORE.offerRight : SCORE.offerWrong);
    yield* say(s, p.offer[r] ?? p.offer.wrong);
    if (r === 'perfect') return;
    products = products.filter((x) => x !== pick);
  }
}

/** 결제까지. 물건을 덧붙여 권했으면 true */
function* checkout(s: State, id: DayPerson): Flow<boolean> {
  const p = dayDef(id);
  let tried = false;
  const refused = { red: false, gold: false };
  const box = (id: 'red' | 'gold'): Option => (refused[id] ? { id, why: p.noRed ? 'noBox' : 'refused' } : { id });
  let c = '';
  for (let n = 1; ; n++) {
    c = yield* choose(`${id}.close${n}`, 'close', [
      tried ? { id: 'try', why: 'tried' } : { id: 'try' }, box('red'), box('gold'), { id: 'pay' },
    ]);
    yield* say(s, p.close[c as keyof typeof p.close]);
    if (c === 'try') { tried = true; yield* like(s, SCORE.tryOn); }
    if ((c === 'gold' && p.noGold) || (c === 'red' && p.noRed)) { refused[c] = true; continue; }
    if (c !== 'try' || p.tryEnds) break;
  }
  if (p.gift) {
    // 선물이라고 한 손님: 바로 결제를 골라도 접객 매너 3번대로 상자는 고른다
    if (c === 'pay') {
      c = yield* choose(`${id}.box`, 'close', opts('red', 'gold'));
      yield* say(s, p.close[c as 'red' | 'gold']);
    }
    s.giftBox = c === 'gold' ? 'gold' : 'red';
    if (c === 'gold' && p.goldAfterUse && s.asked[id]?.includes('use')) yield* say(s, p.goldAfterUse);
    yield* say(s, p.gift.ask);
    if ((yield* choose(`${id}.gift`, 'gift', opts('yes', 'no'))) === 'yes') yield* say(s, p.gift.yes);
  }
  let extra: { label: string; amount: number } | null = null;
  let added = false;
  if (p.addon) {
    yield* tip(s, 'addon');
    const a = yield* choose(`${id}.addon`, 'addon', opts('cloth', 'case', 'none'));
    if (a !== 'none') {
      const item = p.addon[a as 'cloth' | 'case'];
      added = true;
      yield* say(s, item.ask);
      const ok = (s.visitor?.affinity ?? 0) >= SCORE.addon;
      yield* say(s, ok ? item.yes : item.no);
      if (ok) extra = { label: a, amount: item.price };
    }
  }
  const main = productById(p.offers.perfect);
  yield* sell(s, id, [{ label: main.id, amount: main.price }, ...(extra ? [extra] : [])]);
  yield* say(s, p.paid);
  if (p.overnight) { yield* say(s, p.overnight); yield { type: 'toast', key: 'overnight' }; }
  return added;
}
/** 새 코트로 갈아입는다. 단추 줄만 크게 보인다 */
function* dressing(s: State, d: { look: string; lines: string[] }): Flow {
  yield* say(s, d.lines.slice(0, 1));
  yield* look(s, d.look);
  yield { type: 'sfx', id: 'cloth' };
  yield* say(s, d.lines.slice(1), { 0: 'coat_button', 2: 'coat_ticket' });
}
function* sell(s: State, who: DayPerson, items: { label: string; amount: number }[]): Flow {
  s.sales.push(...items.map((x) => ({ day: s.day, who, ...x })));
  yield { type: 'sfx', id: 'register' };
  yield { type: 'sale', amount: items.reduce((n, x) => n + x.amount, 0) };
}

// ---------------------------------------------------------------- 보관 접수

/** 물건을 맡길 때: 첫 지문, 둘째 줄, 셋째 줄, 놓고 갈 때 */
const KEEP_CUTS: Partial<Record<KeptId, { first?: CutId; next?: CutId; third?: CutId; after?: CutId }>> = {
  gloves: { next: 'glove_show', after: 'glove_leave' },
  necklace: { next: 'jin_necklace', after: 'jin_nape' },
  tie: { first: 'tie_show', after: 'tie_watch' },
  pajama: { first: 'pajama_show', after: 'oh_shoe' },
  coat: { next: 'coat_show', after: 'yoon_album' },
  watch: { first: 'watch_show', after: 'park_wrist' },
  box: { first: 'box_show', third: 'box_photo' },
  cape: { next: 'cape_show', after: 'song_zip' },
  umbrella: { first: 'umbrella_show', after: 'do_shoulder' },
  shoes: { first: 'shoes_show' },
  suitcase: { first: 'suitcase_show' },
  key: { first: 'key_show' },
  glasses: { first: 'glasses_show' },
  pot: { first: 'pot_show' },
  earphone: { first: 'earphone_show' },
  nametag: { first: 'tag_show' },
  charger: { first: 'charger_show' },
};
const at0 = (id?: CutId): Record<number, CutId> => (id ? { 0: id } : {});

/** 물어본 만큼만 카드가 채워진다. closed면 사연을 더 물을 수 없다 */
function* keeping(s: State, id: DayPerson, closed: boolean): Flow {
  const k = dayDef(id).keep;
  if (!k) return;
  const cuts = KEEP_CUTS[k.item];
  const dressed = s.visitor?.look === 'ma_flower'; // 예식 날에는 꽃을 단 채로 맡긴다
  yield* say(s, k.ask.slice(0, 1), at0(dressed ? 'key_flower' : cuts?.first));
  if (!dressed) yield* look(s, k.lookAfter);
  yield* say(s, k.ask.slice(1), cuts?.third ? { ...at0(cuts.next), 1: cuts.third } : at0(cuts?.next));
  yield* tip(s, 'keep');
  const a = yield* choose(`${id}.keep`, 'keep', [{ id: 'just' }, closed ? { id: 'ask', why: 'closed' } : { id: 'ask' }]);
  const heard = [...(s.asked[id] ?? []), a];
  const card: KeptCard = {
    item: k.item, day: s.day, who: id, what: k.card.what,
    whom: heard.includes(k.card.whomOn) ? k.card.whom : null,
    why: a === 'ask' && k.card.why ? k.card.why : null,
    clue: k.card.clue && heard.includes(k.card.clueOn) ? k.card.clue : null,
    stamp: 'kept',
  };
  if (a === 'ask') { yield* say(s, k.why); yield* like(s, SCORE.askKept); }
  if (k.plug && !s.excluded) yield* charging(s, k.plug);
  yield* store(s, card);
  yield* say(s, k.after, at0(cuts?.after));
  yield* scene(s, { slip: null });
}
/** 꺼져 있던 업무폰에 선을 꽂는다: 켜지면서 04:44 문자 목록이 5년 전까지 거슬러 간다 */
function* charging(s: State, plug: { in: string[]; out: string[] }): Flow {
  yield* say(s, plug.in, { 1: 'charger_plug' });
  yield* power(s, 10);
  yield { type: 'sfx', id: 'phone_buzz' };
  yield { type: 'scroll' };
  yield* say(s, plug.out);
}
/** 카드를 쓰고 물건을 서랍에 넣는다 */
function* store(s: State, card: KeptCard): Flow {
  s.cards.push(card);
  s.drawer.push(card.item);
  s.slip = card.item;
  yield { type: 'card', item: card.item, ...(card.byStaff ? { byStaff: true } : {}) };
}

// ---------------------------------------------------------------- 다시 온 손님과 넘어간 손님

/** 문자를 받고 다시 온 VIP: 작은 소품 하나를 사고 물건을 맡긴다 */
export function* revisit(s: State, id: DayPerson, picking = false): Flow {
  const p = dayDef(id);
  const r = p.revisit;
  if (!r) return;
  yield* clock(s, picking && p.pickup ? p.pickup.time : r.time);
  yield { type: 'sfx', id: 'door_chime' };
  const on = r.on?.[s.day];
  yield* enter(s, id, on?.sprite ?? p.sprite, { affinity: VIP_START, step: 'propose' });
  // 어제 산 반지를 찾으러 오는 길이면 한 번의 방문이다: 수령을 마치고 바로 소품 이야기로 이어진다
  if (picking && p.pickup) yield* say(s, p.pickup.enter, PICKUP_CUTS[id]); else yield* say(s, on?.enter ?? r.enter);
  yield* say(s, r.small);
  const a = yield* choose(`${id}.small`, 'small', opts('cloth', 'case'));
  yield* step(s, 'close');
  yield* sell(s, id, [SMALL[a as 'cloth' | 'case']]);
  yield* say(s, r.paid);
  yield* keeping(s, id, false);
  yield* leave(s, r.leave ?? p.leave);
}

/** 반지 케이스를 여는 줄, 지갑 상자를 가방에 넣는 줄 */
const PICKUP_CUTS: Partial<Record<DayPerson, Cues>> = { park: { 2: 'ring_case' }, do: { 2: 'do_bag' } };
/** 어제 산 물건을 찾으러 온 손님. 다른 직원이 응대했던 손님이면 그 직원이 건넨다 */
export function* pickup(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  if (!p.pickup) return;
  yield* clock(s, p.pickup.time);
  yield { type: 'sfx', id: 'door_chime' };
  yield* enter(s, id, p.sprite, { passing: true });
  const mine = s.sales.some((x) => x.who === id);
  yield* say(s, mine ? p.pickup.enter : p.pickup.handed ?? [], mine ? PICKUP_CUTS[id] : {});
  yield* leave(s, mine ? p.pickup.leave : [], mine && id === 'do' ? { 0: 'do_shoulder' } : {});
}

/** 어제 목표를 못 채운 날의 마지막 손님: 다른 직원이 응대하고, 내게는 카드만 남는다 */
export function* handedOver(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  const h = p.handover;
  if (!h) return;
  yield* clock(s, p.time);
  yield { type: 'sfx', id: 'door_chime' };
  yield* enter(s, id, p.sprite, { passing: true });
  yield* say(s, h.enter);
  s.visitor = null;
  yield { type: 'leave' };
  s.target -= productById(p.offers.perfect).price;
  if (h.item) yield* store(s, { item: h.item, day: s.day, who: id, what: h.what ?? '', whom: null, why: null, clue: null, stamp: 'kept', byStaff: true });
  yield { type: 'clock' };
  yield* say(s, h.after);
  yield* scene(s, { slip: null });
}
