import { DAY_PEOPLE, FIRST_CONTACTS, NIGHT_PEOPLE, STORY, TEMPLATES, dayDef, keptDef, nightDef, personName, productById } from './data';
import { toLines } from './lines';
import { reportOf } from './results';
import { SCORE, TARGET, VIOLATION, clamp } from './rules';
import type { Ask, CutId, DayPerson, Flow, GameEvent, KeptCard, KeptId, Message, NightPerson, Option, PersonId, Probe, State, Step, TemplateId } from './types';

export function newState(name: string, seed: number): State {
  return {
    name, seed, day: 1, clock: '12:30', shift: 'afternoon', target: TARGET, calm: 100, visitor: null,
    sales: [], nightSales: [], returned: [], textsLeft: SCORE.texts, sent: {}, liking: {}, asked: {},
    cards: [], drawer: [], outcomes: {}, ledger: [], mannerSlips: [], violations: [], vips: [], regulars: [], contacts: [...FIRST_CONTACTS],
    giftBox: null, addonOffered: false, dawnRules: false, bookOpen: false, messages: [], tips: [], slip: null, cut: null, mark: null, breath: false, lastLine: null,
  };
}

// ---------------------------------------------------------------- 작은 부품

/** 몇 번째 줄에서 컷씬 창을 띄우는가. 글이 아니라 줄 순서로 정한다 (편집기로 문장을 고쳐도 어긋나지 않게) */
type Cues = Readonly<Record<number, CutId>>;

/** 컷씬은 그 줄을 읽는 동안만 떠 있고, 다음 줄이나 물음에서 닫힌다 */
function* say(s: State, raw: readonly string[], cues: Cues = {}): Flow {
  for (const [i, r] of raw.entries()) {
    const cut = cues[i] ?? null;
    if (cut !== s.cut) { s.cut = cut; yield { type: 'cut' }; }
    for (const line of toLines([r], s.name)) {
      s.lastLine = line;
      yield { type: 'line', line };
    }
  }
}
function* ask(a: Ask): Flow<string> { return yield { type: 'ask', ask: a }; }
const opts = (...ids: string[]): Option[] => ids.map((id) => ({ id }));
const choose = (id: string, menu: string, options: Option[]): Flow<string> => ask({ id, kind: 'choice', menu, options });

function* clock(s: State, at: string): Flow { s.clock = at; yield { type: 'clock' }; }
function* scene(s: State, p: Partial<Pick<State, 'slip' | 'mark' | 'breath'>>): Flow { Object.assign(s, p); yield { type: 'scene' }; }
function* step(s: State, to: Step): Flow { if (s.visitor) { s.visitor.step = to; yield { type: 'step', step: to }; } }
function* like(s: State, delta: number): Flow {
  const v = s.visitor;
  if (!v || delta === 0) return;
  v.affinity = clamp(v.affinity + delta);
  yield { type: 'affinity', value: v.affinity, delta };
}
function* look(s: State, id: string): Flow { if (s.visitor && s.visitor.look !== id) { s.visitor.look = id; yield { type: 'look', look: id }; } }
function* enter(s: State, id: PersonId, sprite: string, night: boolean): Flow {
  s.visitor = { id, look: sprite, step: 'greet', affinity: night ? 0 : clamp(SCORE.start + (s.liking[id as DayPerson] ?? 0)), night };
  yield { type: 'enter', id, look: sprite };
}
/** 퇴장 지문은 손님이 있을 때, 속마음은 나간 뒤에 */
function* leave(s: State, lines: readonly string[]): Flow {
  const think = lines.filter((l) => l.startsWith('(속마음)'));
  yield* say(s, lines.filter((l) => !think.includes(l)));
  s.visitor = null;
  yield { type: 'leave' };
  yield* scene(s, { slip: null, mark: null });
  yield* say(s, think);
}
function* message(s: State, m: Omit<Message, 'day' | 'at'>, slow = false): Flow {
  const msg: Message = { ...m, day: s.day, at: s.clock };
  s.messages.push(msg);
  yield { type: 'message', message: msg, slow };
}
function* violate(s: State, rule: number): Flow {
  s.violations.push(rule);
  s.calm = clamp(s.calm - VIOLATION);
  yield { type: 'breach', rule };
  yield { type: 'calm', value: s.calm, delta: -VIOLATION };
}
function* deepen(s: State): Flow { if (s.mark) yield* scene(s, { mark: { ...s.mark, level: Math.min(3, s.mark.level + 1) } }); }

