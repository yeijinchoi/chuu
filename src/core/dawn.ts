import { EMPTY_THING, SEEKER, STORY, dawnPage, keptDef, nightDef, type NightDef } from './data';
import { ask, choose, clock, deepen, enter, guide, leave, look, message, opts, probing, say, scene, step, tip, violate, type Cues } from './parts';
import { HOLD_MAX, INSIDE, NIGHT_TIMES, SUNDAY } from './rules';
import type { CutId, Flow, KeptCard, KeptId, NightPerson, NotePage, Option, Outcome, Probe, State } from './types';

// ---------------------------------------------------------------- 컷씬이 뜨는 자리

type NightCue = 'afterTell' | 'afterHide' | 'afterBack' | 'enter' | 'ends' | 'serve' | 'drawer' | 'broken' | 'fit' | 'tell' | 'tellEmpty' | 'tellAfter' | 'gone' | 'hide' | 'hidePaid' | 'back' | 'hold' | 'packed';
type NightCues = Partial<Record<NightCue, Cues>> & { probe?: Partial<Record<Probe, Cues>> };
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
    again: { back: { 0: 'tie_bare' } },
  },
  sleeper: {
    drawer: { 0: 'sleeper_hug' }, tell: { 0: 'sleeper_hug' }, tellAfter: { 0: 'sugar_lump' }, hide: { 0: 'sleeper_feel' }, hidePaid: { 0: 'sleeper_feel' }, hold: { 0: 'sleeper_sit' },
    again: { tell: { 0: 'sleeper_hug', 1: 'sugar_lump' }, hold: { 0: 'sleeper_sit' } },
  },
  faceless: {
    drawer: { 0: 'faceless_list' }, packed: { 1: 'faceless_hair' }, tell: { 0: 'faceless_box' }, tellAfter: { 0: 'gold_coins' },
    hide: { 0: 'faceless_air' }, hidePaid: { 0: 'faceless_box' }, back: { 0: 'faceless_paper' },
    again: { tell: { 0: 'faceless_box', 1: 'gold_coins' } },
  },
  corner: {
    drawer: { 0: 'corner_sniff' }, packed: { 0: 'corner_fold' }, tell: { 0: 'corner_take' }, tellAfter: { 0: 'hourglass' },
    hidePaid: { 0: 'corner_take' }, back: { 0: 'corner_sit' }, hold: { 0: 'corner_sit' },
    again: { tell: { 0: 'corner_take', 1: 'hourglass' }, back: { 0: 'corner_sit' }, hold: { 0: 'corner_sit' } },
  },
  colour: {
    enter: { 0: 'colour_rise' }, drawer: { 0: 'colour_sink' }, tell: { 0: 'colour_take' }, back: { 0: 'colour_leave' }, hold: { 0: 'colour_floor' },
  },
  actor: {
    ends: { 0: 'actor_stage', 1: 'actor_stage' }, drawer: { 0: 'actor_tape' }, tell: { 0: 'actor_wear' }, tellAfter: { 0: 'cue_sheet' },
    hide: { 0: 'actor_arm' }, hidePaid: { 0: 'actor_arm' }, back: { 0: 'actor_fold' }, hold: { 0: 'actor_light' },
    again: { tell: { 0: 'actor_wear', 1: 'cue_sheet' }, back: { 0: 'actor_fold' }, hold: { 0: 'actor_wear' } },
  },
  rain: {
    enter: { 0: 'rain_enter' }, serve: { 0: 'rain_tea' }, drawer: { 0: 'rain_fold' }, tell: { 0: 'rain_open' }, tellAfter: { 0: 'rain_vial' },
    hide: { 0: 'rain_wipe' }, hidePaid: { 0: 'rain_vial' }, back: { 0: 'rain_back' }, hold: { 0: 'rain_hold' },
    again: { tell: { 0: 'rain_fold', 1: 'rain_vial' }, back: { 0: 'rain_back' }, hold: { 0: 'rain_hold' } },
  },
  beyond: {
    enter: { 0: 'beyond_enter' }, tell: { 0: 'beyond_take' }, tellAfter: { 0: 'sea_stone' }, hide: { 0: 'beyond_take' }, hidePaid: { 0: 'sea_stone' }, back: { 0: 'beyond_clear' }, hold: { 0: 'beyond_enter' },
    again: { enter: { 1: 'beyond_again' }, tell: { 0: 'beyond_take', 1: 'sea_stone' }, back: { 0: 'beyond_clear' }, hold: { 0: 'beyond_again' } },
  },
  cylinder: {
    enter: { 0: 'cylinder_land' }, probe: { budget: { 1: 'star_map' }, watch: { 0: 'cylinder_tag' } }, drawer: { 0: 'cylinder_fit' },
    tell: { 1: 'cylinder_zip' }, tellAfter: { 0: 'star_map' }, hidePaid: { 0: 'cylinder_zip', 1: 'star_map' }, back: { 0: 'cylinder_walk' },
    again: { tell: { 0: 'cylinder_zip', 1: 'star_map' }, back: { 1: 'cylinder_walk' } },
  },
  cats: {
    probe: { budget: { 1: 'whiskers' } }, packed: { 0: 'cats_eyes' }, tell: { 0: 'cats_key' }, tellAfter: { 0: 'whiskers' },
    hide: { 0: 'cats_scratch' }, hidePaid: { 0: 'cats_key' }, back: { 0: 'cats_down' },
    again: { tell: { 0: 'cats_key', 1: 'whiskers' }, back: { 1: 'cats_down' } },
  },
  shades: {
    enter: { 1: 'shades_wipe' }, probe: { budget: { 1: 'shades_lens' } }, broken: { 0: 'shades_look' }, fit: { 0: 'shades_case' },
    tell: { 1: 'shades_on' }, tellAfter: { 0: 'shades_lens' }, hidePaid: { 0: 'shades_case', 1: 'shades_lens' }, back: { 0: 'shades_wipe' }, hold: { 0: 'shades_wipe' },
    again: { tell: { 0: 'shades_on', 1: 'shades_lens' }, back: { 0: 'shades_wipe' } },
  },
  sprout: {
    probe: { budget: { 1: 'dry_soil' } }, drawer: { 0: 'sprout_pot' }, packed: { 0: 'sprout_root' },
    tell: { 0: 'sprout_take' }, tellAfter: { 0: 'dry_soil' }, hidePaid: { 0: 'sprout_label', 1: 'dry_soil' }, back: { 1: 'sprout_leaf' },
    again: { tell: { 0: 'sprout_take', 1: 'dry_soil' }, back: { 1: 'sprout_leaf' } },
  },
  echo: {
    enter: { 0: 'echo_tap' }, probe: { budget: { 1: 'echo_note' } }, tell: { 0: 'echo_wear' }, tellAfter: { 0: 'echo_note' },
    hide: { 0: 'echo_tip' }, hidePaid: { 1: 'echo_note' }, back: { 0: 'echo_tap' }, hold: { 0: 'echo_tap' },
    again: { tell: { 0: 'echo_wear', 1: 'echo_note' }, back: { 0: 'echo_tap' } },
  },
  tag: {
    probe: { budget: { 1: 'tag_timecard' } }, drawer: { 0: 'tag_trace' }, tell: { 1: 'tag_exit' }, tellAfter: { 0: 'tag_punched' },
    hide: { 0: 'tag_back' }, hidePaid: { 0: 'tag_timecard' }, afterBack: { 0: 'tag_row' },
  },
  mirror: {
    enter: { 2: 'mirror_button', 3: 'mirror_button' }, probe: { budget: { 0: 'mirror_shard' } }, tell: { 1: 'mirror_take' }, tellAfter: { 0: 'mirror_shard' },
    hide: { 0: 'mirror_take' }, hidePaid: { 0: 'mirror_shard' }, afterTell: { 0: 'coat_rebutton', 1: 'coat_rebutton' }, afterHide: { 0: 'room_stand' }, afterBack: { 1: 'charger_bag' },
  },
};
const DEAL_MENU: Partial<Record<KeptId, string>> = { gloves: 'dealGloves', necklace: 'dealNecklace', tie: 'dealTie', pajama: 'dealPajama', coat: 'dealCoat', watch: 'dealWatch', box: 'dealBox', cape: 'dealCape', umbrella: 'dealUmbrella', shoes: 'dealShoes', suitcase: 'dealSuitcase', key: 'dealKey', glasses: 'dealGlasses', pot: 'dealPot', earphone: 'dealEarphone', nametag: 'dealNametag', charger: 'dealCharger' };
/** 문밖에 서 있는 손님 */
const DOOR_CUTS: Partial<Record<NightPerson, CutId>> = { sleeper: 'door_sleeper', faceless: 'door_faceless', heosu: 'door_heosu', corner: 'door_corner', colour: 'door_colour', actor: 'door_actor', rain: 'door_rain', beyond: 'beyond_enter', cylinder: 'door_cylinder', cats: 'door_cats', shades: 'door_shades', sprout: 'door_sprout', echo: 'door_echo' };
/** 걸치고 온 모습 그대로 문밖에 선 손님 */
const DOOR_AGAIN: Partial<Record<NightPerson, CutId>> = { shades: 'door_shades_again', sprout: 'door_sprout_again', echo: 'door_echo_again' };

