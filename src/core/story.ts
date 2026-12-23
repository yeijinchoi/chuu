import { DAY_PEOPLE, DUSK, FIRST_CONTACTS, NIGHT_PEOPLE, STORY, dayDef, keptDef, nightDef } from './data';
import { coming, dayVisit, handedOver, pickup, revisit, textable, texting } from './afternoon';
import { at0444, closing, nightGuests, nightVisit } from './dawn';
import { ask, choose, clock, enter, guide, leave, message, opts, power, say, scene, type Cues } from './parts';
import { endingOf, released, reportOf } from './results';
import { HAND_ASK, HOLD_MAX, OLD_TARGET, SCORE, TARGET } from './rules';
import type { CutId, DayPerson, Ending, Flow, KeptId, NotePage, State } from './types';

type Day = keyof typeof TARGET;
const goal = (oldDays: number, day: Day): number => (day <= oldDays ? OLD_TARGET : TARGET)[day];
/** oldDays: 목표를 낮추기 전에 정산을 마친 날 수. 새 게임은 0이다 */
export function newState(name: string, seed: number, oldDays = 0): State {
  return {
    name, seed, oldDays, day: 1, clock: '12:30', shift: 'afternoon', target: goal(oldDays, 1), calm: 100, visitor: null,
    sales: [], deals: [], returned: [], textsLeft: SCORE.texts, sent: {}, liking: {}, asked: {},
    cards: [], drawer: [], outcomes: {}, ledger: [], mannerSlips: [], violations: [], vips: [], regulars: [], contacts: [...FIRST_CONTACTS],
    giftBox: null, dawnRules: 0, handover: false, blamed: [], excluded: false, excludedOn: null, power: null, cracks: 0, stage: 'store', ending: null, bookOpen: false, messages: [], tips: [], slip: null, cut: null, mark: null, breath: false, fog: false, gray: { ribbon: false, tag: false, light: false }, lastLine: null,
  };
}

/**
 * 이야기 전체. 물음 id는 저장 기록의 열쇠라서 한 번 낸 뒤에는 바꾸지 않는다.
 * 새 날에 같은 물음이 또 나오면 앞에 날(d2. d3.)을 붙인다.
 */
export function* story(s: State): Flow {
  yield* day1(s);
  yield* morning(s, 2);
  yield* nextDay(s, 2, 'dawn2', STORY.at0444.message2);
  yield* morning(s, 3);
  yield* nextDay(s, 3, 'dawn3', STORY.at0444.message3);
  yield* morning(s, 4);
  yield* nextDay(s, 4, 'dawn4', STORY.at0444.message4);
  yield* morning(s, 5);
  yield* nextDay(s, 5, 'dawn5', STORY.at0444.message5);
  yield* morning(s, 6);
  yield* nextDay(s, 6, null, STORY.at0444.message6);
  yield* morning(s, 7);
  yield* nextDay(s, 7, 'dawn6', STORY.at0444.message7);
  yield* ask({ id: 'week', kind: 'week' });
  yield* monday(s);
  for (;;) yield* ask({ id: 'end', kind: 'end' });
}

function* day1(s: State): Flow {
  yield { type: 'sfx', id: 'door_chime' };
  yield* say(s, STORY.arrive, { 1: 'note_phone' });
  yield* ask({ id: 'note.manner', kind: 'note', page: 'manner' });
  yield* say(s, STORY.phoneFound);
  yield* say(s, STORY.phoneLocked);
  yield* texting(s, 'texting', 'texting');
  yield* open(s);
  for (const id of DAY_PEOPLE[1]) yield* dayVisit(s, id);
  yield* closing(s, STORY.closing, 'note.dawn', 'dawn');
  for (const id of NIGHT_PEOPLE) yield* nightVisit(s, id, nightDef(id).time);
  yield* at0444(s, 'reply0444', STORY.at0444.message);
  yield* settle(s, 'report');
}

/** 2일차부터의 하루: 문자 영업 → 다시 온 손님(처음 만난 차례) → 새 손님 → 새벽(맡긴 차례) → 정산. 차례는 people.json의 시각이 정한다.
 * 새벽 근무에서 빠진 뒤에는 업무폰도 새벽도 없이 낮만 지나간다 */
