import { SEEKER, STORY, keptDef, nightDef } from './data';
import { ask, choose, clock, deepen, enter, guide, leave, look, message, opts, probing, say, scene, step, tip, violate, type Cues } from './parts';
import { HOLD_MAX, NIGHT_TIMES } from './rules';
import type { Flow, KeptCard, KeptId, NightPerson, NotePage, Option, Outcome, State } from './types';

// ---------------------------------------------------------------- 컷씬이 뜨는 자리

type NightCue = 'enter' | 'drawer' | 'broken' | 'tell' | 'tellEmpty' | 'tellAfter' | 'gone' | 'hide' | 'hidePaid' | 'back' | 'hold';
type NightCues = Partial<Record<NightCue, Cues>>;
const NIGHT_CUTS: Record<NightPerson, NightCues & { again?: NightCues }> = {
  baek: {
    drawer: { 0: 'baek_tag' }, broken: { 0: 'baek_frost' }, tell: { 0: 'baek_wear' }, tellAfter: { 1: 'frost_vial' },
    hide: { 0: 'baek_pause' }, hidePaid: { 0: 'frost_vial' }, back: { 0: 'baek_sweep' },
    again: { tell: { 0: 'baek_melt' }, back: { 0: 'baek_unglove' }, hold: { 0: 'baek_spread' } },
  },
  marsh: {
    enter: { 1: 'marsh_pearl' }, tell: { 0: 'marsh_fit' }, tellAfter: { 0: 'bangle' },
    hide: { 0: 'marsh_feel' }, hidePaid: { 0: 'bangle' }, back: { 0: 'marsh_card' },
    again: { tell: { 0: 'marsh_fit', 1: 'bangle' }, back: { 0: 'marsh_card' } },
  },
  heosu: {
    drawer: { 0: 'tie_touch' }, broken: { 0: 'tie_sleeve', 1: 'tie_sleeve' }, tell: { 0: 'tie_wear' }, tellEmpty: { 1: 'tie_wear' },
    gone: { 0: 'tie_new', 2: 'tie_new' }, hidePaid: { 0: 'tie_bare' }, back: { 0: 'tie_tilt' },
  },
};
const DEAL_MENU: Partial<Record<KeptId, string>> = { gloves: 'dealGloves', necklace: 'dealNecklace', tie: 'dealTie' };

// ---------------------------------------------------------------- 마감

/** 팻말을 뒤집고 셔터를 내린 뒤, 셔터 뒤에서 새벽 근무 수칙을 읽는다 */
export function* closing(s: State, lines: readonly string[], noteId: string, page: NotePage): Flow {
  yield* clock(s, '18:00');
  yield { type: 'sfx', id: 'sign_flip' };
  yield* say(s, lines);
  yield { type: 'sfx', id: 'lights_off' };
  s.shift = 'dawn';
  yield { type: 'shutter', down: true };
  s.dawnRules = page === 'dawn2' ? 2 : 1;
  yield* ask({ id: noteId, kind: 'note', page });
  s.bookOpen = true;
  yield* clock(s, NIGHT_TIMES[0]);
  yield { type: 'shutter', down: false };
}

// ---------------------------------------------------------------- 오늘 밤 올 손님

export interface Guest { who: NightPerson; again: boolean }
/** 어젯밤 숨겨 판 짝이 먼저, 그다음 오늘 접수한 순서로 온다. 넘어간 손님의 물건은 찾아오는 이가 없다 */
export function guests(s: State): Guest[] {
  const back = s.returned.filter((x) => x.day === s.day).map((x): Guest => ({ who: SEEKER[x.item] as NightPerson, again: true }));
  const fresh = s.drawer.filter((x) => !!SEEKER[x] && !s.cards.find((c) => c.item === x)?.byStaff).map((x): Guest => ({ who: SEEKER[x] as NightPerson, again: false }));
  return [...back, ...fresh];
}

function* arrive(s: State, id: NightPerson, at: string, sprite: string, again: boolean): Flow {
  const p = nightDef(id);
  yield* clock(s, at);
  yield { type: 'sfx', id: p.sfx };
  yield* scene(s, { mark: p.mark ? { kind: p.mark, level: 1 } : null });
  yield* enter(s, id, sprite, { night: true, step: again ? 'close' : 'greet' });
}

export function* nightVisit(s: State, id: NightPerson, at: string): Flow {
  const p = nightDef(id);
  const cuts = NIGHT_CUTS[id];
  yield* arrive(s, id, at, p.sprite, false);
  yield* say(s, p.enter, cuts.enter);
  yield* guide(s, 'night');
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
    if (pick === p.wants) { yield* scene(s, { slip: p.wants }); yield* say(s, p.drawer.right, cuts.drawer); break; }
    yield* say(s, pick === 'none' ? p.drawer.none : p.drawer.wrong[pick as KeptId] ?? p.drawer.none);
  }
  const f = yield* choose(`${id}.fit`, 'fit', opts('offer', 'hand'));
  const broken = p.fitRule[f];
  yield* say(s, p.fit[f as 'offer' | 'hand'], broken !== undefined ? cuts.broken : {});
  if (broken !== undefined) { yield* deepen(s); yield* violate(s, broken); }
  if (s.day >= 2) {
    // 2일차부터: 상자를 미리 펴 둔다. 수칙이 걸린 손님이 아니면 결과는 바뀌지 않는다
    yield* tip(s, 'pack');
    yield* choose(`${id}.pack`, 'pack', opts('red', 'gold', 'none'));
  }

  yield* step(s, 'close');
  yield* guide(s, 'deal');
  const d = yield* deal(s, id);
  yield* leave(s, p.leave);
  if (d === 'tell' && p.gone) yield* say(s, p.gone, cuts.gone);
}