// ---------------------------------------------------------------- 마감

/** 팻말을 뒤집고 저녁 문자(6일차)를 읽는다. 불을 끄고 셔터를 내린 뒤, 셔터 뒤에서 새벽 근무 수칙을 읽는다. page가 없으면 새 쪽지가 오지 않는 날이다 */
export function* closing(s: State, lines: readonly string[], noteId: string, page: NotePage | null, evening?: Flow): Flow {
  yield* clock(s, '18:00');
  yield { type: 'sfx', id: 'sign_flip' };
  if (evening) yield* evening;
  yield { type: 'sfx', id: 'lights_off' }; // 불이 꺼진 다음에 어두워진 매장을 본다
  yield* say(s, lines);
  s.shift = 'dawn';
  yield page ? { type: 'shutter', down: true } : { type: 'shutter', down: true, quiet: true };
  if (page) {
    s.dawnRules = dawnPage(page);
    yield* ask({ id: noteId, kind: 'note', page });
  }
  s.bookOpen = true;
  yield* clock(s, NIGHT_TIMES[0]);
  yield { type: 'shutter', down: false };
}

// ---------------------------------------------------------------- 오늘 밤 올 손님

/** again: 숨겨 판 물건을 걸치고 온다. held: 어젯밤에 미뤘다 */
export interface Guest { who: NightPerson; item: KeptId; again: boolean; held: boolean }
/** 숨겨 판 짝과 미룬 짝이 먼저, 그다음 오늘 접수한 순서로 온다. 넘어간 손님의 물건은 찾아오는 이가 없다 */
export function guests(s: State): Guest[] {
  const of = (item: KeptId, again: boolean, held: boolean): Guest => ({ who: SEEKER[item] as NightPerson, item, again, held });
  const back = s.returned.filter((x) => x.day === s.day).map((x) => of(x.item, true, false));
  // 한 번 미룬 짝만 다음 밤에 온다. 한 번이라도 숨겨 판 짝은 걸치고 온 모습 그대로다
  const held = s.deals.filter((d) => d.day === s.day - 1 && d.kind === 'hold' && s.deals.filter((x) => x.item === d.item && x.kind === 'hold' && x.day < s.day).length < HOLD_MAX).map((d) => of(d.item, s.returned.some((x) => x.item === d.item), true));
  const fresh = s.cards.filter((c) => c.day === s.day && !!SEEKER[c.item] && !c.byStaff).map((c) => of(c.item, false, false));
  return [...back, ...held, ...fresh];
}
/** 첫 줄을 먼저 읽은 뒤 나머지 줄의 컷씬 자리 */
const shift = (c: Cues = {}): Cues => Object.fromEntries(Object.entries(c).map(([k, v]) => [Number(k) - 1, v]));
const holds = (s: State, item: KeptId): number => s.deals.filter((d) => d.item === item && d.kind === 'hold').length;
/** 밤손님이 걸치고 있어서 서랍에 없는 물건 */
export const worn = (s: State): KeptId[] => [...new Set([...guests(s).filter((g) => g.again).map((g) => g.item), ...s.returned.filter((x) => x.day === s.day).map((x) => x.item)])];