function* nextDay(s: State, n: 2 | 3 | 4 | 5 | 6 | 7, page: NotePage | null, text: string): Flow {
  const d = `d${n}.`;
  // 토요일: 다시 온 손님을 부를 수 있는 마지막 날이다. 폰 배터리도 한 칸 줄어 보인다 (ui/status.ts)
  if (n === 6 && !s.excluded) yield* say(s, textable(s).length > 0 ? STORY.lastCall : STORY.lastCall.slice(0, 1));
  // 다시 부를 VIP가 없으면 문자 영업은 건너뛴다
  if (!s.excluded && textable(s).length > 0) yield* texting(s, `${d}texting`, n === 7 ? 'texting' : 'recall');
  if (s.power !== null) { yield* power(s, 0); yield* say(s, STORY.power.off); }
  yield* open(s);
  yield* comeBack(s);
  const last = DAY_PEOPLE[n].at(-1) as DayPerson;
  const again = coming(s);
  // 어제 산 물건을 찾으러 오는 손님. 다른 직원이 응대했으면 그 직원이 건네는 말이 있을 때만 온다
  const yesterday = DAY_PEOPLE[(n - 1) as 1 | 2 | 3 | 4 | 5 | 6].filter((id) => { const p = dayDef(id).pickup; return !!p && (!!p.handed || s.sales.some((x) => x.who === id)); });
  const visits: { at: string; run: () => Flow }[] = [
    ...DAY_PEOPLE[n].map((id) => ({ at: dayDef(id).time, run: () => (id === last && s.handover ? handedOver(s, id) : dayVisit(s, id)) })),
    ...yesterday.map((id) => ({ at: dayDef(id).pickup?.time ?? '', run: () => (again.includes(id) ? revisit(s, id, true) : pickup(s, id)) })),
    ...again.filter((id) => !yesterday.includes(id)).map((id) => ({ at: dayDef(id).revisit?.time ?? '', run: () => revisit(s, id) })),
  ];
  for (const v of visits.sort((x, y) => x.at.localeCompare(y.at))) yield* v.run();
  if (s.excluded) {
    yield* clock(s, '18:00');
    yield { type: 'sfx', id: 'sign_flip' };
    yield* settle(s, `${d}report`);
    return;
  }
  yield* closing(s, DUSK[s.day] ?? [], `${d}note.dawn`, page, evening(s));
  yield* nightGuests(s);
  yield* at0444(s, `${d}reply0444`, text);
  yield* settle(s, `${d}report`);
}

function* open(s: State): Flow {
  yield* clock(s, '13:00');
  yield { type: 'sfx', id: 'sign_flip' };
  yield* guide(s, 'goal');
}
/** 하루의 끝: 셔터를 내리고 → 새벽 장부 → 정산서를 보낸다. 셔터는 다음 날 아침(day)에 올라간다 */
function* settle(s: State, id: string): Flow {
  if (!s.excluded) yield* clock(s, '05:00');
  if (s.gray.light) yield* scene(s, { gray: { ...s.gray, light: false } }); // 색이 마지막 손님이었으면 04:44까지 회색이다
  yield { type: 'close' };
  if (s.day === 1 || s.deals.some((d) => d.day === s.day && (d.kind === 'tell' || d.kind === 'hide') && nightDef(d.who).pay)) yield* say(s, STORY.ledger);
  yield* guide(s, 'report');
  // 넘어간 손님의 물건은 하루가 지나도 찾아오는 이가 없으면 미수령이 된다
  for (const c of s.cards) if (c.byStaff && c.day < s.day) c.stamp = 'unclaimed';
  // 두 번 미룬 물건도 그다음 밤에는 찾아오는 이가 없다
  for (const c of s.cards) { const h = s.deals.filter((d) => d.item === c.item && d.kind === 'hold'); if (h.length >= HOLD_MAX && h.every((d) => d.day < s.day)) c.stamp = 'unclaimed'; }
  if (reportOf(s).blamed) s.blamed.push(s.day);
  if (!s.excluded && s.blamed.includes(s.day) && s.blamed.includes(s.day - 1)) { s.excluded = true; s.excludedOn = s.day; }
  yield* ask({ id, kind: 'report' });
  if (s.excludedOn === s.day) yield* say(s, s.day === 7 ? STORY.excluded.after7 : s.day === 6 ? STORY.excluded.after6 : s.day === 5 ? STORY.excluded.after5 : s.day === 4 ? STORY.excluded.after4 : STORY.excluded.after);
}

// ---------------------------------------------------------------- 다음 날 아침

