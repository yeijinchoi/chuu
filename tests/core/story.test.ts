import { describe, expect, it } from 'vitest';
import { reportOf, total } from '../../src/core/results';
import { coming, textable } from '../../src/core/afternoon';
import { guests } from '../../src/core/dawn';
import { remark } from '../../src/core/story';
import { Session, readSave, valid, writeSave } from '../../src/core/session';
import { DUSK, EMPTY_THING, STORY, dayDef, nightDef } from '../../src/core/data';
import type { GameEvent, State } from '../../src/core/types';
import { NEXT, OLD, answers, play } from './helpers';

// 글은 편집기에서 바뀔 수 있으니 문장을 직접 적어 비교하지 않는다
const k = dayDef('hanyeoreum').keep!.card;
/** 1일차 정산서를 받아 든 순간 */
const day1 = (pick: Record<string, string | string[]>) => play(pick, 'report').g.state;
const rules = (s: State): number[] => s.violations.map((v) => v.rule);
const rude = (s: State): string[] => s.mannerSlips.map((v) => v.who);

describe('금액', () => {
  it('기본 판매 1,330만이면 목표 1,060만을 채운다', () => {
    expect(reportOf(day1({ 'baek.deal': 'tell', 'marsh.deal': 'back' }))).toMatchObject({ daySum: 13_300_000, sum: 13_300_000, target: 10_600_000, missed: false });
  });
  it('천 세트를 얹으면 1,342만, 보관 상자를 얹으면 1,360만', () => {
    expect(reportOf(day1({ 'jin.addon': 'cloth' }))).toMatchObject({ daySum: 13_420_000 });
    expect(reportOf(day1({ 'jin.addon': 'case' }))).toMatchObject({ daySum: 13_600_000 });
  });
  it('숨겨 팔면 그날 실적에 들어가고 다음 날 반품으로 빠진다', () => {
    expect(reportOf(day1({ 'baek.deal': 'hide' }))).toMatchObject({ sum: 13_580_000 });
    expect(reportOf(day1({ 'baek.deal': 'tell', 'marsh.deal': 'hide' }))).toMatchObject({ sum: 17_800_000 });
    // 반품은 판 날이 아니라 돌아온 날의 실적에서 빠진다
    const { g } = play({ 'baek.deal': 'tell', 'marsh.deal': 'hide' });
    expect(g.state.returned).toEqual([{ day: 2, item: 'necklace', amount: 4_500_000 }]);
    expect(total(g.state, 1)).toBe(17_800_000);
    expect(total(g.state)).toBe(-4_500_000);
  });
  it('사연을 말하고 팔면 실적은 0이고 보상가만 적힌다', () => {
    const r = reportOf(day1({ 'baek.deal': 'tell', 'marsh.deal': 'tell' }));
    expect(r.night.map((x) => [x.amount, x.comp])).toEqual([[0, 120_000], [0, 1_800_000]]);
  });
});

describe('낮', () => {
  it('강도윤은 인사와 상품을 맞히면 VIP가 되고, 인사를 틀리면 되지 않는다', () => {
    expect(play({}).g.state.vips).toEqual(['kang']);
    expect(play({ 'kang.greet': 'bright' }).g.state.vips).toEqual([]);
  });
  it('명함은 호감이 충분한 손님에게만 드릴 수 있고, 드리지 않으면 VIP가 되지 않는다', () => {
    const asked = (pick: Record<string, string>): boolean => play(pick).g.log.some(([id]) => id === 'kang.card');
    expect([asked({}), asked({ 'kang.greet': 'bright' })]).toEqual([true, false]);
    const no = play({ 'kang.card': 'no' }).g.state;
    expect([no.vips, no.contacts.includes('kang')]).toEqual([[], false]);
  });
  it('명함 물음이 없던 저장은 드린 것으로 잇고, 지금 그 물음 앞에 선 저장은 다시 묻는다', () => {
    const s = play({}).g.save();
    const old = Session.resume({ ...s, log: s.log.filter(([id]) => id !== 'kang.card') });
    expect([old.log, old.state.vips]).toEqual([s.log, ['kang']]);
    const here = Session.resume({ ...s, log: s.log.slice(0, s.log.findIndex(([id]) => id === 'kang.card')) });
    expect([here.ask?.id, here.state.vips]).toEqual(['kang.card', []]);
  });
  it('예산: 강도윤은 품목을 먼저 물으면 실수가 아니다. 한여름·진영숙은 늘 실수다', () => {
    expect(rude(play({ 'kang.probe1': 'item', 'kang.probe2': 'budget' }).g.state)).toEqual([]);
    expect(play({ 'kang.probe1': 'use', 'kang.probe2': 'budget' }).g.state).toMatchObject({ mannerSlips: [{ day: 1, who: 'kang' }], vips: [] });
    expect(rude(play({ 'hanyeoreum.probe1': 'item', 'hanyeoreum.probe2': 'budget', 'jin.probe1': 'budget' }).g.state)).toEqual(['hanyeoreum', 'jin']);
  });
  it('접수 카드는 물어본 만큼만 채워진다', () => {
    const none = play({ 'hanyeoreum.probe1': 'item', 'hanyeoreum.probe2': 'budget', 'hanyeoreum.keep': 'just' }).g.state.cards[0];
    expect(none).toMatchObject({ whom: null, why: null, clue: null });
    const all = play({ 'hanyeoreum.probe1': 'use', 'hanyeoreum.probe2': 'watch', 'hanyeoreum.keep': 'ask' }).g.state.cards[0];
    expect(all).toMatchObject({ whom: k.whom, why: k.why, clue: k.clue });
  });
  it('덧붙여 권하면 진영숙에게 사연을 물을 수 없다', () => {
    expect(() => play({ 'jin.addon': 'cloth', 'jin.keep': 'ask' })).toThrow();
    expect(play({ 'jin.addon': 'none', 'jin.keep': 'ask' }).g.state.cards[1]?.why).toBe(dayDef('jin').keep?.card.why);
  });
  it('호감이 낮으면 덧붙인 물건을 거절한다', () => {
    expect(reportOf(day1({ 'jin.greet': 'bright', 'jin.serve': 'none', 'jin.addon': 'case' })).daySum).toBe(13_300_000);
    // 거절당해도 권한 것은 권한 것이라 사연은 더 물을 수 없다
    expect(() => play({ 'jin.greet': 'bright', 'jin.serve': 'none', 'jin.addon': 'case', 'jin.keep': 'ask' })).toThrow();
  });
  it('틀린 상품은 카드에서 빠지고 다시 고른다', () => {
    const { g } = play({ 'kang.offer': ['suit_fog', 'chrono_onyx'] });
    expect(g.state.sales).toHaveLength(3);
    expect(g.log.filter(([id]) => id.startsWith('kang.offer'))).toHaveLength(3);
  });
});

describe('연락처', () => {
  const until = (id: string): Session => {
    const g = new Session('정연', 1);
    g.begin();
    for (const [x, a] of play({}).g.log) { if (x === id) break; g.answer(a); }
    return g;
  };
  it('한여름은 처음에 없고, 응대가 끝나면 반드시 오른다', () => {
    expect(until('texting').state.contacts).toEqual(['jin']);
    expect(until('hanyeoreum.keep').state.contacts).toEqual(['jin']);
    expect(until('kang.greet').state.contacts).toEqual(['jin', 'hanyeoreum']);
    // 응대를 망쳐도 오른다
    expect(play({ 'hanyeoreum.greet': 'direct', 'hanyeoreum.probe1': 'budget', 'kang.greet': 'bright' }).g.state.contacts).toEqual(['jin', 'hanyeoreum']);
  });
  it('첫날에는 진영숙에게만 문자를 보낼 수 있다', () => {
    const g = until('texting');
    expect(valid(g.state, g.ask!, 'hanyeoreum:arrival')).toBe(false);
    expect(valid(g.state, g.ask!, 'jin:arrival')).toBe(true);
  });
  it('VIP가 된 손님은 다음 날 아침에 오른다', () => {
    expect(until('report').state.contacts).not.toContain('kang');
    expect(play({}).g.state.contacts).toContain('kang');
  });
});

describe('새벽', () => {
  it('수칙 1·2·3·5를 어기면 평정심이 15씩 깎인다', () => {
    const bad = { 'baek.probe1': 'budget', 'baek.fit': 'offer', 'marsh.probe1': 'budget', 'marsh.probe2': 'watch', reply0444: 'send' };
    expect(rules(day1(bad))).toEqual([2, 1, 2, 5, 3]);
    expect(day1(bad).calm).toBe(25);
    expect(play(bad).g.state.calm).toBe(100); // 아침이면 다시 찬다
  });
  it('마시 씨에게 시착을 권하는 것과 백설을 살펴보는 것은 위반이 아니다', () => {
    expect(rules(play({ 'marsh.fit': 'offer', 'baek.probe1': 'watch' }).g.state)).toEqual([]);
  });
  it('태그를 떼다가 그만두면 다시 고를 수 있다', () => {
    const { g } = play({ 'baek.deal': ['hide', 'back'], 'baek.act': 'cancel' });
    expect(g.state.outcomes.gloves).toBe('back');
    expect(g.state.deals[0]).toMatchObject({ item: 'gloves', kind: 'back', amount: 0 });
  });
  it('장갑을 팔았으면 마시 씨 차례의 서랍에는 목걸이뿐이고, 돌려보냈으면 둘 다 있다', () => {
    const items = (deal: string): string[] => {
      const g = new Session('정연', 1);
      g.begin();
      const seq = play({ 'baek.deal': deal }).g.log;
      for (const [id, a] of seq) { if (id === 'marsh.drawer1') break; g.answer(a); }
      return g.ask?.kind === 'drawer' ? g.ask.items : [];
    };
    expect(items('tell')).toEqual(['necklace']);
    expect(items('back')).toEqual(['gloves', 'necklace']);
  });
  it('값을 받은 손님만 장부에 적힌다', () => {
    expect(play({ 'baek.deal': 'back', 'marsh.deal': 'hide' }).g.state.ledger).toMatchObject([{ who: 'marsh' }]);
  });
});