/** 바깥에서 온 색이 다녀간 자리: 들어오면 리본과 명찰이, 나가면 그다음 장면의 조명이 회색이 된다 */
const gray = (s: State, p: Partial<State['gray']>): Flow => scene(s, { gray: { ...s.gray, ...p } });

/** 한 손님씩 30분 간격으로 온다. 넷이 넘으면 나머지는 문밖에서 만난다 */
export function* nightGuests(s: State): Flow {
  if (s.day === 7) { yield* sundayGuests(s); return; }
  const list = guests(s);
  for (const [i, g] of list.entries()) {
    const at = NIGHT_TIMES[Math.min(i, NIGHT_TIMES.length - 1)] as string;
    // 두 밤째 오는 손님은 같은 물음이 또 나오므로 앞에 날을 붙인다
    yield* (i >= INSIDE ? nightOutside : g.again ? nightAgain : nightVisit)(s, g.who, at, g.held ? `d${s.day}.` : '');
  }
  if (list.length === 0) yield* emptyNight(s);
}
/** 일요일 밤: 돌아온 손님과 미룬 손님 → 명찰을 단 손님 → 거울 속 손님 → 내 서랍 */
function* sundayGuests(s: State): Flow {
  const fixed: NightPerson[] = ['tag', 'mirror'];
  for (const [i, g] of guests(s).filter((x) => !fixed.includes(x.who)).entries()) {
    const at = SUNDAY.late[Math.min(i, SUNDAY.late.length - 1)] as string;
    const pre = g.held ? 'd7.' : '';
    if (i > 0) yield* nightOutside(s, g.who, at, pre, g.again);
    else yield* (g.again ? nightAgain : nightVisit)(s, g.who, at, pre);
  }
  for (const id of fixed) yield* nightVisit(s, id, nightDef(id).time);
  yield* myDrawer(s);
}
/** 카운터 맨 안쪽의 내 서랍. 충전기를 돌려보낸 밤에만 열린다. 무엇을 골라도 결말은 바뀌지 않는다 */
function* myDrawer(s: State): Flow {
  const m = STORY.mine;
  yield* clock(s, SUNDAY.drawer);
  yield* say(s, m.enter, { 0: 'drawer_shut' });
  if (s.outcomes.charger !== 'back') { yield* say(s, m.shut, { 0: 'drawer_shut' }); return; }
  yield* say(s, m.open, { 0: 'drawer_watch', 1: 'drawer_watch', 2: 'drawer_watch' });
  if ((yield* choose('mine.drawer', 'mine', opts('touch', 'shut'))) === 'touch') yield* say(s, m.touch, { 0: 'drawer_touch' });
  else yield* say(s, m.close, { 0: 'drawer_shut' });
}
/** 거울에 금이 하나 더 가거나, 하나가 아문다 */
function* crack(s: State, p: NightDef, by: 1 | -1): Flow {
  if (!p.crack) return;
  s.cracks += by;
  yield* look(s, s.cracks > 0 ? p.crack.look : p.sprite);
}