/** 처음 한 번만 알려 주는 말 */
function* tip(s: State, id: string): Flow {
  if (s.tips.some((x) => x.id === id)) return;
  s.tips.push({ id, day: s.day, at: s.clock });
  yield { type: 'tip', id };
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

// ---------------------------------------------------------------- 컷씬이 뜨는 자리

/** 물건을 맡길 때: 꺼내 보일 때와 놓고 갈 때 */
const KEEP_CUTS: Record<KeptId, { show: CutId; after: CutId }> = {
  gloves: { show: 'glove_show', after: 'glove_leave' },
  necklace: { show: 'jin_necklace', after: 'jin_nape' },
};
type NightCue = 'enter' | 'drawer' | 'broken' | 'tell' | 'tellAfter' | 'hide' | 'hidePaid' | 'back';
const NIGHT_CUTS: Record<NightPerson, Partial<Record<NightCue, Cues>>> = {
  baek: {
    drawer: { 0: 'baek_tag' }, broken: { 0: 'baek_frost' }, tell: { 0: 'baek_wear' }, tellAfter: { 1: 'frost_vial' },
    hide: { 0: 'baek_pause' }, hidePaid: { 0: 'frost_vial' }, back: { 0: 'baek_sweep' },
  },
  marsh: {
    enter: { 1: 'marsh_pearl' }, tell: { 0: 'marsh_fit' }, tellAfter: { 0: 'bangle' },
    hide: { 0: 'marsh_feel' }, hidePaid: { 0: 'bangle' }, back: { 0: 'marsh_card' },
  },
};

// ---------------------------------------------------------------- 하루

export function* story(s: State): Flow {
  yield* morning1(s);
  yield* texting(s);
  yield* clock(s, '13:00');
  yield { type: 'sfx', id: 'sign_flip' };
  for (const id of DAY_PEOPLE) yield* dayVisit(s, id);
  yield* closing(s);
  for (const id of NIGHT_PEOPLE) yield* nightVisit(s, id);
  yield* at0444(s);
  yield* clock(s, '05:00');
  yield* ask({ id: 'report', kind: 'report' });
  yield* say(s, STORY.ledger);
  yield* say(s, STORY.night);
  yield* morning2(s);
  for (;;) yield* ask({ id: 'end', kind: 'end' });
}

function* morning1(s: State): Flow {
  yield { type: 'sfx', id: 'door_chime' };
  yield* say(s, STORY.arrive, { 1: 'note_phone' });
  yield* ask({ id: 'note.manner', kind: 'note', page: 'manner' });
  yield* say(s, STORY.phoneFound);
  yield* say(s, STORY.phoneLocked);
}

/** 지금 문자를 보낼 수 있는 손님 */
export const textable = (s: State): DayPerson[] =>
  s.textsLeft > 0 ? s.contacts.filter((id) => !s.sent[id] && !!dayDef(id).contact?.reply) : [];

function* texting(s: State): Flow {
  yield* tip(s, 'texting');
  for (;;) {
    const a = yield* ask({ id: 'texting', kind: 'texting' });
    if (a === 'finish') return;
    const [id, tpl] = a.split(':') as [DayPerson, TemplateId];
    const c = dayDef(id).contact?.reply;
    const text = TEMPLATES.find((x) => x.id === tpl)?.text.replace(/\{name\}/g, s.name);
    if (!c || !text) continue;
    s.sent[id] = tpl;
    s.textsLeft--;
    s.liking[id] = tpl === c.likes ? SCORE.textLiked : tpl === c.dislikes ? SCORE.textDisliked : 0;
    yield* message(s, { with: id, dir: 'out', text });
    yield* message(s, { with: id, dir: 'in', text: tpl === c.likes ? c.good : tpl === c.dislikes ? c.bad : c.ok }, true);
  }
}

// ---------------------------------------------------------------- 낮 손님

function* dayVisit(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  yield* clock(s, p.time);
  yield { type: 'sfx', id: 'door_chime' };
  yield* enter(s, id, p.sprite, false);
  yield* say(s, p.enter);

  yield* tip(s, 'greet');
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
    const known = p.budgetKnownAfter !== '' && s.asked[id]?.includes(p.budgetKnownAfter as Probe);
    if (known) return;
    s.mannerSlips.push(id);
    yield { type: 'manner' };
    yield* like(s, SCORE.manner);
  });

  yield* step(s, 'propose');
  yield* tip(s, 'propose');
  yield* offering(s, id);
  yield* step(s, 'close');
  yield* checkout(s, id);
  if (p.keep) yield* keeping(s, id);

  const v = s.visitor;
  if (p.regular && v && v.affinity >= SCORE.regular) {
    const r = yield* choose(`${id}.regular`, 'regular', opts('yes', 'no'));
    if (r === 'yes') { s.regulars.push(id); yield { type: 'toast', key: 'regular', vars: { name: p.name } }; }
    yield* say(s, r === 'yes' ? p.regular.yes : p.regular.no);
  }
  const vip = !p.fixed && !!v && v.affinity >= SCORE.vip && !s.mannerSlips.includes(id);
  yield* leave(s, p.leave);
  if (p.contact && !s.contacts.includes(id)) { s.contacts.push(id); yield { type: 'toast', key: 'contact', vars: { name: p.name } }; }
  if (vip) { s.vips.push(id); yield { type: 'toast', key: 'vip', vars: { name: p.name } }; }
}