describe('다음 날 아침', () => {
  it('한여름의 사진은 고른 상자 색을 따른다', () => {
    const photo = (box: string): string | undefined => play({ 'hanyeoreum.close1': box, 'baek.deal': 'tell' }).g.state.messages.at(-1)?.photo;
    expect(photo('red')).toBe('gift_red');
    expect(photo('gold')).toBe('gift_gold');
    expect(play({ 'hanyeoreum.close1': 'pay', 'hanyeoreum.box': 'gold', 'baek.deal': 'tell' }).g.state.giftBox).toBe('gold');
    expect(play({ 'baek.deal': 'back' }).g.state.messages.at(-1)?.photo).toBe('glove_hand');
  });
  it('반품 영수증 비고는 물어본 만큼 찍힌다', () => {
    const r = STORY.morning.receipt.gloves;
    const remark = (pick: Record<string, string>): string => {
      const g = new Session('정연', 1);
      g.begin();
      for (const [, a] of play({ ...pick, 'baek.deal': 'hide' }).g.log) { if (g.ask?.kind === 'returned') break; g.answer(a); }
      return g.ask?.kind === 'returned' ? g.ask.remark : '';
    };
    expect(remark({ 'hanyeoreum.probe1': 'item', 'hanyeoreum.probe2': 'watch', 'hanyeoreum.keep': 'just' })).toBe(r.name);
    expect(remark({ 'hanyeoreum.probe1': 'use', 'hanyeoreum.keep': 'ask' })).toBe(`${r.name} / ${r.whom} / ${r.why}`);
  });
});

describe('2일차 낮', () => {
  const TIE = { 'd2.texting': ['kang:arrival', 'finish'] };
  const MET = { 'jin.addon': 'case' }; // 1일차 목표를 채운다
  const s2 = (pick: Record<string, string | string[]>, old = 0): State => play(pick, 'd2.report', old).g.state;
  const ids = (pick: Record<string, string | string[]>, old = 0): string[] => play(pick, 2, old).g.log.map(([id]) => id);
  it('다시 부를 수 있는 손님은 아직 맡긴 물건이 없는 VIP뿐이다', () => {
    const s = play({}, 'd2.texting').g.state;
    expect(s.contacts).toEqual(['jin', 'hanyeoreum', 'kang']);
    expect(textable(s)).toEqual(['kang']);
    expect(s.textsLeft).toBe(3);
  });
  it('VIP가 없으면 문자 영업을 건너뛴다', () => {
    expect(ids({ 'kang.greet': 'bright' })).not.toContain('d2.texting');
  });
  it('문자를 받으면 와서 소품을 사고 넥타이를 맡긴다. 싫어하는 문자를 받거나 부르지 않으면 오지 않는다', () => {
    expect(s2(TIE)).toMatchObject({ drawer: ['tie'] });
    expect(s2(TIE, OLD)).toMatchObject({ drawer: ['tie', 'watch'] });
    expect(s2({ 'd2.texting': ['kang:greeting', 'finish'] }).cards.map((c) => c.item)).not.toContain('tie');
    expect(s2({}).cards.map((c) => c.item)).not.toContain('tie');
    const g = play({ 'd2.texting': ['kang:greeting', 'finish'] }, 'oh.greet').g;
    expect(coming(g.state)).toEqual([]);
  });
  it('넥타이 카드의 이름은 접수 때 물어야 적힌다. 1일차에 자리를 물었어도 소용없다', () => {
    const card = (pick: Record<string, string>) => s2({ ...TIE, 'kang.probe1': 'use', ...pick }).cards.find((c) => c.item === 'tie');
    expect(card({ 'kang.keep': 'just' })).toMatchObject({ whom: null, why: null, clue: null });
    expect(card({ 'kang.keep': 'ask' })).toMatchObject({ whom: dayDef('kang').keep!.card.whom, why: null });
  });
  it('첫 방문 손님은 물건을 맡기지 않고, 호감이 높으면 VIP가 된다', () => {
    const s = s2(MET);
    expect(s.cards.map((c) => c.item)).toEqual(['gloves', 'necklace']);
    expect(s.vips).toEqual(['kang', 'oh', 'yoon', 'park']);
    expect(s2({ ...MET, 'park.greet': 'nod' }).vips).not.toContain('park');
  });
  it('오미란과 박정호는 예산을 먼저 말했고, 윤재희에게 예산을 물으면 실수다', () => {
    expect(rude(s2({ ...MET, 'oh.probe1': 'budget', 'park.probe1': 'budget' }))).toEqual([]);
    expect(rude(s2({ 'yoon.probe1': 'budget' }))).toEqual(['yoon']);
    expect(s2({ 'yoon.probe1': 'budget' }).vips).not.toContain('yoon');
  });
  it('윤재희는 금색 상자를 마다하고 다시 고르게 한다', () => {
    const { g } = play({ 'yoon.close': ['gold', 'red'] }, 'd2.report');
    expect(g.log.filter(([id]) => id.startsWith('yoon.close')).map(([, a]) => a)).toEqual(['gold', 'red']);
    expect(() => play({ 'yoon.close': ['gold', 'gold'] }, 'd2.report')).toThrow();
  });
  it('1일차 목표를 못 채우면 박정호가 다른 직원에게 가고 목표가 160만 내려간다', () => {
    const s = s2({}, OLD);
    expect(s.target).toBe(3_490_000);
    expect(s.cards.at(-1)).toMatchObject({ item: 'watch', who: 'park', byStaff: true, whom: null });
    expect(ids({}, OLD)).not.toContain('park.greet');
    expect(guests(s)).toEqual([]); // 시계를 찾아오는 이는 없다
    expect(s2({})).toMatchObject({ target: 3_800_000 });
    expect(ids({})).toContain('park.greet');
  });
  it('금액: 셋이 479만이면 목표 380만을 채운다. 어제 반품은 오늘에서 빠진다', () => {
    expect(reportOf(s2(MET))).toMatchObject({ daySum: 4_790_000, missed: false, handover: false });
    expect(reportOf(s2({ ...MET, ...TIE, 'kang.small': 'case' }))).toMatchObject({ daySum: 5_090_000 });
    expect(reportOf(s2({ ...TIE, 'kang.small': 'case' }, OLD))).toMatchObject({ daySum: 3_490_000, target: 3_490_000, missed: false });
    expect(reportOf(s2({ ...MET, 'baek.deal': 'hide' }))).toMatchObject({ sum: 4_510_000, returns: [{ amount: 280_000 }] });
  });
  it('첫 반품 때문에 모자란 날은 손님을 넘기지 않는다', () => {
    const r = reportOf(s2({ ...MET, ...TIE, 'kang.small': 'case', 'marsh.deal': 'hide' }));
    expect(r).toMatchObject({ sum: 590_000, missed: true, handover: false });
  });
});

describe('2일차 밤', () => {
  const TIE = { 'd2.texting': ['kang:arrival', 'finish'] };
  const HID = { 'baek.deal': 'hide', 'marsh.deal': 'hide' };
  const at = (pick: Record<string, string | string[]>, id: string): string => play(pick, id).g.state.clock;
  const end = (pick: Record<string, string | string[]>): State => play(pick, 2).g.state;
  it('숨겨 판 짝이 먼저, 새 손님이 그다음에 30분 간격으로 온다', () => {
    expect([at({ ...HID, ...TIE }, 'baek.again'), at({ ...HID, ...TIE }, 'marsh.again'), at({ ...HID, ...TIE }, 'heosu.greet')]).toEqual(['02:50', '03:20', '03:50']);
    expect(at(TIE, 'heosu.greet')).toBe('02:50');
  });
  it('올 손님이 없으면 빈 밤이 지나가고 문자는 온다', () => {
    const s = play({}, 'd2.report').g.state;
    expect(s.deals.filter((d) => d.day === 2)).toEqual([]);
    expect(s.messages.filter((m) => m.with === 'me').map((m) => m.day)).toEqual([1, 2]);
  });
  it('빈 밤에도 다른 직원이 받은 시계가 있으면 서랍이 비었다고 하지 않는다', () => {
    const lines = (pick: Record<string, string>, old = 0): string[] => play(pick, 2, old).events.flatMap((e) => (e.type === 'line' ? [e.line.text] : []));
    expect(lines({}, OLD)).not.toContain('서랍은 비어 있다.');
    expect(lines({}, OLD)).toContain('문 쪽에서 소리가 나지 않는다.');
    expect(lines({})).toContain('서랍은 비어 있다.');
  });
  it('다시 온 손님에게는 숨기고 팔 수 없다', () => {
    expect(() => end({ ...HID, 'baek.again': 'hide' })).toThrow();
    const s = end({ ...HID, 'baek.again': 'tell', 'marsh.again': 'hold' });
    expect(s.outcomes).toEqual({ gloves: 'tell', necklace: 'hold' });
    expect(s.cards.map((c) => c.stamp)).toEqual(expect.arrayContaining(['sold', 'kept']));
    expect(s.returned).toHaveLength(2);
  });
  it('첫날에는 미룰 수 없고, 2일차부터 상자 준비와 둔다가 열린다', () => {
    expect(() => play({ 'baek.deal': 'hold' })).toThrow();
    const { g } = play({ ...TIE, 'heosu.deal': 'hold' }, 2);
    expect(g.log.map(([id]) => id)).toContain('heosu.pack');
    expect(g.log.map(([id]) => id)).not.toContain('baek.pack');
    expect(g.state.drawer).toContain('tie');
  });
  it('넥타이: 매듭을 풀기 전에 한 번 묻고, 그만두면 다시 고른다', () => {
    const { g } = play({ ...TIE, 'heosu.deal': ['hide', 'hide', 'back'], 'heosu.sure': ['no', 'yes'], 'heosu.act': 'cancel' }, 2);
    expect(g.state.outcomes.tie).toBe('back');
    expect(g.log.filter(([id]) => id.startsWith('heosu.sure'))).toHaveLength(2);
  });
  it("오미란의 카드에는 사연을 물었을 때만 '둘째'가 적힌다", () => {
    const card = (keep: string) => play({ 'oh.probe1': 'use', 'd3.texting': ['oh:arrival', 'finish'], 'oh.small': 'case', 'oh.keep': keep }, 4).g.state.cards.find((c) => c.item === 'pajama');
    expect([card('just')?.whom, card('ask')?.whom]).toEqual([null, '둘째']);
  });
  it('맡긴 물건을 찾으러 온 손님은 영업을 시작한 뒤에 들어와 말을 하고, 물건은 내가 꺼내 드린다', () => {
    const { g, events } = play({ 'marsh.deal': 'back' }, 'jin.hand');
    const e = events.slice(events.map((x) => x.type).lastIndexOf('day'));
    expect(g.state).toMatchObject({ day: 2, clock: '13:00', cut: null });
    expect(e.flatMap((x) => (x.type === 'enter' ? [x.id] : x.type === 'cut' ? ['cut'] : []))).toEqual(['jin']);
    expect(g.ask).toMatchObject({ kind: 'choice', menu: 'hand', options: [{ id: 'jin' }] });
    // 이 물음이 생기기 전의 저장도 이어진다
    const { log, ...save } = play({ 'marsh.deal': 'back' }, 'd2.reply0444').g.save();
    const old = Session.resume({ ...save, log: log.filter(([id]) => id !== 'jin.hand') });
    expect(old.ask?.id).toBe('d2.reply0444');
  });
  it('하루의 끝은 04:44 → 셔터 → 장부 → 정산서 → 다음 날 차례이고, 그 사이에 다른 말이 없다', () => {
    const { events, g } = play({}, 'returned.gloves');
    const a = events.findIndex((e) => e.type === 'close');
    const b = events.findIndex((e) => e.type === 'day');
    expect(a).toBeGreaterThan(0);
    expect(events.slice(a, b + 1).filter((e) => e.type !== 'tip').map((e) => (e.type === 'line' ? e.line.text : e.type))).toEqual(['close', ...STORY.ledger.map((x) => x.replace(/^> /, '')), 'day']);
    const ids = g.log.map(([id]) => id);
    expect(ids.indexOf('report')).toBe(ids.indexOf('reply0444') + 1);
  });
  it('수칙 14: 허수에게 그대로 건네면 위반이다', () => {
    expect(rules(end({ ...TIE, 'heosu.fit': 'hand', 'heosu.probe1': 'budget', 'd2.reply0444': 'send' }))).toEqual([2, 14, 3]);
  });
  it('3일차 아침: 넥타이의 세 갈래와 미룬 날', () => {
    const last = (deal: string) => end({ ...TIE, 'heosu.deal': deal });
    expect(last('back').messages.at(-1)).toMatchObject({ with: 'kang', photo: 'frame_tie', day: 3 });
    expect(last('tell').messages.at(-1)).toMatchObject({ with: 'kang', photo: 'frame_bare' });
    expect(last('hide').returned).toEqual([{ day: 3, item: 'tie', amount: 240_000 }]);
    expect(last('hold').messages.at(-1)?.with).toBe('me');
  });
  it('다시 온 밤에 정리한 짝의 결과도 다음 날 아침에 온다', () => {
    const s = end({ ...HID, 'baek.again': 'back' });
    expect(s.messages.at(-1)).toMatchObject({ with: 'hanyeoreum', photo: 'glove_hand', day: 3 });
  });
});