const BOX_CUTS: Partial<Record<KeptId, CutId>> = { gloves: 'box_gloves', necklace: 'box_necklace', tie: 'box_tie', pajama: 'box_pajama', coat: 'box_coat', watch: 'box_watch', cape: 'box_cape', umbrella: 'box_umbrella', shoes: 'box_shoes', suitcase: 'box_suitcase', key: 'box_key', glasses: 'box_glasses', pot: 'box_pot', earphone: 'box_earphone', nametag: 'box_nametag', charger: 'box_charger' };
/** 결과 문자에 붙는 사진. 없으면 `물건_갈래` */
const RESULT_PHOTO: Partial<Record<KeptId, Record<'tell' | 'back', string>>> = { suitcase: { tell: 'jamie_one', back: 'jamie_two' }, key: { tell: 'ma_plan', back: 'ma_hand' }, glasses: { tell: 'yeom_tell', back: 'yeom_back' }, pot: { tell: 'bang_tell', back: '' }, earphone: { tell: 'noh_tell', back: 'noh_back' } };
const boxCut = (item?: KeptId): Record<number, CutId> => { const c = item && BOX_CUTS[item]; return c ? { 0: c } : {}; };

/** 어젯밤에 고른 것이 돌아온다: 반품 상자 → 문자. 직접 찾아오는 손님은 영업을 시작한 뒤에 온다(comeBack). 인계 안내는 반품이 있으면 상자 바로 뒤, 없으면 맨 뒤다 (docs/SCRIPT_V2_REVISIT.md §4) */
function* morning(s: State, day: Day): Flow {
  const handover = reportOf(s).handover;
  const night = s.deals.filter((d) => d.day === s.day);
  const closed = (item: KeptId): string | undefined => night.find((d) => d.item === item)?.kind;
  Object.assign(s, {
    day, shift: 'afternoon', clock: '12:30', breath: false, fog: false, bookOpen: false, handover, target: goal(s.oldDays, day), calm: 100, textsLeft: SCORE.texts, liking: {},
    // 미룬 물건과 아무도 찾아오지 않은 물건만 서랍에 남는다. 나머지는 주인이 찾아갔다
    drawer: s.drawer.filter((x) => !s.outcomes[x] || s.outcomes[x] === 'hold'),
  });
  // VIP가 된 손님은 다음 날 아침 연락처에 오른다
  s.contacts.push(...s.vips.filter((v) => !s.contacts.includes(v)));
  if (s.day === 7 && !s.excluded) s.contacts.push(...DAY_PEOPLE[7].filter((v) => dayDef(v).fixed && !s.contacts.includes(v)));
  yield { type: 'day' };
  const m = STORY.morning;
  const phone = !s.excluded; // 업무폰을 돌려준 아침에는 문자가 오지 않는다
  const p = s.day === 2 ? '' : `d${s.day}.`;
  const back = night.filter((d) => d.kind === 'hide');
  yield* say(s, m.start);
  if (back.length > 0) {
    // 둘 다 돌아왔으면 상자가 하나씩 열린다
    yield* say(s, m.box, { 1: boxCut(back[0]?.item)[0] as CutId });
    if (s.returned.length === 0) yield* say(s, m.boxThought, boxCut(back[1]?.item));
    for (const { item, amount } of back) {
      yield* ask({ id: `${p}returned.${item}`, kind: 'returned', item, amount, remark: remark(s, item), first: s.returned.length === 0 });
      s.returned.push({ day: s.day, item, amount });
      const card = s.cards.find((c) => c.item === item);
      if (card) card.stamp = 'returned';
      yield { type: 'clock' };
    }
  }
  if (handover && back.length > 0) yield* say(s, [`> ${m.handover}`]);

  const h = closed('gloves');
  if (phone && (h === 'tell' || h === 'back')) {
    const t = m.hanyeoreum[h];
    yield* message(s, { with: 'hanyeoreum', dir: 'in', text: t.text, photo: h === 'back' ? 'glove_hand' : `gift_${s.giftBox ?? 'red'}`, alt: t.photo });
    yield* photo(p ? `${p}photo.gloves` : 'photo');
  }
  const k = closed('tie');
  if ((k === 'tell' || k === 'back') && s.returned.some((x) => x.item === 'tie')) {
    // 매듭을 푼 채로 돌아왔던 넥타이: 찾는 사람이 없다
    if (k === 'back') yield* say(s, m.kang.untied, { 0: 'tie_bare' });
  } else if (phone && (k === 'tell' || k === 'back')) {
    const t = m.kang[k];
    if (k === 'tell') yield* say(s, m.kang.tell.counter, { 0: 'tie_new' });
    yield* message(s, { with: 'kang', dir: 'in', text: t.text, photo: k === 'back' ? 'frame_tie' : 'frame_bare', alt: t.photo });
    yield* photo(`${p}photo.tie`);
  }
  for (const [item, who] of [['cape', 'song'], ['coat', 'yoon'], ['suitcase', 'jamie'], ['watch', 'park'], ['key', 'ma'], ['glasses', 'yeom'], ['pot', 'bang'], ['earphone', 'noh']] as const) {
    const c = closed(item);
    if (!phone || (c !== 'tell' && c !== 'back') || late(s, item, c)) continue;
    yield* result(s, who, item, c);
  }
  const b = closed('box');
  if (phone && (b === 'tell' || b === 'back')) {
    // 어느 쪽을 골랐어도 같은 문자다
    yield* message(s, { with: 'cha', dir: 'in', text: m.cha.text, photo: 'box_empty', alt: m.cha.photo });
    yield* photo(`${p}photo.box`);
  }

  const u = closed('umbrella');
  if (u === 'tell') yield* say(s, m.do.tell);
  // 우산을 팔면 도민혁은 우산을 잊는다. 어느 쪽으로 팔았든 처음 판 다음 아침에 꼭 한 번 보인다
  if (u === 'hide' ? s.returned.filter((x) => x.item === 'umbrella').length === 1 : u === 'tell' && !s.returned.some((x) => x.item === 'umbrella')) yield* say(s, m.do.forget);

  if (closed('shoes') === 'tell' && !caller(s, s.day - 1)) yield* say(s, m.lee.tell, { 0: 'mop_line' });
  if (handover && back.length === 0) yield* say(s, [`> ${m.handover}`]);
  if (s.day === 3) yield* say(s, STORY.packLedger, { 0: 'pack_ledger', 1: 'pack_ledger' });
  if (s.day === 7 && !s.excluded) { yield* power(s, 1); yield* say(s, STORY.power.low); }
}