/** 넷 중 둘을 묻는다 */
function* probing(s: State, id: PersonId, answers: Record<string, string[]>, after: (q: Probe) => Flow): Flow {
  const asked: Probe[] = (s.asked[id] = []);
  for (let i = 0; i < SCORE.probes; i++) {
    const options = (['item', 'use', 'budget', 'watch'] as Probe[]).map((q): Option => (asked.includes(q) ? { id: q, why: 'asked' } : { id: q }));
    const q = (yield* choose(`${id}.probe${i + 1}`, 'probe', options)) as Probe;
    yield* say(s, answers[q] ?? []);
    yield* after(q);
    asked.push(q);
  }
}

function* offering(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  const role = (pid: string): 'perfect' | 'near' | 'over' | 'wrong' =>
    pid === p.offers.perfect ? 'perfect' : pid === p.offers.near ? 'near' : pid === p.offers.over ? 'over' : 'wrong';
  let products = shuffled(Object.values(p.offers), s.seed + DAY_PEOPLE.indexOf(id) * 7919);
  for (let n = 1; ; n++) {
    const pick = yield* ask({ id: `${id}.offer${n}`, kind: 'offer', products });
    const r = role(pick);
    yield* like(s, r === 'perfect' ? SCORE.offerRight : SCORE.offerWrong);
    yield* say(s, p.offer[r]);
    if (r === 'perfect') return;
    products = products.filter((x) => x !== pick);
  }
}