describe('3일차', () => {
  const MET = { 'jin.addon': 'case' }; // 1일차 목표를 채운다
  const TIE2 = { 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case' }; // 2일차 목표까지 채운다
  const ALL3 = { ...MET, ...TIE2, 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'] };
  const s3 = (pick: Record<string, string | string[]>, old = 0): State => play(pick, 'd3.report', old).g.state;
  const ids = (pick: Record<string, string | string[]>, old = 0): string[] => play(pick, 3, old).g.log.map(([id]) => id);
  const clocks = (pick: Record<string, string | string[]>, until: string): string[] => {
    const { g } = play(pick, until);
    const r = new Session('정연', 1);
    const out: string[] = [];
    const see = (): void => { for (let e = r.next(); e; e = r.next()) if (e.type === 'clock' && r.state.day === 3) out.push(r.state.clock); };
    see();
    for (const [, a] of g.log) { r.feed(a); see(); }
    return out;
  };
  it('2일차에 VIP가 된 셋을 부를 수 있고, 낮은 시각 순서대로 흐른다', () => {
    expect(textable(play(ALL3, 'd3.texting').g.state)).toEqual(['oh', 'yoon', 'park']);
    const c = clocks(ALL3, 'd3.note.dawn');
    expect(c).toEqual([...c].sort());
    expect(s3(ALL3).cards.filter((x) => x.day === 3).map((x) => x.item)).toEqual(['pajama', 'coat', 'watch']);
  });
  it('낮에는 다시 온 손님이 처음 만난 차례대로 먼저, 새 손님이 그다음이고, 밤도 맡긴 차례를 따른다', () => {
    // 새 날이 시작된 뒤 들어온 손님. 아침에 잠깐 들르는 진영숙은 뺀다
    const order = (pick: Record<string, string | string[]>, until: string): string[] => {
      const { events } = play(pick, until);
      return events.slice(events.map((e) => e.type).lastIndexOf('day')).flatMap((e) => (e.type === 'enter' && e.id !== 'jin' ? [e.id] : []));
    };
    expect(order(ALL3, 'd2.note.dawn')).toEqual(['kang', 'oh', 'yoon', 'park']);
    expect(order(ALL3, 'd3.note.dawn')).toEqual(['oh', 'yoon', 'park', 'cha', 'song', 'do']);
    expect(s3(ALL3).deals.filter((d) => d.day === 3).map((d) => d.who)).toEqual(['sleeper', 'faceless', 'corner']);
  });
  it('손님이 오는 순서가 달랐던 옛 기록도 끝까지 이어진다', () => {
    const save = play(ALL3, 3).g.save();
    const at = (id: string): number => save.log.findIndex(([x]) => x === id);
    const visits = save.log.slice(at('oh.small'), at('d3.note.dawn'));
    const split = visits.findIndex(([x]) => x.startsWith('cha.'));
    const old = [...save.log.slice(0, at('oh.small')), ...visits.slice(split), ...visits.slice(0, split), ...save.log.slice(at('d3.note.dawn'))];
    expect(Session.resume({ ...save, log: old }).state.sales).toEqual(play(ALL3, 3).g.state.sales);
    expect(Session.resume({ ...save, log: old }).log.length).toBe(save.log.length);
  });
  it('싫어하는 문자를 받은 손님은 오지 않는다', () => {
    expect(s3({ ...ALL3, 'd3.texting': ['oh:private', 'yoon:greeting', 'park:arrival', 'finish'] }).cards.filter((x) => x.day === 3)).toEqual([]);
  });
  it('박정호: 반지를 찾으러 온 날 문자까지 받았으면 한 번만 온다', () => {
    const count = (pick: Record<string, string | string[]>): number => play(pick, 'd3.note.dawn').events.filter((e) => e.type === 'enter' && e.id === 'park').length;
    expect(count({ ...MET, ...TIE2 })).toBe(2); // 2일차 첫 방문, 3일차 수령
    expect(count(ALL3)).toBe(2);
    const lines = (pick: Record<string, string | string[]>, old = 0): string => play(pick, 'd3.note.dawn', old).events.flatMap((e) => (e.type === 'line' ? [e.line.text] : [])).join('\n');
    const p = dayDef('park').pickup!;
    expect(lines({}, OLD)).toContain(p.handed![0]!.slice(2)); // 2일차에 다른 직원이 응대했다
    expect(lines({}, OLD)).not.toContain(p.enter[2]!.slice(2));
    expect(lines(ALL3)).toContain(p.enter[2]!.slice(2));
    expect(lines(ALL3)).not.toContain(p.leave[0]!.slice(2));
  });
  it('금액: 셋이 802만, 목표는 640만. 소품은 그 위에 더해진다', () => {
    const base = { ...MET, ...TIE2 };
    expect(reportOf(s3(base))).toMatchObject({ daySum: 8_020_000, target: 6_400_000, missed: false, handover: false });
    expect(reportOf(s3({ ...base, 'd3.texting': ['oh:arrival', 'finish'], 'oh.small': 'case' }))).toMatchObject({ daySum: 8_320_000, missed: false });
  });
  it('2일차 목표를 못 채우면 도민혁이 넘어가고 목표가 42만 내려간다. 우산을 찾아오는 이는 없다', () => {
    const s = s3(MET, OLD);
    expect(s.target).toBe(7_900_000);
    expect(s.cards.at(-1)).toMatchObject({ item: 'umbrella', who: 'do', byStaff: true, stamp: 'kept' });
    expect(guests(s)).toEqual([]);
    expect(ids(MET, OLD)).not.toContain('do.greet');
    expect(ids(MET)).toContain('do.greet');
  });
  it('차은호와 도민혁은 예산을 먼저 말했고, 송하람에게 예산을 물으면 실수다', () => {
    expect(rude(s3({ ...ALL3, 'cha.probe1': 'budget', 'do.probe1': 'budget', 'song.probe1': 'budget' }))).toEqual(['song']);
  });
  it('수칙 13·4·11: 재촉하거나 상자를 잘못 꺼내면 위반이다', () => {
    expect(rules(s3({ ...ALL3, 'sleeper.greet': 'direct', 'faceless.pack': 'gold', 'corner.pack': 'red', 'd3.reply0444': 'send' }))).toEqual([13, 4, 11, 3]);
    expect(rules(s3({ ...ALL3, 'faceless.pack': 'none', 'corner.pack': 'gold' }))).toEqual([4, 11]);
    expect(rules(s3({ ...ALL3, 'faceless.pack': 'red', 'corner.pack': 'none' }))).toEqual([]);
  });
  it('사연을 들었을 때만 아이에게 카드를 읽어 줄 수 있고 결과는 같다', () => {
    expect(ids({ ...ALL3, 'oh.keep': 'just' })).not.toContain('sleeper.talk');
    expect(ids({ ...ALL3, 'oh.keep': 'ask' })).toContain('sleeper.talk');
    const end = (talk: string): State['outcomes'] => play({ ...ALL3, 'oh.keep': 'ask', 'sleeper.talk': talk }, 3).g.state.outcomes;
    expect(end('read')).toEqual(end('none'));
  });
  it('미룬 짝은 다음 밤에 먼저 오고, 두 번째 둔다가 마지막이다', () => {
    const held = { ...ALL3, 'heosu.deal': 'hold', 'd3.heosu.deal': 'hold' };
    const { g } = play(held, 3);
    expect(play(held, 'd3.heosu.greet').g.state.clock).toBe('02:50');
    expect(g.state.tips.map((x) => x.id)).toContain('lastHold');
    expect(g.state.deals.filter((d) => d.item === 'tie').map((d) => d.kind)).toEqual(['hold', 'hold']);
    expect(g.log.map(([id]) => id).filter((id) => id.startsWith('d3.heosu'))).toContain('d3.heosu.deal1');
  });
  it('숨겨 팔았던 짝은 미룬 밤에도 걸치고 온 모습이고, 또 숨길 수 없다', () => {
    const pick = { 'baek.deal': 'hide', 'baek.again': 'hold' };
    expect(ids(pick)).toContain('d3.baek.again');
    expect(() => play({ ...pick, 'd3.baek.again': 'hide' }, 3)).toThrow();
    expect(play(pick, 'd3.baek.again').g.state.visitor?.look).toBe('baek_gloves');
  });
  it('다섯 번째부터는 문밖에서 만나고, 말하고 팔거나 돌려보내는 것만 된다', () => {
    const FULL = { ...ALL3, 'baek.deal': 'hide', 'marsh.deal': 'hide', 'baek.again': 'hold', 'marsh.again': 'hold', 'heosu.deal': 'hide' };
    const log = ids(FULL);
    expect(log.filter((id) => id.endsWith('.door'))).toEqual(['faceless.door', 'corner.door']);
    expect(play(FULL, 'corner.door').g.state).toMatchObject({ clock: '04:38', visitor: { outside: true } });
    expect(() => play({ ...FULL, 'corner.door': 'hold' }, 3)).toThrow();
    expect(() => play({ ...FULL, 'corner.door': 'hide' }, 3)).toThrow();
  });
  it('반품 때문에 이틀 이어 못 채우면 새벽 근무에서 빠지고, 다음 날 아침에 문자가 오지 않는다', () => {
    const pick = { ...MET, ...TIE2, 'marsh.deal': 'hide', 'heosu.deal': 'hide', 'd3.texting': ['oh:arrival', 'yoon:private', 'finish'], 'oh.small': 'case', 'yoon.small': 'cloth' };
    const s = s3(pick, OLD);
    expect(s.blamed).toEqual([2, 3]);
    expect(s.excluded).toBe(true);
    expect(play(pick, 3, OLD).g.state.messages.filter((m) => m.day === 4)).toEqual([]);
    expect(s3({ ...pick, 'marsh.deal': 'back' }, OLD).excluded).toBe(false);
    expect(s3(pick)).toMatchObject({ blamed: [2], excluded: false }); // 낮춘 목표에서는 넥타이 값이 빠져도 3일차를 채운다
  });
  it('넘어간 손님의 시계는 하루가 지나면 미수령이 된다', () => {
    expect(play({}, 'd2.report', OLD).g.state.cards.find((c) => c.item === 'watch')?.stamp).toBe('kept');
    expect(s3({}, OLD).cards.find((c) => c.item === 'watch')?.stamp).toBe('unclaimed');
  });
  it('4일차 아침: 문자는 저마다 오고, 직접 오는 손님은 한 분이다', () => {
    const { g, events } = play(ALL3, NEXT[3]);
    expect(g.state.messages.filter((m) => m.day === 4).map((m) => m.photo)).toEqual(['coat_back', 'watch_back']);
    const came = (e: typeof events): string[] => e.slice(e.findIndex((x) => x.type === 'day' && e.filter((y) => y.type === 'day').indexOf(x) === 2)).flatMap((x) => (x.type === 'enter' ? [x.id] : []));
    expect(came(events)).toEqual(['oh', 'do', 'lee']); // 잠옷을 찾으러 온 오미란 → 산 지갑을 찾으러 온 도민혁 → 새 손님
    const both = play({ ...ALL3, 'marsh.deal': 'hide', 'marsh.again': 'hold', 'd3.marsh.again': 'tell' }, NEXT[3]);
    expect(came(both.events)).toEqual(['jin', 'do', 'lee']);
  });
  it('매듭을 푼 채 돌아온 넥타이는 돌려보내도 문자가 없다', () => {
    const s = play({ ...MET, ...TIE2, 'heosu.deal': 'hide', 'heosu.again': 'back' }, 3).g.state;
    expect(s.messages.filter((m) => m.day === 4)).toEqual([]);
  });
});

describe('4일차', () => {
  const TO3 = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'] }; // 3일차까지 목표를 채운다
  const ALL4 = { ...TO3, 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'] };
  const s4 = (pick: Record<string, string | string[]>, old = 0): State => play(pick, 'd4.report', old).g.state;
  const ids = (pick: Record<string, string | string[]>): string[] => play(pick, 4).g.log.map(([id]) => id);
  const today = (pick: Record<string, string | string[]>, until: string, old = 0): GameEvent[] => { const { events } = play(pick, until, old); return events.slice(events.map((e) => e.type).lastIndexOf('day')); };
  const text = (e: GameEvent[]): string => e.flatMap((x) => (x.type === 'line' ? [x.line.text] : [])).join('\n');
  const came = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'enter' ? [x.id] : []));
  it('3일차에 VIP가 된 셋을 부르면 처음 만난 차례대로 오고, 새 손님 셋이 그다음이다', () => {
    expect(textable(play(ALL4, 'd4.texting').g.state).slice(-3)).toEqual(['cha', 'song', 'do']);
    expect(came(today(ALL4, 'd4.note.dawn')).filter((id) => !['jin', 'oh'].includes(id))).toEqual(['cha', 'song', 'do', 'lee', 'jamie', 'ma']);
    expect(s4(ALL4).cards.filter((c) => c.day === 4).map((c) => c.item)).toEqual(['box', 'cape', 'umbrella']);
    expect(s4(ALL4).deals.filter((d) => d.day === 4).map((d) => d.who)).toEqual(['colour', 'actor', 'rain']);
  });
  it('금액: 셋이 1,348만, 목표는 1,070만. 3일차를 못 채우면 마은재가 넘어가고 목표가 110만 내려간다', () => {
    expect(reportOf(s4({ ...TO3, 'd3.texting': ['oh:arrival', 'finish'], 'oh.small': 'case' }))).toMatchObject({ daySum: 13_480_000, target: 10_700_000, missed: false });
    const miss = s4({ ...TO3, 'd3.texting': 'finish' }, OLD);
    expect(miss.target).toBe(12_680_000);
    expect(miss.cards.at(-1)).toMatchObject({ item: 'key', who: 'ma', byStaff: true });
    expect(guests(miss)).toEqual([]);
  });
  it('이복순에게 예산을 먼저 물으면 실수고, 제이미와 마은재에게는 아니다', () => {
    expect(rude(s4({ ...ALL4, 'lee.probe1': 'budget', 'jamie.probe1': 'budget', 'ma.probe1': 'budget' }))).toEqual(['lee']);
  });
  it('도민혁은 3일차에 지갑을 산 다음 날에만 찾으러 온다', () => {
    const bag = dayDef('do').pickup!.enter[1]!.replace('도민혁: ', '');
    expect(text(today(TO3, 'd4.note.dawn'))).toContain(bag);
    expect(text(today({ ...TO3, 'd2.texting': 'finish' }, 'd4.note.dawn', OLD))).not.toContain(bag); // 3일차에 다른 직원이 응대했다
  });
  it('싫어하는 문자를 받은 차은호는 읽기만 하고 답하지 않는다', () => {
    const m = play({ ...ALL4, 'd4.texting': ['cha:greeting', 'finish'] }, 'd4.note.dawn').g.state.messages.filter((x) => x.day === 4 && x.with === 'cha');
    expect(m.map((x) => [x.dir, x.read ?? false])).toEqual([['out', true]]);
  });
  it('바깥에서 온 색: 상자가 아닌 물건을 꺼내면 위반이고, 숨길 수도 값을 받을 수도 없다', () => {
    const wrong = { ...ALL4, 'colour.drawer': ['cape', 'box'] };
    expect(rules(s4(wrong))).toEqual([10]);
    expect(() => play({ ...ALL4, 'colour.deal': 'hide' }, 4)).toThrow();
    const log = ids({ ...ALL4, 'colour.deal': 'tell' });
    expect(log.filter((id) => /^colour\.(fit|pack)/.test(id))).toEqual([]);
    expect(s4({ ...ALL4, 'colour.deal': 'tell' }).ledger.map((x) => x.who)).not.toContain('colour');
  });
  it('색이 가져간 회색: 머무는 동안 리본, 다음 손님까지 조명, 명찰은 계속', () => {
    const g = (until: string): State['gray'] => ({ ...play(ALL4, until).g.state.gray });
    expect(g('colour.greet')).toEqual({ ribbon: true, tag: true, light: false });
    expect(g('actor.greet')).toEqual({ ribbon: false, tag: true, light: true });
    expect(g('rain.greet')).toEqual({ ribbon: false, tag: true, light: false });
    expect(g('d4.report')).toEqual({ ribbon: false, tag: true, light: false });
  });
  it('배우에게 밝게 인사하면 위반이고 그 밤은 거기서 끝난다. 망토는 서랍에 남는다', () => {
    const pick = { ...ALL4, 'actor.greet': 'bright' };
    const s = s4(pick);
    expect(rules(s)).toEqual([7]);
    expect(play(pick, 4).g.state.drawer).toEqual(['cape']);
    expect(s.outcomes.cape).toBe('hold');
    expect(ids(pick)).not.toContain('actor.drawer');
  });
  it('비를 데려오는 손님에게 차를 내밀거나 이야기를 길게 하면 위반이다', () => {
    expect(rules(s4({ ...ALL4, 'do.keep': 'ask', 'rain.tea': 'tea', 'rain.talk': 'read' }))).toEqual([15, 15]);
    expect(rules(s4({ ...ALL4, 'do.keep': 'ask' }))).toEqual([]);
  });
  it('두 번 미룬 물건은 그다음 밤 정산에서 미수령이 되고, 어제 숨겨 판 셋은 걸치고 다시 온다', () => {
    const twice = { ...ALL4, 'heosu.deal': 'hold', 'd3.heosu.deal': 'hold' };
    expect(play(twice, 'd3.report').g.state.cards.find((c) => c.item === 'tie')?.stamp).toBe('kept');
    expect(s4(twice).cards.find((c) => c.item === 'tie')?.stamp).toBe('unclaimed');
    const hid = { ...ALL4, 'sleeper.deal': 'hide', 'faceless.deal': 'hide', 'corner.deal': 'hide' };
    expect(play(hid, 'sleeper.again').g.state.visitor?.look).toBe('sleeper_pajama');
    expect(play(hid, 'corner.again').g.state.visitor?.look).toBe('corner_watch');
  });
  it('일곱 손님이 오는 밤에도 04:44 전에 끝난다', () => {
    const FULL = { ...ALL4, 'heosu.deal': 'hold', 'd3.heosu.deal': 'hide', 'sleeper.deal': 'hide', 'faceless.deal': 'hide', 'corner.deal': 'hide' };
    const s = s4(FULL);
    expect(s.deals.filter((d) => d.day === 4).map((d) => d.who)).toEqual(['heosu', 'sleeper', 'faceless', 'corner', 'colour', 'actor', 'rain']);
    expect(play(FULL, 'rain.door').g.state.clock).toBe('04:42');
    expect(ids(FULL).filter((id) => id.endsWith('.door'))).toEqual(['colour.door', 'actor.door', 'rain.door']);
  });
  it('5일차 아침: 문자와 사진, 우산을 찾으러 온 도민혁', () => {
    const end = (pick: Record<string, string>): { photos: (string | undefined)[]; visit: string[]; lines: string } => {
      const { g, events } = play({ ...ALL4, ...pick }, NEXT[4]);
      const e = events.slice(events.map((x) => x.type).lastIndexOf('day'));
      return { photos: g.state.messages.filter((m) => m.day === 5).map((m) => m.photo), visit: came(e).slice(0, -1), lines: text(e) };
    };
    expect(end({})).toMatchObject({ photos: ['cape_back', 'box_empty'], visit: ['do'] });
    const told = end({ 'colour.deal': 'tell', 'actor.deal': 'tell', 'rain.deal': 'tell' });
    expect(told).toMatchObject({ photos: ['cape_tell', 'box_empty'], visit: [] });
    const forget = STORY.morning.do.forget[0]!.slice(2);
    expect(told.lines).toContain(STORY.morning.do.tell[0]!.slice(2));
    expect(told.lines).toContain(forget);
    const hid = end({ 'colour.deal': 'hold', 'actor.deal': 'hide', 'rain.deal': 'hide' });
    expect(hid).toMatchObject({ photos: [], visit: [] });
    expect(hid.lines).toContain(forget); // 숨겨 팔아도 도민혁은 우산을 잊는다
    expect(end({}).lines).not.toContain(forget);
  });
  it('4일차에 새벽 근무에서 빠지면 문자 네 줄이 남아 있고, 남은 날은 낮만 지나간다', () => {
    const pick = { ...TO3, 'heosu.deal': 'hide', 'd3.texting': ['oh:arrival', 'yoon:private', 'finish'], 'oh.small': 'case', 'sleeper.deal': 'hide', 'd4.texting': ['cha:arrival', 'finish'], 'cha.small': 'case' };
    const s = s4(pick, OLD);
    expect([s.blamed, s.excluded]).toEqual([[3, 4], true]);
    const { g, events } = play(pick, 'end', OLD);
    expect([g.state.day, g.state.ending]).toEqual([7, 'C']);
    expect(g.state.deals.filter((d) => d.day > 4)).toEqual([]);
    expect(text(events)).toContain('04:44 문자 네 줄');
  });
});

describe('5일차', () => {
  const TO4 = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case' }; // 4일차까지 목표를 채운다
  const ALL5 = { ...TO4, 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'] };
  type P = Record<string, string | string[]>;
  const s5 = (pick: P, old = 0): State => play(pick, 'd5.report', old).g.state;
  const ids = (pick: P): string[] => play(pick, 5).g.log.map(([id]) => id);
  /** 그날에 일어난 일만 */
  const today = (pick: P, until: string | 5): GameEvent[] => { const { events } = play(pick, until); return events.slice(events.map((e) => e.type).lastIndexOf('day')); };
  const text = (e: GameEvent[]): string => e.flatMap((x) => (x.type === 'line' ? [x.line.text] : [])).join('\n');
  const came = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'enter' ? [x.id] : []));
  const has = (e: GameEvent[], lines: readonly string[]): boolean => lines.every((l) => text(e).replace(/\n/g, ' ').includes(l.replace(/^(> |[^:]{1,8}: )/, '')));
  const N = { beyond: nightDef('beyond'), cylinder: nightDef('cylinder'), cats: nightDef('cats') };

  it('4일차에 VIP가 된 셋을 부르면 처음 만난 차례대로 오고, 새 손님 셋이 그다음이다. 시각은 거꾸로 가지 않는다', () => {
    expect(textable(play(ALL5, 'd5.texting').g.state).slice(-3)).toEqual(['lee', 'jamie', 'ma']);
    expect(came(today(ALL5, 'd5.note.dawn')).filter((id) => id !== 'do')).toEqual(['lee', 'jamie', 'ma', 'yeom', 'bang', 'noh']);
    const s = s5(ALL5);
    expect(s.cards.filter((c) => c.day === 5).map((c) => c.item)).toEqual(['shoes', 'suitcase', 'key']);
    expect(s.deals.filter((d) => d.day === 5).map((d) => d.who)).toEqual(['beyond', 'cylinder', 'cats']);
    expect(s.vips.slice(-3)).toEqual(['yeom', 'bang', 'noh']);
    for (const late of [ALL5, { ...ALL5, 'd2.texting': 'finish', 'd5.texting': ['kang:arrival', 'cha:arrival', 'lee:greeting', 'finish'], 'd4.texting': 'finish' }]) {
      const g = new Session('정연', 1);
      const at: string[] = [];
      const see = (): void => { for (let e = g.next(); e; e = g.next()) if (e.type === 'clock' && g.state.day === 5 && g.state.shift === 'afternoon') at.push(g.state.clock); };
      see();
      for (const [, a] of play(late, 'd5.note.dawn').g.log) { g.feed(a); see(); }
      expect(at).toEqual([...at].sort());
      expect(at.length).toBeGreaterThan(7);
    }
  });
  it('금액: 셋이 770만, 목표는 610만. 4일차를 못 채우면 노가영이 넘어가고 목표가 320만 내려간다', () => {
    expect(reportOf(s5({ ...TO4, 'd5.texting': ['lee:greeting', 'finish'], 'lee.small': 'case' }))).toMatchObject({ daySum: 8_000_000, target: 6_100_000, missed: false });
    expect(reportOf(s5({ ...TO4, 'd5.texting': 'finish' }))).toMatchObject({ daySum: 7_700_000, missed: false });
    const miss = s5({ ...TO4, 'd4.texting': 'finish' }, OLD);
    expect(miss.target).toBe(4_800_000);
    expect(miss.cards.at(-1)).toMatchObject({ item: 'earphone', who: 'noh', byStaff: true, stamp: 'kept' });
    expect(guests(miss)).toEqual([]); // 이어폰을 찾아오는 이는 없다
    expect(play({ ...TO4, 'd4.texting': 'finish' }, 5, OLD).g.state.drawer).toEqual(['earphone']);
  });
  it('방미경과 노가영에게 예산을 물으면 실수고, 염가람은 먼저 말했다. 염가람과 노가영은 금색 상자를 마다한다', () => {
    expect(rude(s5({ ...ALL5, 'yeom.probe1': 'budget', 'bang.probe1': 'budget', 'noh.probe1': 'budget' }))).toEqual(['bang', 'noh']);
    for (const id of ['yeom', 'noh']) expect(ids({ ...ALL5, [`${id}.close`]: ['gold', 'red'] }).filter((x) => x.startsWith(`${id}.close`))).toHaveLength(2);
  });
  it('맡기고 나간 제이미와 마은재는 첫날과 다르게 나간다', () => {
    const e = today(ALL5, 'yeom.greet');
    for (const id of ['jamie', 'ma'] as const) { expect(has(e, dayDef(id).revisit!.leave!)).toBe(true); expect(has(e, dayDef(id).leave)).toBe(false); }
    expect(has(e, dayDef('lee').leave)).toBe(true);
  });
  it('수칙 9: 문 밖의 손님에게 예산을 묻지 않고 물건을 꺼내면 위반이다. 물으면 위반이 아니다', () => {
    expect(rules(s5(ALL5))).toEqual([]);
    expect(rules(s5({ ...ALL5, 'beyond.probe1': 'item', 'beyond.probe2': 'budget' }))).toEqual([]);
    const miss = { ...ALL5, 'beyond.probe1': 'item', 'beyond.probe2': 'watch' };
    expect(rules(s5(miss))).toEqual([9]);
    expect(has(today(miss, 'beyond.drawer1'), N.beyond.must!.lines)).toBe(true);
    expect(s5(miss).cards.find((c) => c.item === 'shoes')?.clue).toContain(N.beyond.clue);
  });
  it('문 밖의 손님은 끝까지 문밖에 서 있고, 시착과 포장을 묻지 않는다', () => {
    expect(play(ALL5, 'beyond.deal1').g.state).toMatchObject({ breath: true, visitor: { outside: true, whole: true } });
    expect(ids(ALL5).filter((id) => /^beyond\.(fit|pack)/.test(id))).toEqual([]);
    expect(play(ALL5, 'cylinder.greet').g.state).toMatchObject({ breath: false, fog: false });
  });
  it('원통을 든 손님: 쓸 곳을 물으면 수칙 8이고, 그 밤에 말하고 팔면 지퍼가 무겁다', () => {
    const tell = { ...ALL5, 'cylinder.deal': 'tell' };
    const bad = { ...tell, 'cylinder.probe1': 'use', 'cylinder.probe2': 'budget' };
    expect(rules(s5(bad))).toEqual([8, 2]);
    expect(has(today(bad, 'd5.report'), N.cylinder.broke!.lines)).toBe(true);
    expect(has(today(tell, 'd5.report'), N.cylinder.broke!.lines)).toBe(false);
    expect(has(today({ ...bad, 'cylinder.deal': 'hide' }, 'd5.report'), N.cylinder.broke!.lines)).toBe(false);
  });
  it('고양이를 안은 노파: 금색 상자가 아니면 수칙 4고, 상자를 폈는지에 따라 받는 모습이 다르다', () => {
    expect(rules(s5({ ...ALL5, 'cats.pack': 'red' }))).toEqual([4]);
    expect(rules(s5({ ...ALL5, 'cats.pack': 'none' }))).toEqual([4]);
    const night = (pack: string, deal: string, keep = 'ask'): GameEvent[] => today({ ...ALL5, 'ma.keep': keep, 'cats.pack': pack, 'cats.deal': deal }, 'd5.report');
    expect(has(night('gold', 'tell'), N.cats.boxed!.tell)).toBe(true);
    expect(has(night('none', 'tell'), N.cats.tell)).toBe(true);
    expect(has(night('gold', 'tell', 'just'), N.cats.boxed!.tellEmpty) || has(night('gold', 'tell', 'just'), N.cats.boxed!.tell)).toBe(true);
    expect(has(night('red', 'hide'), N.cats.boxed!.hide)).toBe(true);
    expect(has(night('none', 'hide'), N.cats.hide)).toBe(true);
  });
  it('문 유리의 김: 운동화를 받아 가면 모서리에 남고, 사연을 말하고 판 밤에만 누가 닦는다', () => {
    const at = (deal: string, until: string, more: P = {}): { fog: boolean; wiped: boolean } => { const p = { ...ALL5, 'beyond.deal': deal, ...more }; return { fog: play(p, until).g.state.fog, wiped: has(today(p, until), N.cats.wipe!.after) }; };
    expect(at('tell', 'cats.deal1')).toEqual({ fog: true, wiped: false });
    expect(at('tell', 'd5.reply0444')).toEqual({ fog: false, wiped: true });
    expect(at('hide', 'd5.reply0444')).toEqual({ fog: true, wiped: false });
    expect(at('back', 'd5.reply0444')).toEqual({ fog: false, wiped: false });
    expect(at('hold', 'd5.reply0444')).toEqual({ fog: false, wiped: false });
    expect(at('tell', 'd5.reply0444', { 'd5.texting': ['lee:greeting', 'finish'] })).toEqual({ fog: true, wiped: false }); // 노파가 오지 않은 밤
    expect(play({ ...ALL5, 'beyond.deal': 'hide' }, 5).g.state.fog).toBe(false);
    const cats = { ...TO4, 'd5.texting': ['ma:private', 'finish'] };
    expect(has(today(cats, 'd5.reply0444'), N.cats.wipe!.after)).toBe(false); // 문 밖의 손님이 오지 않은 밤
  });
  it('망토와 우산을 숨겨 판 다음 밤에는 걸치고 다시 온다', () => {
    const hid = { ...ALL5, 'actor.deal': 'hide', 'rain.deal': 'hide' };
    expect(play(hid, 'actor.again').g.state).toMatchObject({ visitor: { look: 'actor_cape' }, gray: { light: true } });
    expect(play(hid, 'rain.again').g.state).toMatchObject({ visitor: { look: 'rain_umbrella' }, gray: { light: false } });
    // 다시 온 둘이 두 자리를 쓰므로 노파는 문밖에서 만난다
    expect(s5(hid).deals.filter((d) => d.day === 5).map((d) => d.who)).toEqual(['actor', 'rain', 'beyond', 'cylinder', 'cats']);
    expect(ids(hid)).toContain('cats.door');
    for (const a of ['tell', 'back', 'hold']) expect(has(today({ ...hid, 'actor.again': a, 'rain.again': a }, 'd5.report'), [...nightDef('actor').again![a as 'tell'], ...nightDef('rain').again![a as 'tell']]), a).toBe(true);
  });
  it('손님이 많은 밤에는 문 밖의 손님도 짧게만 만나고, 수칙 9를 묻지 않는다', () => {
    const FULL = { ...ALL5, 'sleeper.deal': 'hold', 'd4.sleeper.deal': 'hide', 'colour.deal': 'hold', 'actor.deal': 'hide', 'rain.deal': 'hide', 'beyond.door': 'tell' };
    const s = s5(FULL);
    expect(s.deals.filter((d) => d.day === 5).map((d) => d.who)).toEqual(['sleeper', 'actor', 'rain', 'colour', 'beyond', 'cylinder', 'cats']);
    expect(ids(FULL).filter((id) => id.endsWith('.door'))).toEqual(['beyond.door', 'cylinder.door', 'cats.door']);
    expect(rules(s)).toEqual([]);
    expect(s.fog).toBe(true);
    expect(play(FULL, 'd5.reply0444').g.state.clock).toBe('04:44');
  });
  it('다른 직원이 4일차에 받은 열쇠를 노파가 찾아오지 않고, 5일차 정산에서 미수령이 된다', () => {
    const s = s5({ ...TO4, 'd3.texting': 'finish', 'd4.texting': 'finish', 'd5.texting': ['lee:greeting', 'finish'] }, OLD);
    expect(s.cards.find((c) => c.item === 'key')).toMatchObject({ byStaff: true, stamp: 'unclaimed' });
    expect(s.deals.filter((d) => d.day === 5).map((d) => d.who)).toEqual(['beyond']);
  });
  it('6일차 아침: 문자와 사진, 직접 오는 이복순. 제이미와, 열쇠를 돌려받은 마은재의 문자는 저녁에 온다', () => {
    const end = (pick: P): { photos: (string | undefined)[]; visit: string[]; e: GameEvent[] } => {
      const e = today({ ...ALL5, ...pick }, NEXT[5]);
      return { photos: play({ ...ALL5, ...pick }, 5).g.state.messages.filter((m) => m.day === 6).map((m) => m.photo), visit: came(e).slice(0, -1), e };
    };
    expect(end({})).toMatchObject({ photos: [], visit: ['lee'] });
    const told = end({ 'beyond.deal': 'tell', 'cylinder.deal': 'tell', 'cats.deal': 'tell' });
    expect(told).toMatchObject({ photos: ['ma_plan'], visit: [] });
    expect(has(told.e, STORY.morning.lee.tell)).toBe(true);
    const hid = { 'beyond.deal': 'hide', 'cylinder.deal': 'hide', 'cats.deal': 'hide', 'lee.keep': 'ask' };
    expect(end(hid)).toMatchObject({ photos: [], visit: [] });
    const s = play({ ...ALL5, ...hid }, 5).g.state;
    const r = STORY.morning.receipt;
    expect(s.returned.filter((x) => x.day === 6).map((x) => [x.item, remark(s, x.item)])).toEqual([['shoes', `${r.shoes.name} / ${r.shoes.why}`], ['suitcase', r.suitcase.name], ['key', r.key.name]]);
    expect(end({ 'beyond.deal': 'hold', 'cylinder.deal': 'hold', 'cats.deal': 'hold' })).toMatchObject({ photos: [], visit: [] });
    const { g } = play({ ...ALL5, 'beyond.deal': 'hold' }, 5);
    expect([g.state.day, g.state.drawer]).toEqual([6, ['shoes']]);
    expect(g.state.contacts.slice(-3)).toEqual(['yeom', 'bang', 'noh']);
  });
  it('5일차에 새벽 근무에서 빠지면 문자 다섯 줄이 남아 있고, 남은 날은 낮만 지나간다', () => {
    const pick = { ...TO4, 'faceless.deal': 'hide', 'rain.deal': 'hide', 'd5.texting': ['lee:greeting', 'finish'], 'lee.small': 'case' };
    const s = s5(pick, OLD);
    expect([s.blamed, s.excluded]).toEqual([[4, 5], true]);
    const { g, events } = play(pick, 'end', OLD);
    expect([g.state.day, g.state.ending, g.ask?.kind]).toEqual([7, 'C', 'end']);
    expect(text(events)).toContain(STORY.excluded.after5[0]!.slice(2, 20));
    expect(g.state.messages.filter((m) => m.day >= 6)).toEqual([]);
  });
});