function* arrive(s: State, id: NightPerson, at: string, sprite: string, again: boolean): Flow {
  const p = nightDef(id);
  yield* clock(s, at);
  yield { type: 'sfx', id: p.sfx };
  yield* scene(s, { mark: p.mark ? { kind: p.mark, level: 1 } : null, ...(p.atDoor ? { breath: true } : {}) });
  yield* enter(s, id, sprite, { night: true, step: again ? 'close' : 'greet', ...(p.atDoor ? { outside: true, whole: true } : {}) });
}

export function* nightVisit(s: State, id: NightPerson, at: string, pre = ''): Flow {
  const p = nightDef(id);
  const cuts = NIGHT_CUTS[id];
  if (id === 'actor') yield* gray(s, { light: true }); // 배우는 늘 회색 조명 아래에 선다
  yield* arrive(s, id, at, p.sprite, false);
  yield* say(s, p.enter.slice(0, 1), cuts.enter);
  if (id === 'colour') yield* gray(s, { ribbon: true, tag: true });
  yield* say(s, p.enter.slice(1), shift(cuts.enter));
  yield* guide(s, 'night');
  const g = yield* choose(`${pre}${id}.greet`, 'greet', opts('bright', 'nod', 'direct'));
  if (g === 'bright') yield* deepen(s);
  const ends = p.greetEnds === g;
  const rude = p.greetRule?.[g];
  if (rude !== undefined) yield* crack(s, p, 1);
  yield* say(s, p.greet[g] ?? [], ends ? cuts.ends : {});
  if (rude !== undefined) yield* violate(s, rude);
  if (ends) { record(s, id, p.wants, 'hold'); yield* leave(s, []); return; }
  if (p.serve) {
    const c = yield* choose(`${pre}${id}.tea`, 'tea', opts('tea', 'none'));
    const wet = p.serveRule?.[c];
    yield* say(s, p.serve[c] ?? [], cuts.serve);
    if (wet !== undefined) { yield* deepen(s); yield* violate(s, wet); }
  }

  yield* step(s, 'probe');
  yield* probing(s, id, p.probe, function* (q) {
    const card = q === 'watch' && p.clue ? s.cards.find((c) => c.item === p.wants) : undefined;
    if (card) card.clue = card.clue ? `${card.clue} · ${p.clue}` : p.clue as string;
    const rule = p.probeRule[q];
    if (rule === undefined) return;
    yield* deepen(s);
    yield* crack(s, p, 1);
    yield* violate(s, rule);
  }, pre, cuts.probe);
  if (p.must && !s.asked[id]?.includes(p.must.probe)) { yield* say(s, p.must.lines); yield* violate(s, p.must.rule); }

  yield* step(s, 'propose');
  yield* tip(s, 'drawer');
  for (let n = 1; ; n++) {
    const pick = yield* ask({ id: `${pre}${id}.drawer${n}`, kind: 'drawer', items: [...s.drawer] });
    if (pick === p.wants) { yield* scene(s, { slip: p.wants }); yield* say(s, p.drawer.right, cuts.drawer); break; }
    yield* say(s, pick === 'none' ? p.drawer.none : p.drawer.wrong[pick as KeptId] ?? p.drawer.none);
    if (pick !== 'none' && p.drawer.wrongRule !== undefined) yield* violate(s, p.drawer.wrongRule);
  }
  if (p.talk && s.cards.find((c) => c.item === p.wants)?.why) {
    // 접수할 때 사연을 들었으면 카드를 읽어 줄 수 있다. 결과는 바뀌지 않는다
    const t = yield* choose(`${pre}${id}.talk`, 'talk', p.mimic ? opts('read', 'mimic', 'none') : opts('read', 'none'));
    if (t === 'mimic' && p.mimic) { yield* say(s, p.mimic.lines); yield* deepen(s); yield* violate(s, p.mimic.rule); }
    if (t === 'read') {
      yield* say(s, p.talk);
      if (p.crack && s.cracks > 0) { yield* say(s, p.crack.heal); yield* crack(s, p, -1); }
      if (p.talkRule !== undefined) { yield* deepen(s); yield* violate(s, p.talkRule); }
    }
  }
  if (p.fit && !p.plain) {
    const f = yield* choose(`${pre}${id}.fit`, p.fitMenu ?? 'fit', opts('offer', 'hand'));
    const broken = p.fitRule?.[f];
    yield* say(s, p.fit[f as 'offer' | 'hand'], broken !== undefined ? cuts.broken : cuts.fit);
    if (broken !== undefined) { yield* deepen(s); yield* violate(s, broken); }
  }
  let boxed = false;
  if (s.day >= 2 && !p.plain) {
    // 2일차부터: 상자를 미리 펴 둔다. 수칙이 걸린 손님이 아니면 결과는 바뀌지 않는다
    yield* tip(s, 'pack');
    const box = p.packMenu;
    const b = yield* (box ? choose(`${pre}${id}.pack`, box.menu, opts(...box.options)) : choose(`${pre}${id}.pack`, 'pack', opts('red', 'gold', 'none')));
    boxed = b !== 'none';
    const wrong = p.packRule?.[b];
    yield* say(s, p.pack?.[b] ?? [], wrong !== undefined ? cuts.packed : {});
    if (wrong !== undefined) yield* violate(s, wrong);
  }

  yield* step(s, 'close');
  yield* guide(s, 'deal');
  const d = yield* deal(s, id, pre, boxed);
  if (p.atDoor) yield* fogged(s, d);
  yield* wiped(s, p, p.leaveBy?.[d] ?? p.leave);
  if (id === 'colour') yield* gray(s, { light: true });
  if (d === 'tell' && p.gone) yield* say(s, p.gone, cuts.gone);
  if (p.after) yield* afterwards(s, p, d, cuts);
}
/** 나간 뒤에 이어지는 장면. 거울 앞이었으면 거울에 남은 금까지 */
function* afterwards(s: State, p: NightDef, d: Outcome, cuts: NightCues): Flow {
  const a = p.after?.[d];
  const cue = d === 'tell' ? cuts.afterTell : d === 'hide' ? cuts.afterHide : cuts.afterBack;
  if (a?.sound) yield { type: 'sfx', id: a.sound };
  if (p.crack && d === 'back') {
    s.drawer = s.drawer.filter((x) => x !== 'charger'); // 한서진이 그 밤에 직접 꺼내 간다
    // 물러난 거울에는 금도 남지 않는다
    yield* say(s, a?.lines.slice(0, 1) ?? [], cue);
    if (s.cracks > 0) { s.cracks = 0; yield* say(s, p.crack.gone); }
    yield* say(s, a?.lines.slice(1) ?? [], shift(cue));
    return;
  }
  yield* say(s, a?.lines ?? [], cue);
  if (p.crack) yield* say(s, s.cracks > 0 ? p.crack.left : p.crack.clear);
}