function record(s: State, who: NightPerson, item: KeptId, kind: Outcome): KeptCard {
  const k = keptDef(item);
  s.outcomes[item] = kind;
  s.deals.push({ day: s.day, item, who, kind, amount: kind === 'hide' ? k.price : 0, comp: kind === 'tell' ? k.comp : 0 });
  const card = s.cards.find((c) => c.item === item) as KeptCard;
  card.stamp = kind === 'back' ? 'back' : kind === 'hold' ? 'kept' : 'sold';
  if (kind === 'tell' || kind === 'hide') s.drawer = s.drawer.filter((x) => x !== item);
  return card;
}
/** 둔다: 2일차 밤부터, 한 짝에 두 번까지 */
function* holdOption(s: State, item: KeptId): Flow<Option[]> {
  if (s.day < 2 || s.deals.filter((d) => d.item === item && d.kind === 'hold').length >= HOLD_MAX) return [];
  if (s.drawer.includes(item)) yield* tip(s, 'hold'); // 걸치고 온 물건은 서랍에 없다
  return opts('hold');
}

function* deal(s: State, id: NightPerson): Flow<Outcome> {
  const p = nightDef(id);
  const item = p.wants;
  const cuts = NIGHT_CUTS[id];
  const hold = yield* holdOption(s, item);
  let sure = !p.confirm;
  for (let n = 1; ; n++) {
    const d = (yield* choose(`${id}.deal${n}`, DEAL_MENU[item] as string, [...opts('tell', 'hide', 'back'), ...hold])) as Outcome;
    if (d === 'hide') {
      if (!sure && (yield* choose(`${id}.sure${n}`, 'confirm', opts('yes', 'no'), id)) === 'no') continue;
      sure = true;
      if ((yield* ask({ id: `${id}.act${n}`, kind: 'act', item })) !== 'done') continue;
    }
    const card = record(s, id, item, d);
    if (d === 'back') yield* say(s, p.back, cuts.back);
    if (d === 'hold') yield* say(s, p.hold ?? [], cuts.hold);
    if (d === 'tell' || d === 'hide') s.ledger.push({ who: id, label: p.pay.label });
    if (d === 'tell') {
      const told = !!(card.whom ?? card.why ?? card.clue);
      yield* say(s, told ? p.tell : p.tellEmpty, told ? cuts.tell : cuts.tellEmpty ?? cuts.tell);
      yield* say(s, p.tellAfter, cuts.tellAfter);
    }
    if (d === 'hide') {
      yield* say(s, p.hide.slice(0, 1), cuts.hide);
      yield { type: 'sale', amount: keptDef(item).price };
      yield* say(s, p.hide.slice(1), cuts.hidePaid);
    }
    return d;
  }
}

/** 숨겨 판 물건이 반품된 날 밤: 그 물건을 걸치고 와서 첫마디만 하고 고르는 자리로 간다. 또 숨기고 팔 수는 없다 */
export function* nightAgain(s: State, id: NightPerson, at: string): Flow {
  const p = nightDef(id);
  const a = p.again;
  if (!a) return;
  const cuts = NIGHT_CUTS[id].again ?? {};
  yield* arrive(s, id, at, a.sprite, true);
  yield* say(s, a.enter);
  yield* scene(s, { slip: p.wants });
  const d = (yield* choose(`${id}.again`, DEAL_MENU[p.wants] as string, [{ id: 'tell' }, { id: 'hide', why: 'hidden' }, { id: 'back' }, ...(yield* holdOption(s, p.wants))])) as 'tell' | 'back' | 'hold';
  record(s, id, p.wants, d);
  if (d === 'hold') yield* deepen(s);
  if (d === 'tell') s.ledger.push({ who: id, label: a.pay.label });
  yield* say(s, a[d].slice(0, 1), cuts[d]);
  if (d === 'back') yield* look(s, p.sprite); // 벗어 놓고 간다
  yield* say(s, a[d].slice(1), cuts[d]?.[1] ? { 0: cuts[d][1] } : {});
  yield* leave(s, p.leave);
}

/** 아무도 오지 않는 밤 */
export function* emptyNight(s: State): Flow {
  yield* scene(s, { breath: true });
  // 찾아올 이가 없는 물건(다른 직원이 받은 시계)은 서랍에 남아 있다
  yield* say(s, STORY.emptyNight.slice(s.drawer.length === 0 ? 0 : 1, 2));
  yield* scene(s, { breath: false });
  yield* say(s, STORY.emptyNight.slice(2));
}

export function* at0444(s: State, id: string, text: string): Flow {
  yield* clock(s, '04:44');
  yield { type: 'sfx', id: 'phone_buzz' };
  yield* message(s, { with: 'me', dir: 'in', text });
  const a = yield* ask({ id, kind: 'reply' });
  if (a === 'send') {
    yield* message(s, { with: 'me', dir: 'out', text: STORY.at0444.reply, read: true });
    yield* scene(s, { breath: true });
    yield* violate(s, 3);
  }
  yield* say(s, STORY.at0444.after);
}