describe('6일차', () => {
  const TO5 = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'], 'lee.small': 'case' };
  const ALL6 = { ...TO5, 'd6.texting': ['yeom:private', 'bang:greeting', 'noh:arrival', 'finish'], 'yeom.small': 'case' };
  type P = Record<string, string | string[]>;
  const s6 = (pick: P, old = 0): State => play(pick, 'd6.report', old).g.state;
  const ids = (pick: P, until: string | 6 = 6, old = 0): string[] => play(pick, until, old).g.log.map(([id]) => id);
  const today = (pick: P, until: string | 6, old = 0): GameEvent[] => { const { events } = play(pick, until, old); return events.slice(events.map((e) => e.type).lastIndexOf('day')); };
  const text = (e: GameEvent[]): string => e.flatMap((x) => (x.type === 'line' ? [x.line.text] : [])).join(' ');
  const came = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'enter' ? [x.id] : []));
  const has = (e: GameEvent[], lines: readonly string[]): boolean => lines.every((l) => text(e).includes(l.replace(/^(> |[^:]{1,8}: )/, '')));

  it('5일차에 VIP가 된 셋을 부르면 맡기고, 새 손님 셋은 물건만 사고 간다', () => {
    expect(textable(play(ALL6, 'd6.texting').g.state).slice(-3)).toEqual(['yeom', 'bang', 'noh']);
    expect(came(today(ALL6, 'd6.reply0444')).filter((id) => id !== 'lee').slice(0, 6)).toEqual(['yeom', 'bang', 'noh', 'gitae', 'jang', 'shin']);
    const s = s6(ALL6);
    expect(s.cards.filter((c) => c.day === 6).map((c) => c.item)).toEqual(['glasses', 'pot', 'earphone']);
    expect(s.deals.filter((d) => d.day === 6).map((d) => d.who)).toEqual(['shades', 'sprout', 'echo']);
    expect(rules(s)).toEqual([]);
    for (const id of ['gitae', 'jang', 'shin']) expect(s.vips).not.toContain(id);
    expect(play(ALL6, 6).g.state.contacts).not.toContain('gitae');
  });
  it('금액: 셋이 1,030만, 목표는 820만. 5일차를 못 채우면 신경희가 넘어가고 목표가 180만 내려간다', () => {
    expect(reportOf(s6({ ...TO5, 'd6.texting': 'finish' }))).toMatchObject({ daySum: 10_300_000, target: 8_200_000, missed: false });
    expect(reportOf(s6(ALL6)).missed).toBe(false);
    const miss = { ...ALL6, 'd5.texting': 'finish' };
    const s = s6(miss, OLD);
    expect(s.target).toBe(8_800_000);
    expect(s.cards.filter((c) => c.day === 6 && c.byStaff)).toEqual([]);
    expect(has(today(miss, 'd6.reply0444', OLD), dayDef('shin').handover!.enter)).toBe(true);
    expect(ids(miss, 6, OLD)).not.toContain('shin.greet');
  });
  it('장민서와 신경희에게 예산을 물으면 실수고 오기태는 먼저 말했다. 오기태는 상자를 다 마다하고, 둘은 금색만 마다한다', () => {
    expect(rude(s6({ ...ALL6, 'gitae.probe1': 'budget', 'jang.probe1': 'budget', 'shin.probe1': 'budget' }))).toEqual(['jang', 'shin']);
    const pick = { ...ALL6, 'gitae.close': ['red', 'gold', 'pay'], 'jang.close': ['gold', 'red'], 'shin.close': ['gold', 'red'] };
    for (const [id, n] of [['gitae', 3], ['jang', 2], ['shin', 2]] as const) expect(ids(pick).filter((x) => x.startsWith(`${id}.close`)), id).toHaveLength(n);
    const { g } = play(pick, 'gitae.close3');
    expect(g.ask).toMatchObject({ options: [{ id: 'try' }, { id: 'red', why: 'noBox' }, { id: 'gold', why: 'noBox' }, { id: 'pay' }] });
    expect(play(pick, 'jang.close2').g.ask).toMatchObject({ options: [{ id: 'try' }, { id: 'red' }, { id: 'gold', why: 'refused' }, { id: 'pay' }] });
  });
  it('마은재를 6일차에 부르면 예식 날의 답장을 하고 꽃을 단 채로 온다', () => {
    const { 'd5.texting': _, ...to4 } = TO5;
    const pick = { ...to4, 'd5.texting': ['lee:greeting', 'jamie:arrival', 'finish'], 'd6.texting': ['ma:private', 'finish'] };
    const { g } = play(pick, 'ma.keep');
    expect(g.state.visitor?.look).toBe('ma_flower');
    expect(g.state.messages.filter((m) => m.day === 6 && m.with === 'ma' && m.dir === 'in').at(-1)?.text).toBe(dayDef('ma').contact!.replyOn!['6']!.good);
    expect(has(today(pick, 'ma.keep'), dayDef('ma').revisit!.on!['6']!.enter)).toBe(true);
    expect(s6(pick).deals.filter((d) => d.day === 6).map((d) => d.who)).toEqual(['cats']);
    expect(play({ ...to4, 'd5.texting': ['ma:private', 'finish'] }, 'ma.keep').g.state.visitor?.look).toBe('ma');
  });
  it('저녁 문자: 제이미는 탑승하러 가는 길에, 마은재는 예식이 끝난 뒤에 보낸다', () => {
    const at = (pick: P): (string | undefined)[] => play({ ...ALL6, ...pick }, 'd6.reply0444').g.state.messages.filter((m) => m.day === 6 && m.photo).map((m) => `${m.at} ${m.photo}`);
    expect(at({})).toEqual(['20:00 jamie_two', '20:00 ma_hand']);
    expect(at({ 'cylinder.deal': 'tell', 'cats.deal': 'tell' }).slice(-1)).toEqual(['20:00 jamie_one']);
    expect(at({ 'cylinder.deal': 'hide', 'cats.deal': 'hold', 'cylinder.again': 'back', 'd6.cats.deal': 'back' })).toEqual([]);
  });
  it('7일차에는 저녁 문자가 없어서, 6일차 밤에 끝난 여행 가방과 열쇠의 결과는 아침에 온다', () => {
    const s = play({ ...ALL6, 'cylinder.deal': 'hide', 'cats.deal': 'hold', 'cylinder.again': 'back', 'd6.cats.deal': 'back' }, 6).g.state;
    expect(s.messages.filter((m) => m.day === 7 && m.photo).map((m) => m.photo)).toEqual(expect.arrayContaining(['jamie_two', 'ma_hand']));
  });
  it('6일차 목표를 못 채워도 정산서와 7일차 아침에 인계 안내가 없다', () => {
    const { g, events } = play({ ...ALL6, 'd6.texting': 'finish' }, 6, OLD);
    expect(g.state.day).toBe(7);
    expect(g.state.handover).toBe(false);
    const said = events.slice(events.map((e) => e.type).lastIndexOf('day')).flatMap((e) => (e.type === 'line' ? [e.line.text] : []));
    expect(said.filter((x) => x.includes('인계'))).toEqual([]);
    const r = reportOf(play({ ...ALL6, 'd6.texting': 'finish' }, 'd6.report', OLD).g.state);
    expect(r).toMatchObject({ missed: true, handover: false });
  });
  it('새 쪽지가 오지 않고, 새벽 근무 수칙은 5일차 그대로다', () => {
    expect(ids(ALL6)).not.toContain('d6.note.dawn');
    const e = today(ALL6, 'd6.reply0444');
    expect(e.filter((x) => x.type === 'shutter')).toEqual([{ type: 'shutter', down: true, quiet: true }, { type: 'shutter', down: false }]);
    expect(play(ALL6, 'shades.greet').g.state).toMatchObject({ dawnRules: 5, shift: 'dawn', bookOpen: true });
  });
  it('새 밤손님 셋의 수칙: 렌즈를 닦으면 17, 흙을 털면 18, 메아리의 말을 따라 하면 19, 예산은 셋 다 2', () => {
    expect(rules(s6({ ...ALL6, 'shades.fit': 'offer' }))).toEqual([17]);
    expect(rules(s6({ ...ALL6, 'sprout.pack': 'shake' }))).toEqual([18]);
    expect(rules(s6({ ...ALL6, 'sprout.pack': 'none', 'sprout.fit': 'hand' }))).toEqual([]);
    expect(rules(s6({ ...ALL6, 'noh.keep': 'ask', 'echo.talk': 'mimic' }))).toEqual([19]);
    expect(rules(s6({ ...ALL6, 'noh.keep': 'ask', 'echo.talk': 'read' }))).toEqual([]);
    expect(rules(s6({ ...ALL6, 'shades.probe1': 'budget', 'sprout.probe1': 'budget', 'echo.probe1': 'budget' }))).toEqual([2, 2, 2]);
  });
  it('고른 끝에 따라 나가는 모습이 다르다', () => {
    const end = { tell: { shades: 'leaveBy', sprout: 'leave', echo: 'leaveBy' }, back: { shades: 'leave', sprout: 'leaveBy', echo: 'leave' }, hide: { shades: 'leave', sprout: 'leave', echo: 'leave' } } as const;
    for (const d of ['tell', 'back', 'hide'] as const) {
      const e = today({ ...ALL6, 'yeom.keep': 'ask', 'bang.keep': 'ask', 'noh.keep': 'ask', 'shades.deal': d, 'sprout.deal': d, 'echo.deal': d }, 'd6.reply0444');
      for (const id of ['shades', 'sprout', 'echo'] as const) {
        const p = nightDef(id), by = end[d][id] === 'leaveBy';
        expect(has(e, by ? p.leaveBy![d]! : p.leave), `${id} ${d}`).toBe(true);
        expect(has(e, by ? p.leave : (Object.values(p.leaveBy!)[0] as string[])), `${id} ${d}`).toBe(false);
        expect(has(e, p[d]), `${id} ${d}`).toBe(true);
      }
    }
  });
  it('운동화·여행 가방·열쇠를 숨겨 판 다음 밤에는 셋이 다시 온다', () => {
    const hid = { ...ALL6, 'beyond.deal': 'hide', 'cylinder.deal': 'hide', 'cats.deal': 'hide' };
    expect(play(hid, 'beyond.again').g.state).toMatchObject({ breath: true, visitor: { outside: true, whole: true } });
    expect(play(hid, 'cylinder.again').g.state).toMatchObject({ breath: false, visitor: { look: 'cylinder_case' } });
    expect(play(hid, 'cats.again').g.state).toMatchObject({ visitor: { look: 'cats_key' } });
    expect(s6(hid).deals.filter((d) => d.day === 6).map((d) => d.who)).toEqual(['beyond', 'cylinder', 'cats', 'shades', 'sprout', 'echo']);
    expect(ids(hid).filter((id) => id.endsWith('.door'))).toEqual(['sprout.door', 'echo.door']);
    for (const a of ['tell', 'back', 'hold'] as const) {
      const e = today({ ...hid, 'beyond.again': a, 'cylinder.again': a, 'cats.again': a }, 'd6.reply0444');
      for (const id of ['beyond', 'cylinder', 'cats'] as const) expect(has(e, nightDef(id).again![a]), `${id} ${a}`).toBe(true);
    }
    // 다시 온 문 밖의 손님도 사연을 듣고 가면 김을 남기고, 다시 온 노파가 돌아본 뒤에 닦인다
    expect(play({ ...hid, 'beyond.again': 'tell' }, 'cats.again').g.state.fog).toBe(true);
    expect(has(today({ ...hid, 'beyond.again': 'tell' }, 'd6.reply0444'), nightDef('cats').wipe!.after)).toBe(true);
    expect(play({ ...hid, 'beyond.again': 'tell' }, 'd6.reply0444').g.state.fog).toBe(false);
    expect(play(hid, 'd6.reply0444').g.state.clock).toBe('04:44');
  });
  it('7일차 아침: 문자와 사진, 직접 오는 방미경, 반품 영수증', () => {
    const end = (pick: P): { photos: (string | undefined)[]; texts: string[]; visit: string[]; e: GameEvent[] } => {
      const e = today({ ...ALL6, ...pick }, NEXT[6]);
      const m = play({ ...ALL6, ...pick }, 6).g.state.messages.filter((x) => x.day === 7);
      return { photos: m.map((x) => x.photo), texts: m.map((x) => x.text), visit: came(e).slice(0, -1), e };
    };
    const back = end({});
    expect(back).toMatchObject({ photos: ['yeom_back', 'noh_back'], texts: ['', ''], visit: ['bang'] });
    expect(has(back.e, STORY.morning.bang.back)).toBe(true);
    expect(end({ 'shades.deal': 'tell', 'sprout.deal': 'tell', 'echo.deal': 'tell' })).toMatchObject({ photos: ['yeom_tell', 'bang_tell', 'noh_tell'], visit: [] });
    const hid = { 'shades.deal': 'hide', 'sprout.deal': 'hide', 'echo.deal': 'hide', 'yeom.keep': 'ask' };
    expect(end(hid)).toMatchObject({ photos: [], visit: [] });
    const s = play({ ...ALL6, ...hid }, 6).g.state;
    const r = STORY.morning.receipt;
    expect(s.returned.filter((x) => x.day === 7).map((x) => [x.item, remark(s, x.item)])).toEqual([['glasses', `${r.glasses.name} / ${r.glasses.why}`], ['pot', r.pot.name], ['earphone', r.earphone.name]]);
    const { g } = play({ ...ALL6, 'echo.deal': 'hold' }, 6);
    expect([g.state.day, g.state.drawer, g.ask?.id]).toEqual([7, ['earphone'], 'd7.texting']);
  });
  it('6일차에 새벽 근무에서 빠지면 문자 여섯 줄이 남아 있고, 7일차는 낮만 지나간다', () => {
    const pick = { ...TO5, 'actor.deal': 'hide', 'beyond.deal': 'hide', 'd6.texting': ['yeom:private', 'finish'], 'yeom.small': 'case' };
    const { g, events } = play(pick, 'end', OLD);
    expect([g.state.blamed.slice(-2), g.state.excluded, g.state.day]).toEqual([[5, 6], true, 7]);
    expect(events.some((e) => e.type === 'line' && e.line.text.includes('04:44 문자 여섯 줄'))).toBe(true);
  });
});