/** 나간다. 사연을 말하고 판 문 밖의 손님이 유리에 김을 남겼으면, 노파가 돌아보고 나간 뒤에 누가 닦는다 */
function* wiped(s: State, p: NightDef, lines: readonly string[]): Flow {
  const wipe = s.fog && s.deals.some((x) => x.day === s.day && x.who === 'beyond' && x.kind === 'tell') ? p.wipe : undefined;
  yield* leave(s, [...(wipe?.turn ?? []), ...lines]);
  if (wipe) { yield* say(s, wipe.after, { 1: 'wipe_fog' }); yield* scene(s, { fog: false }); }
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
  const n = holds(s, item);
  if (s.day === 7) return [{ id: 'hold', why: 'lastDay' }]; // 일요일에는 미룰 수 없다
  if (s.day < 2 || n >= HOLD_MAX) return [];
  if (n > 0) yield* tip(s, 'lastHold');
  else if (s.drawer.includes(item)) yield* tip(s, 'hold'); // 걸치고 온 물건은 서랍에 없다
  return opts('hold');
}

function* deal(s: State, id: NightPerson, pre: string, boxed: boolean): Flow<Outcome> {
  const p = nightDef(id);
  const words = boxed && p.boxed ? p.boxed : p;
  const item = p.wants;
  const cuts = NIGHT_CUTS[id];
  const hold = yield* holdOption(s, item);
  let sure = !p.confirm;
  for (let n = 1; ; n++) {
    const d = (yield* choose(`${pre}${id}.deal${n}`, DEAL_MENU[item] as string, [{ id: 'tell' }, p.noHide ? { id: 'hide', why: p.noHide } : { id: 'hide' }, { id: 'back' }, ...hold])) as Outcome;
    if (d === 'hide') {
      if (!sure && (yield* choose(`${pre}${id}.sure${n}`, 'confirm', opts('yes', 'no'), id)) === 'no') continue;
      sure = true;
      if ((yield* ask({ id: `${pre}${id}.act${n}`, kind: 'act', item })) !== 'done') continue;
    }
    const card = record(s, id, item, d);
    if (s.gray.ribbon) yield* gray(s, { ribbon: false });
    if (d === 'back') yield* say(s, p.back, cuts.back);
    if (d === 'hold') yield* say(s, p.hold ?? [], cuts.hold);
    if (p.pay && (d === 'tell' || d === 'hide')) s.ledger.push({ who: id, label: p.pay.label });
    if (d === 'tell') {
      const told = !!(card.whom ?? card.why ?? card.clue);
      const lines = told ? words.tell : words.tellEmpty;
      const at = (told ? cuts.tell : cuts.tellEmpty ?? cuts.tell) ?? {};
      yield* say(s, lines.slice(0, 1), at);
      if (p.broke && s.violations.some((v) => v.day === s.day && v.rule === p.broke?.rule)) yield* say(s, p.broke.lines, at[1] ? { 0: at[1] } : {});
      yield* say(s, lines.slice(1), shift(at));
      yield* say(s, p.tellAfter, cuts.tellAfter);
    }
    if (d === 'hide') {
      yield* say(s, words.hide.slice(0, 1), cuts.hide);
      yield { type: 'sale', amount: keptDef(item).price };
      yield* say(s, words.hide.slice(1), cuts.hidePaid);
    }
    return d;
  }
}

