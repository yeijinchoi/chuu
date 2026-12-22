import { DAY_PEOPLE, FIRST_CONTACTS, NIGHT_PEOPLE, STORY, keptDef, nightDef } from './data';
import { coming, dayVisit, handedOver, revisit, textable, texting } from './afternoon';
import { at0444, closing, emptyNight, guests, nightAgain, nightVisit } from './dawn';
import { ask, choose, clock, enter, guide, leave, message, opts, say } from './parts';
import { reportOf } from './results';
import { NIGHT_TIMES, SCORE, TARGET } from './rules';
import type { CutId, DayPerson, Flow, KeptId, State } from './types';

export function newState(name: string, seed: number): State {
  return {
    name, seed, day: 1, clock: '12:30', shift: 'afternoon', target: TARGET[1], calm: 100, visitor: null,
    sales: [], deals: [], returned: [], textsLeft: SCORE.texts, sent: {}, liking: {}, asked: {},
    cards: [], drawer: [], outcomes: {}, ledger: [], mannerSlips: [], violations: [], vips: [], regulars: [], contacts: [...FIRST_CONTACTS],
    giftBox: null, dawnRules: 0, handover: false, bookOpen: false, messages: [], tips: [], slip: null, cut: null, mark: null, breath: false, lastLine: null,
  };
}

/**
 * 이야기 전체. 물음 id는 저장 기록의 열쇠라서 한 번 낸 뒤에는 바꾸지 않는다.
 * 새 날에 같은 물음이 또 나오면 앞에 날(d2. d3.)을 붙인다.
 */
export function* story(s: State): Flow {
  yield* day1(s);
  yield* morning(s, TARGET[2]);
  yield* day2(s);
  yield* morning(s, 0);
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
  yield* say(s, STORY.night);
}

function* day2(s: State): Flow {
  // 다시 부를 VIP가 없으면 문자 영업은 건너뛴다
  if (textable(s).length > 0) yield* texting(s, 'd2.texting', 'recall');
  yield* open(s);
  const again = coming(s);
  const last = DAY_PEOPLE[2].at(-1) as DayPerson;
  for (const id of DAY_PEOPLE[2]) if (id !== last) yield* dayVisit(s, id);
  for (const id of again) yield* revisit(s, id);
  yield* s.handover ? handedOver(s, last) : dayVisit(s, last);
  yield* closing(s, [], 'd2.note.dawn', 'dawn2');
  const list = guests(s);
  for (const [i, g] of list.entries()) yield* (g.again ? nightAgain : nightVisit)(s, g.who, NIGHT_TIMES[i] as string);
  if (list.length === 0) yield* emptyNight(s);
  yield* at0444(s, 'd2.reply0444', STORY.at0444.message2);
  yield* settle(s, 'd2.report');
}

function* open(s: State): Flow {
  yield* clock(s, '13:00');
  yield { type: 'sfx', id: 'sign_flip' };
  yield* guide(s, 'goal');
}
function* settle(s: State, id: string): Flow {
  yield* clock(s, '05:00');
  yield* guide(s, 'report');
  yield* ask({ id, kind: 'report' });
  if (s.day === 1 || s.deals.some((d) => d.day === s.day && (d.kind === 'tell' || d.kind === 'hide'))) yield* say(s, STORY.ledger);
}

// ---------------------------------------------------------------- 다음 날 아침

const BOX_CUTS: Partial<Record<KeptId, CutId>> = { gloves: 'box_gloves', necklace: 'box_necklace', tie: 'box_tie' };
const boxCut = (item?: KeptId): Record<number, CutId> => { const c = item && BOX_CUTS[item]; return c ? { 0: c } : {}; };

/** 어젯밤에 고른 것이 돌아온다: 반품 상자 → 인계 안내 → 문자 → 장면 하나 (docs/SCRIPT_V2_REVISIT.md §4) */
function* morning(s: State, target: number): Flow {
  const handover = reportOf(s).handover;
  const night = s.deals.filter((d) => d.day === s.day);
  const closed = (item: KeptId): string | undefined => night.find((d) => d.item === item)?.kind;
  Object.assign(s, {
    day: s.day + 1, shift: 'afternoon', clock: '12:30', breath: false, bookOpen: false, handover, target, calm: 100, textsLeft: SCORE.texts, liking: {},
    // 미룬 물건과 넘어간 손님의 물건만 서랍에 남는다. 나머지는 주인이 찾아갔다
    drawer: s.drawer.filter((x) => s.outcomes[x] === 'hold' || s.cards.find((c) => c.item === x)?.byStaff),
  });
  // VIP가 된 손님은 다음 날 아침 연락처에 오른다
  s.contacts.push(...s.vips.filter((v) => !s.contacts.includes(v)));
  yield { type: 'day' };
  const m = STORY.morning;
  const p = s.day === 2 ? '' : `d${s.day}.`;
  const back = night.filter((d) => d.kind === 'hide');
  if (back.length > 0) {
    // 둘 다 돌아왔으면 상자가 하나씩 열린다
    yield* say(s, m.box, boxCut(back[0]?.item));
    if (s.returned.length === 0) yield* say(s, m.boxThought, boxCut(back[1]?.item));
    for (const { item, amount } of back) {
      yield* ask({ id: `${p}returned.${item}`, kind: 'returned', item, amount, remark: remark(s, item), first: s.returned.length === 0 });
      s.returned.push({ day: s.day, item, amount });
      const card = s.cards.find((c) => c.item === item);
      if (card) card.stamp = 'returned';
      yield { type: 'clock' };
    }
  }
  if (handover) yield* say(s, [`> ${m.handover}`]);

  const h = closed('gloves');
  if (h === 'tell' || h === 'back') {
    const t = m.hanyeoreum[h];
    yield* message(s, { with: 'hanyeoreum', dir: 'in', text: t.text, photo: h === 'back' ? 'glove_hand' : `gift_${s.giftBox ?? 'red'}`, alt: t.photo });
    yield* photo(p ? `${p}photo.gloves` : 'photo');
  }
  const k = closed('tie');
  if (k === 'tell' || k === 'back') {
    const t = m.kang[k];
    if (k === 'tell') yield* say(s, m.kang.tell.counter, { 0: 'tie_new' });
    yield* message(s, { with: 'kang', dir: 'in', text: t.text, photo: k === 'back' ? 'frame_tie' : 'frame_bare', alt: t.photo });
    yield* photo(`${p}photo.tie`);
  }
  const j = closed('necklace');
  if (j === 'tell' || j === 'hide' || j === 'back') {
    yield* enter(s, 'jin', j === 'back' ? 'jin_bare' : 'jin_black', { passing: true });
    yield* say(s, m.jin[j], j === 'back' ? { 0: 'jin_pearl', 1: 'jin_wrap' } : {});
    yield* leave(s, []);
  }
}
const photo = (id: string): Flow<string> => choose(id, 'photo', opts('close'));

/** 반품 영수증 비고: 접수 카드에 적힌 만큼 */
export function remark(s: State, item: KeptId): string {
  const r = (STORY.morning.receipt as Partial<Record<KeptId, { name: string; whom: string; why: string }>>)[item] ?? { name: keptDef(item).name, whom: '', why: '' };
  const c = s.cards.find((x) => x.item === item);
  return [r.name, c?.whom && r.whom, c?.why && r.why].filter(Boolean).join(' / ');
}