describe('밤이 되는 순서', () => {
  const DUSK_DAYS = [2, 3, 4, 5, 6, 7] as const;
  const text = (e: GameEvent[]): string => e.flatMap((x) => (x.type === 'line' ? [x.line.text] : [])).join('\n');
  it('셔터를 내리는 줄은 2일차부터 날마다 다르고, 6일차에는 저녁 문자 다음에 나온다', () => {
    const { events } = play({}, 'd7.report');
    const lines = text(events).split('\n');
    const all = DUSK_DAYS.map((d) => DUSK[d]![0]!.slice(2));
    expect(new Set(all).size).toBe(6);
    expect(lines.filter((l) => all.includes(l))).toEqual(all);
    // 불 꺼지는 소리가 먼저다
    expect(events.filter((e, i) => e.type === 'line' && all.includes(e.line.text) && events[i - 1]?.type === 'sfx')).toHaveLength(6);
  });
  it('아무도 오지 않는 밤마다 달라진 것이 하나씩 다르다', () => {
    const none = play({ 'baek.deal': 'back', 'marsh.deal': 'back', 'd2.texting': 'finish' }, 'd3.report');
    const lines = text(none.events).split('\n');
    expect(lines.filter((l) => DUSK_DAYS.some((d) => EMPTY_THING[d]?.[0]?.slice(2) === l))).toEqual([EMPTY_THING[2]![0]!.slice(2), EMPTY_THING[3]![0]!.slice(2)]);
  });
  it('걸치고 온 손님을 미룰 때는 서랍이라고 하지 않는다', () => {
    const a = play({ 'baek.deal': 'hide' }, 'baek.again').g.ask;
    expect(a?.kind === 'choice' && a.options.find((o) => o.id === 'hold')).toMatchObject({ menu: 'worn' });
  });
});