/** 숨겨 판 물건이 반품된 날 밤: 그 물건을 걸치고 와서 첫마디만 하고 고르는 자리로 간다. 또 숨기고 팔 수는 없다 */
export function* nightAgain(s: State, id: NightPerson, at: string, pre = ''): Flow {
  const p = nightDef(id);
  const a = p.again;
  if (!a) return;
  const cuts = NIGHT_CUTS[id].again ?? {};
  if (id === 'actor') yield* gray(s, { light: true });
  yield* arrive(s, id, at, a.sprite, true);
  yield* say(s, a.enter, cuts.enter);
  yield* scene(s, { slip: p.wants });
  const d = (yield* choose(`${pre}${id}.again`, DEAL_MENU[p.wants] as string, [{ id: 'tell' }, { id: 'hide', why: 'hidden' }, { id: 'back' }, ...(yield* holdOption(s, p.wants)).map((o) => ({ ...o, menu: 'worn' }))])) as 'tell' | 'back' | 'hold';
  record(s, id, p.wants, d);
  if (d === 'hold') yield* deepen(s);
  if (d === 'tell') s.ledger.push({ who: id, label: a.pay.label });
  yield* say(s, a[d].slice(0, 1), cuts[d]);
  if (p.atDoor) yield* fogged(s, d);
  else if (d === 'back') yield* look(s, p.sprite); // 벗어 놓고 간다
  yield* say(s, a[d].slice(1), cuts[d]?.[1] ? { 0: cuts[d][1] } : {});
  yield* wiped(s, p, p.leave);
}