function* checkout(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  let tried = false;
  let c = '';
  for (let n = 1; ; n++) {
    c = yield* choose(`${id}.close${n}`, 'close', [tried ? { id: 'try', why: 'tried' } : { id: 'try' }, ...opts('red', 'gold', 'pay')]);
    yield* say(s, p.close[c as keyof typeof p.close]);
    if (c === 'try') { tried = true; yield* like(s, SCORE.tryOn); }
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
  if (p.addon) {
    yield* tip(s, 'addon');
    const a = yield* choose(`${id}.addon`, 'addon', opts('cloth', 'case', 'none'));
    if (a !== 'none') {
      const item = p.addon[a as 'cloth' | 'case'];
      s.addonOffered = true;
      yield* say(s, item.ask);
      const ok = (s.visitor?.affinity ?? 0) >= SCORE.addon;
      yield* say(s, ok ? item.yes : item.no);
      if (ok) extra = { label: a, amount: item.price };
    }
  }
  const main = productById(p.offers.perfect);
  s.sales.push({ who: id, label: main.id, amount: main.price });
  if (extra) s.sales.push({ who: id, ...extra });
  yield { type: 'sfx', id: 'register' };
  yield { type: 'sale', amount: main.price + (extra?.amount ?? 0) };
  yield* say(s, p.paid);
}

/** 보관 접수: 물어본 만큼만 카드가 채워진다 */
function* keeping(s: State, id: DayPerson): Flow {
  const p = dayDef(id);
  const k = p.keep;
  if (!k) return;
  const asked = s.asked[id] ?? [];
  const cuts = KEEP_CUTS[k.item];
  yield* say(s, k.ask.slice(0, 1));
  yield* look(s, k.lookAfter);
  yield* say(s, k.ask.slice(1), { 0: cuts.show });
  yield* tip(s, 'keep');
  const a = yield* choose(`${id}.keep`, 'keep', [{ id: 'just' }, s.addonOffered && p.addon ? { id: 'ask', why: 'closed' } : { id: 'ask' }]);
  const card: KeptCard = {
    item: k.item, who: id, what: k.card.what,
    whom: asked.includes('use') ? k.card.whom : null,
    why: a === 'ask' ? k.card.why : null,
    clue: asked.includes(k.card.clueOn as Probe) ? k.card.clue : null,
    stamp: 'kept',
  };
  if (a === 'ask') { yield* say(s, k.why); yield* like(s, SCORE.askKept); }
  s.cards.push(card);
  s.drawer.push(k.item);
  s.slip = k.item;
  yield { type: 'card', item: k.item };
  yield* say(s, k.after, { 0: cuts.after });
  yield* scene(s, { slip: null });
}

// ---------------------------------------------------------------- 마감과 새벽

function* closing(s: State): Flow {
  yield* clock(s, '18:00');
  yield { type: 'sfx', id: 'sign_flip' };
  yield* say(s, STORY.closing);
  yield { type: 'sfx', id: 'lights_off' };
  s.shift = 'dawn';
  yield { type: 'shutter', down: true };
  s.dawnRules = true;
  yield* ask({ id: 'note.dawn', kind: 'note', page: 'dawn' });
  s.bookOpen = true;
  yield* clock(s, nightDef('baek').time);
  yield { type: 'shutter', down: false };
}

function* nightVisit(s: State, id: NightPerson): Flow {
  const p = nightDef(id);
  yield* clock(s, p.time);
  yield { type: 'sfx', id: p.sfx };
  yield* scene(s, { mark: { kind: p.mark, level: 1 } });
  yield* enter(s, id, p.sprite, true);
  yield* say(s, p.enter, NIGHT_CUTS[id].enter);
  const g = yield* choose(`${id}.greet`, 'greet', opts('bright', 'nod', 'direct'));
  if (g === 'bright') yield* deepen(s);
  yield* say(s, p.greet[g] ?? []);

  yield* step(s, 'probe');
  yield* probing(s, id, p.probe, function* (q) {
    const rule = p.probeRule[q];
    if (rule === undefined) return;
    yield* deepen(s);
    yield* violate(s, rule);
  });

  yield* step(s, 'propose');
  yield* tip(s, 'drawer');
  for (let n = 1; ; n++) {
    const pick = yield* ask({ id: `${id}.drawer${n}`, kind: 'drawer', items: [...s.drawer] });
    if (pick === p.wants) { yield* scene(s, { slip: p.wants }); yield* say(s, p.drawer.right, NIGHT_CUTS[id].drawer); break; }
    yield* say(s, pick === 'none' ? p.drawer.none : p.drawer.wrong[pick as KeptId] ?? p.drawer.none);
  }
  const f = yield* choose(`${id}.fit`, 'fit', opts('offer', 'hand'));
  const broken = p.fitRule[f];
  yield* say(s, p.fit[f as 'offer' | 'hand'], broken !== undefined ? NIGHT_CUTS[id].broken : {});
  if (broken !== undefined) { yield* deepen(s); yield* violate(s, broken); }

  yield* step(s, 'close');
  yield* deal(s, id);
  yield* leave(s, p.leave);
}

function* deal(s: State, id: NightPerson): Flow {
  const p = nightDef(id);
  const item = p.wants;
  const card = s.cards.find((c) => c.item === item) as KeptCard;
  const cuts = NIGHT_CUTS[id];
  for (let n = 1; ; n++) {
    const d = yield* choose(`${id}.deal${n}`, item === 'gloves' ? 'dealGloves' : 'dealNecklace', opts('tell', 'hide', 'back'));
    if (d === 'hide' && (yield* ask({ id: `${id}.act${n}`, kind: 'act', item })) !== 'done') continue;
    s.outcomes[item] = d as 'tell' | 'hide' | 'back';
    if (d === 'back') {
      card.stamp = 'back';
      yield* say(s, p.back, cuts.back);
      return;
    }
    card.stamp = 'sold';
    s.drawer = s.drawer.filter((x) => x !== item);
    s.ledger.push({ who: id, label: p.pay.label });
    if (d === 'tell') {
      yield* say(s, card.whom ?? card.why ?? card.clue ? p.tell : p.tellEmpty, cuts.tell);
      yield* say(s, p.tellAfter, cuts.tellAfter);
    } else {
      s.nightSales.push({ item, amount: keptDef(item).price });
      yield* say(s, p.hide.slice(0, 1), cuts.hide);
      yield { type: 'sale', amount: keptDef(item).price };
      yield* say(s, p.hide.slice(1), cuts.hidePaid);
    }
    return;
  }
}

function* at0444(s: State): Flow {
  yield* clock(s, '04:44');
  yield { type: 'sfx', id: 'phone_buzz' };
  yield* message(s, { with: 'me', dir: 'in', text: STORY.at0444.message });
  const a = yield* ask({ id: 'reply0444', kind: 'reply' });
  if (a === 'send') {
    yield* message(s, { with: 'me', dir: 'out', text: STORY.at0444.reply, read: true });
    yield* scene(s, { breath: true });
    yield* violate(s, 3);
  }
  yield* say(s, STORY.at0444.after);
}

// ---------------------------------------------------------------- 다음 날 아침

function* morning2(s: State): Flow {
  const missed = reportOf(s).missed;
  s.day = 2;
  s.shift = 'afternoon';
  s.breath = false;
  s.bookOpen = false;
  s.clock = '12:30';
  // VIP가 된 손님은 다음 날 아침 연락처에 오른다
  s.contacts.push(...s.vips.filter((v) => !s.contacts.includes(v)));
  yield { type: 'day' };
  const m = STORY.morning;
  const back = s.nightSales.map((x) => x.item);
  if (back.length > 0) {
    // 둘 다 돌아왔으면 상자가 하나씩 열린다
    yield* say(s, m.box, { 0: `box_${back[0] as KeptId}` });
    yield* say(s, m.boxThought, back[1] ? { 0: `box_${back[1]}` } : {});
    for (const [i, item] of back.entries()) {
      yield* ask({ id: `returned.${item}`, kind: 'returned', item, amount: keptDef(item).price, remark: remark(s, item), first: i === 0 });
      s.returned.push(item);
      yield { type: 'clock' };
    }
  }
  if (missed) yield* say(s, [`> ${m.handover}`]);

  const h = s.outcomes.gloves;
  if (h === 'tell' || h === 'back') {
    const t = m.hanyeoreum[h];
    yield* message(s, { with: 'hanyeoreum', dir: 'in', text: t.text, photo: h === 'back' ? 'glove_hand' : `gift_${s.giftBox ?? 'red'}`, alt: t.photo });
    yield* ask({ id: 'photo', kind: 'choice', menu: 'photo', options: opts('close') });
  }
  const j = s.outcomes.necklace;
  if (j) {
    yield* enter(s, 'jin', j === 'back' ? 'jin_bare' : 'jin_black', false);
    yield* say(s, m.jin[j], j === 'back' ? { 0: 'jin_pearl', 1: 'jin_wrap' } : {});
    yield* leave(s, []);
  }
}

/** 반품 영수증 비고: 접수 카드에 적힌 만큼 */
export function remark(s: State, item: KeptId): string {
  const r = STORY.morning.receipt[item];
  const c = s.cards.find((x) => x.item === item);
  return [r.name, c?.whom && r.whom, c?.why && r.why].filter(Boolean).join(' / ');
}

export const contactName = (key: string): string => personName(key as PersonId);
export type { GameEvent };