describe('저장', () => {
  const mem = (): { getItem(k: string): string | null; setItem(k: string, v: string): void } => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
  };
  it('아무 데서나 저장하고 이어하면 같은 상태다', () => {
    const { log } = play({ 'baek.deal': 'hide', reply0444: 'send', 'd2.texting': 'kang:arrival', 'heosu.deal': 'hold', 'd3.heosu.deal': 'tell' }, 3).g;
    for (let n = 0; n <= log.length; n++) {
      const a = new Session('정연', 1);
      a.begin();
      for (const [, x] of log.slice(0, n)) a.answer(x);
      const store = mem();
      writeSave(store, a.save());
      const r = readSave(store);
      if (r === null || r === 'corrupt') throw new Error('저장을 읽지 못했다');
      const b = Session.resume(r);
      expect(b.state).toEqual(a.state);
      expect(b.ask).toEqual(a.ask);
    }
  });
  it('목표를 낮추기 전의 저장: 정산을 마친 날은 그때의 목표로 되살리고, 하던 날부터 새 목표를 쓴다', () => {
    // 1일차를 못 채워 박정호가, 2일차를 못 채워 도민혁이 다른 직원에게 넘어간 판
    const { g } = play({}, 'd3.note.dawn', OLD);
    const { oldDays: _, ...before } = g.save();
    const store = mem();
    store.setItem('lumiere.save.v2', JSON.stringify(before));
    const save = readSave(store);
    if (save === null || save === 'corrupt') throw new Error('저장을 읽지 못했다');
    expect(save.oldDays).toBe(2);
    const r = Session.resume(save);
    expect([r.log, r.ask]).toEqual([g.log, g.ask]);
    expect(r.state.target).toBe(5_980_000); // 640만에서 도민혁 몫 42만이 빠졌다
    expect(r.state.cards.filter((c) => c.byStaff).map((c) => c.item)).toEqual(['watch', 'umbrella']);
    // 다시 저장해도 그대로 남고, 새 게임은 처음부터 새 목표다
    writeSave(store, r.save());
    expect(readSave(store)).toMatchObject({ oldDays: 2 });
    expect(new Session('정연', 1).save().oldDays).toBe(0);
    // 표시가 없으면 넘어갔던 손님이 다시 나타나 기록이 거기서 끊긴다
    expect(Session.resume({ ...save, oldDays: 0 }).ask?.id).toBe('park.greet');
  });
  it('예전에 끝 화면이던 3일차 아침에서 멈춘 저장은 3일차로 이어진다', () => {
    const { log } = play({ 'jin.addon': 'case' }, 3).g;
    const at = log.findIndex(([id]) => id === 'd3.texting');
    const g = Session.resume({ ...play({}).g.save(), log: log.slice(0, at) });
    expect(g.state.day).toBe(3);
    expect(g.ask?.id).toBe('d3.texting');
  });
  it('예전에 끝 화면이던 4일차 아침에서 멈춘 저장은 4일차로 이어지고, 새벽 근무에서 빠진 채 끝났던 저장은 낮만 이어진다', () => {
    const { log } = play({ 'jin.addon': 'case' }, 4).g;
    const old = { ...play({}).g.save(), log: log.slice(0, log.findIndex(([id]) => id === 'd4.texting')) };
    const g = Session.resume(old);
    expect([g.state.day, g.ask?.id]).toEqual([4, 'd4.texting']);
    const out = play({ 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'marsh.deal': 'hide', 'heosu.deal': 'hide', 'd3.texting': ['oh:arrival', 'yoon:private', 'finish'], 'oh.small': 'case', 'yoon.small': 'cloth' }, 'end', OLD).g;
    expect([out.state.excluded, out.state.excludedOn, out.state.day, out.state.ending, out.ask?.kind]).toEqual([true, 3, 7, 'C', 'end']);
    expect(Session.resume(out.save()).ask?.kind).toBe('end');
    const cut = out.log.findIndex(([id]) => id === 'd3.report') + 1;
    const on = Session.resume({ ...out.save(), log: out.log.slice(0, cut) });
    expect([on.state.day, on.ask?.id]).toEqual([4, 'oh.hand']);
  });
  it('예전에 끝 화면이던 5일차 아침에서 멈춘 저장은 5일차로 이어진다', () => {
    const { log } = play({ 'jin.addon': 'case', 'd4.texting': ['kang:arrival', 'finish'] }, 5).g;
    const at = log.findIndex(([id]) => id === 'd5.texting');
    expect(at).toBeGreaterThan(0);
    const g = Session.resume({ ...play({}).g.save(), log: log.slice(0, at) });
    expect([g.state.day, g.ask?.id]).toEqual([5, 'd5.texting']);
  });
  it('예전에 끝 화면이던 6일차 아침에서 멈춘 저장은 6일차로 이어진다. 아침에 읽었던 제이미와 마은재의 문자는 저녁으로 옮겨 온다', () => {
    const picks = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'] };
    const { log } = play(picks, 5).g;
    const at = log.findIndex(([id]) => id === 'd6.texting');
    const cut = at < 0 ? log : log.slice(0, at);
    const g = Session.resume({ ...play({}).g.save(), log: [...cut, ['d6.photo.suitcase', 'close'], ['d6.photo.key', 'close']] });
    expect([g.state.day, g.ask?.id]).toEqual([6, 'd6.texting']);
    for (let n = 0; n < 200 && g.ask && g.state.shift === 'afternoon'; n++) {
      g.answer(g.ask.kind === 'texting' ? 'finish' : g.ask.kind === 'offer' ? g.ask.products[0] as string : answers(g.state, g.ask)[0] as string);
    }
    expect(g.state.messages.filter((m) => m.day === 6 && m.photo).map((m) => m.photo)).toEqual(['jamie_two', 'ma_hand']);
  });
  it('이야기와 어긋난 기록은 그 자리에서 끊고 이어 간다', () => {
    const save = play({}).g.save();
    save.log[3] = ['없는.물음', 'x'];
    const g = Session.resume(save);
    expect(g.log).toHaveLength(3);
    expect(g.ask).not.toBeNull();
  });
  it('한여름에게 문자를 보냈던 옛 저장도 이어진다', () => {
    const save = play({}, 2).g.save();
    const last = play({}, 2).g.ask?.id;
    save.log.splice(save.log.findIndex(([id]) => id === 'texting'), 0, ['texting', 'hanyeoreum:greeting']);
    const g = Session.resume(save);
    expect(g.ask?.id).toBe(last);
    expect(g.log).toHaveLength(save.log.length - 1);
  });
  it('망가진 저장은 corrupt', () => {
    const store = mem();
    store.setItem('lumiere.save.v2', '{"v":2,"name":1}');
    expect(readSave(store)).toBe('corrupt');
    expect(readSave(mem())).toBeNull();
  });
});