/** 어젯밤에 물건이 매장을 떠난 손님 가운데 오늘 직접 찾아오는 한 분. 앞 순서의 손님이 먼저다 */
function caller(s: State, night: number): { who: 'jin' | 'oh' | 'do' | 'lee' | 'bang'; kind: string } | null {
  const closed = (item: KeptId): string => s.deals.find((d) => d.day === night && d.item === item)?.kind ?? '';
  for (const [who, item, kinds] of [['jin', 'necklace', ['tell', 'hide', 'back']], ['oh', 'pajama', ['tell', 'back']], ['do', 'umbrella', ['back']], ['lee', 'shoes', ['back']]] as const) {
    const kind = closed(item);
    if ((kinds as readonly string[]).includes(kind)) return { who, kind };
  }
  return closed('pot') === 'back' && closed('shoes') !== 'tell' ? { who: 'bang', kind: 'back' } : null;
}

/** 영업을 시작하면 첫 손님으로 들어와 용건을 말한다. 돌려받을 물건이 있으면 내가 꺼내 드린다 */
function* comeBack(s: State): Flow {
  const c = caller(s, s.day - 1);
  if (!c) return;
  const { who, kind } = c, m = STORY.morning, v = STORY.comeBack;
  const hand = (): Flow<string> => choose(`${who}${HAND_ASK}`, 'hand', opts(who));
  yield { type: 'sfx', id: 'door_chime' };
  yield* enter(s, who, who === 'jin' ? (kind === 'back' ? 'jin_bare' : 'jin_black') : dayDef(who).sprite, { passing: true });
  if (who === 'jin' && kind === 'back') { yield* say(s, v.jin.back); yield* hand(); yield* say(s, v.jin.give); yield* say(s, m.jin.back, { 0: 'jin_pearl', 1: 'jin_wrap' }); }
  else if (who === 'jin') { yield* say(s, v.jin.black); yield* say(s, m.jin[kind as 'tell' | 'hide']); }
  else if (who === 'oh' && kind === 'back') { yield* say(s, v.oh.back); yield* hand(); yield* say(s, m.oh.back); }
  else if (who === 'oh') yield* say(s, m.oh.tell);
  else if (who === 'bang') { yield* say(s, v.bang.back); yield* say(s, m.bang.back, { 0: 'bang_phone', 1: 'bang_phone' }); }
  else { const l = m[who].back; yield* say(s, l.slice(0, 2)); yield* hand(); yield* say(s, l.slice(2)); }
  yield* leave(s, []);
}