/** 문 밖의 손님이 떠난 자리: 물건을 받아 갔으면 유리 한쪽 모서리에만 김이 남고, 아니면 맑아진다 */
const fogged = (s: State, d: Outcome): Flow => scene(s, { breath: false, fog: d === 'tell' || d === 'hide' });

/** 다섯 번째부터: 문 유리 너머로 첫마디만 듣는다. 숨기고 팔거나 미룰 수 없고, 어길 수칙도 없다 */
function* nightOutside(s: State, id: NightPerson, at: string, pre: string, again = false): Flow {
  const p = nightDef(id);
  const a = again && p.again?.door ? p.again : null; // 걸치고 온 모습 그대로
  const door = a?.door ?? p.door;
  const cut = a ? DOOR_AGAIN[id] : DOOR_CUTS[id];
  if (id === 'colour') yield* gray(s, { tag: true });
  yield* clock(s, at);
  yield { type: 'sfx', id: 'glass_tap' };
  yield* scene(s, { breath: true });
  yield* enter(s, id, a?.sprite ?? p.sprite, { night: true, step: 'close', outside: true });
  yield* say(s, a?.enter ?? p.door?.enter ?? p.enter, cut ? { 0: cut, 1: cut } : {});
  yield* tip(s, 'door');
  yield* scene(s, { slip: p.wants });
  const d = (yield* choose(`${pre}${id}.door`, DEAL_MENU[p.wants] as string, [{ id: 'tell' }, { id: 'hide', why: 'door' }, { id: 'back' }, { id: 'hold', why: s.day === 7 ? 'lastDay' : 'door', ...(a ? { menu: 'worn' } : {}) }])) as 'tell' | 'back';
  record(s, id, p.wants, d);
  if (d === 'tell' && p.pay) s.ledger.push({ who: id, label: p.pay.label });
  yield* say(s, door?.[d] ?? p[d]);
  if (p.atDoor) yield* fogged(s, d); else yield* scene(s, { breath: false });
  yield* leave(s, []);
}

/** 아무도 오지 않는 밤 */
export function* emptyNight(s: State): Flow {
  yield* scene(s, { breath: true });
  // 찾아올 이가 없는 물건(다른 직원이 받은 시계)은 서랍에 남아 있다
  yield* say(s, STORY.emptyNight.slice(s.drawer.length === 0 ? 0 : 1, 2));
  yield* scene(s, { breath: false });
  yield* say(s, STORY.emptyNight.slice(2));
  yield* say(s, EMPTY_THING[s.day] ?? []); // 밤마다 달라진 것이 하나 있다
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