describe('아무렇게나 해도 끝까지 간다', () => {
  it('무작위 1,000판', () => {
    let a = 7;
    const rnd = (n: number): number => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) % n;
    };
    const endings = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const g = new Session('정연', i);
      g.begin();
      let n = 0;
      while (g.ask && g.ask.kind !== 'end') {
        const all = answers(g.state, g.ask);
        expect(all.length, g.ask.id).toBeGreaterThan(0);
        const pick = all[rnd(all.length)] as string;
        expect(valid(g.state, g.ask, pick)).toBe(true);
        g.answer(pick);
        if (++n > 1500) throw new Error('끝나지 않는다');
      }
      expect(g.ask?.kind).toBe('end');
      const s = g.state;
      expect([s.day, s.stage, s.power === null]).toEqual([7, 'monday', s.excludedOn !== null && s.excludedOn < 7]);
      expect(s.ending === 'C').toBe(s.excluded);
      endings.add(s.ending as string);
      expect(s.deals.every((d) => !s.excludedOn || d.day <= s.excludedOn)).toBe(true);
      // 접수한 물건에는 모두 밤손님이 찾아왔고, 다른 직원이 받은 물건만 찾는 이가 없다
      expect(Object.keys(s.outcomes).sort()).toEqual(s.cards.filter((c) => !c.byStaff && !(s.excludedOn && c.day > s.excludedOn)).map((c) => c.item).sort());
      expect(s.drawer.every((x) => s.cards.find((c) => c.item === x)?.byStaff || s.outcomes[x] === 'hold' || s.outcomes[x] === 'back' || s.excluded)).toBe(true);
      expect(s.cards.length).toBe(new Set(s.cards.map((c) => c.item)).size);
      for (const item of Object.keys(s.outcomes)) expect(s.deals.filter((d) => d.item === item && d.kind === 'hold').length).toBeLessThanOrEqual(2);
    }
    expect(endings.size).toBeGreaterThan(1);
  }, 30_000); // 월요일까지 1,000판이라 배포 서버에서는 5초를 넘긴다
});

describe('로즈의 쪽지', () => {
  it('1일차에 처음 해 보는 일마다 한 번씩, 하는 순서대로 나온다', () => {
    const { g } = play({}, 1);
    const ids = g.state.tips.filter((x) => x.day === 1).map((x) => x.id);
    expect(ids).toEqual(['texting', 'goal', 'greet', 'probe', 'propose', 'close', 'keep', 'vip', 'serve', 'addon', 'night', 'drawer', 'deal', 'report']);
  });
});