// ---------------------------------------------------------------- 월요일 아침 (정유나의 눈)

const MONDAY_CUTS = {
  A: { 0: 'mon_watch', 1: 'mon_form', 2: 'mon_phone', 3: 'mon_phone', 4: 'mon_back', 5: 'mon_back' },
  B1: { 0: 'mon_keys', 1: 'mon_mannequins' },
  B2: { 0: 'mon_keys', 1: 'mon_keys', 2: 'mon_keys', 3: 'mon_mannequins' },
  C: { 0: 'mon_receipt', 1: 'mon_receipt', 2: 'mon_locked', 3: 'mon_locked' },
} as const satisfies Record<Ending, Cues>;

/** 검은 화면에 자막이 뜨고, 정유나가 보는 것만 컷씬 창으로 지나간다 */
function* monday(s: State): Flow {
  const m = STORY.monday;
  s.ending = endingOf(s);
  s.stage = 'monday';
  s.clock = '08:50';
  yield { type: 'stage' };
  yield* ask({ id: 'mon.start', kind: 'caption', text: m.caption });
  yield* say(s, m.hall, { 0: 'mon_corridor', 1: 'mon_corridor' });
  yield* say(s, m.list, { 0: 'mon_terminal' });
  yield* say(s, released(s, 'nametag') ? m.done : m.still, { 0: 'mon_terminal' });
  yield* say(s, m.submit, { 0: 'mon_terminal' });
  const free = released(s, 'charger');
  const room = free ? 'mon_flower' : 'mon_photo';
  yield* say(s, m.room, { 0: room, 1: room });
  yield* say(s, free ? m.flower : m.bare, { 0: room });
  yield* say(s, m.coat, { 0: 'mon_coat' });
  const end = m[s.ending];
  yield* say(s, end.lines, MONDAY_CUTS[s.ending]);
  yield* ask({ id: 'mon.last', kind: 'caption', text: end.caption });
  yield* say(s, end.last, { 0: 'mon_night' });
  yield* ask({ id: 'coda', kind: 'coda' });
}
/** 낮손님에게서 오는 결과 문자와 사진. 방미경은 돌려받으면 문자 대신 직접 온다 */
function* result(s: State, who: 'song' | 'yoon' | 'jamie' | 'park' | 'ma' | 'yeom' | 'bang' | 'noh', item: KeptId, c: 'tell' | 'back'): Flow {
  const t = STORY.morning[who][c];
  if (Array.isArray(t)) return;
  yield* message(s, { with: who, dir: 'in', text: t.text, photo: RESULT_PHOTO[item]?.[c] ?? `${item}_${c}`, alt: t.photo });
  yield* photo(`${s.day === 2 ? '' : `d${s.day}.`}photo.${item}`);
}
/** 6일차에만 저녁 문자가 있다. 다른 날에는 같은 문자가 아침에 온다. 제이미는 탑승하러 가는 길에, 마은재는 예식이 끝난 뒤에 보낸다 */
const late = (s: State, item: KeptId, c: string): boolean => s.day === 6 && (item === 'suitcase' || (item === 'key' && c === 'back'));
function* evening(s: State): Flow {
  const due = s.deals.filter((d) => d.day === s.day - 1 && late(s, d.item, d.kind) && (d.kind === 'tell' || d.kind === 'back'));
  if (due.length > 0) yield* clock(s, '20:00');
  for (const d of due) yield* result(s, d.item === 'key' ? 'ma' : 'jamie', d.item, d.kind as 'tell' | 'back');
}
const photo = (id: string): Flow<string> => choose(id, 'photo', opts('close'));

/** 반품 영수증 비고: 접수 카드에 적힌 만큼 */
export function remark(s: State, item: KeptId): string {
  const r = (STORY.morning.receipt as Partial<Record<KeptId, { name: string; whom: string; why: string }>>)[item] ?? { name: keptDef(item).name, whom: '', why: '' };
  const c = s.cards.find((x) => x.item === item);
  return [r.name, c?.whom && r.whom, c?.why && r.why].filter(Boolean).join(' / ');
}
