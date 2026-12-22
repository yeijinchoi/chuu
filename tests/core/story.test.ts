import { describe, expect, it } from 'vitest';
import { reportOf, total } from '../../src/core/results';
import { coming, textable } from '../../src/core/afternoon';
import { guests } from '../../src/core/dawn';
import { Session, readSave, valid, writeSave } from '../../src/core/session';
import { STORY, dayDef } from '../../src/core/data';
import type { State } from '../../src/core/types';
import { answers, play } from './helpers';

// 글은 편집기에서 바뀔 수 있으니 문장을 직접 적어 비교하지 않는다
const k = dayDef('hanyeoreum').keep!.card;
/** 1일차 정산서를 받아 든 순간 */
const day1 = (pick: Record<string, string | string[]>) => play(pick, 'report').g.state;
const rules = (s: State): number[] => s.violations.map((v) => v.rule);
const rude = (s: State): string[] => s.mannerSlips.map((v) => v.who);

describe('금액', () => {
  it('기본 판매 1,330만, 목표 미달', () => {
    expect(reportOf(day1({ 'baek.deal': 'tell', 'marsh.deal': 'back' }))).toMatchObject({ daySum: 13_300_000, sum: 13_300_000, missed: true });
  });
  it('천 세트를 얹으면 1,342만으로 미달, 보관 상자를 얹으면 1,360만으로 달성', () => {
    expect(reportOf(day1({ 'jin.addon': 'cloth' }))).toMatchObject({ daySum: 13_420_000, missed: true });
    expect(reportOf(day1({ 'jin.addon': 'case' }))).toMatchObject({ daySum: 13_600_000, missed: false });
  });
  it('장갑만 숨겨 팔면 미달, 목걸이를 숨겨 팔면 달성하고 다음 날 반품으로 빠진다', () => {
    expect(reportOf(day1({ 'baek.deal': 'hide' }))).toMatchObject({ sum: 13_580_000, missed: true });
    expect(reportOf(day1({ 'baek.deal': 'tell', 'marsh.deal': 'hide' }))).toMatchObject({ sum: 17_800_000, missed: false });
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
  const s2 = (pick: Record<string, string | string[]>): State => play(pick, 'd2.report').g.state;
  const ids = (pick: Record<string, string | string[]>): string[] => play(pick, 2).g.log.map(([id]) => id);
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
    expect(s2(TIE)).toMatchObject({ drawer: ['watch', 'tie'].reverse() });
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
    const s = s2({});
    expect(s.target).toBe(3_490_000);
    expect(s.cards.at(-1)).toMatchObject({ item: 'watch', who: 'park', byStaff: true, whom: null });
    expect(ids({})).not.toContain('park.greet');
    expect(guests(s)).toEqual([]); // 시계를 찾아오는 이는 없다
    expect(s2(MET)).toMatchObject({ target: 5_090_000 });
    expect(ids(MET)).toContain('park.greet');
  });
  it('금액: 셋이 479만, 강도윤이 30만 원짜리를 사면 목표와 같다. 어제 반품은 오늘에서 빠진다', () => {
    expect(reportOf(s2(MET))).toMatchObject({ daySum: 4_790_000, missed: true, handover: true });
    expect(reportOf(s2({ ...MET, ...TIE, 'kang.small': 'case' }))).toMatchObject({ daySum: 5_090_000, missed: false });
    expect(reportOf(s2({ ...TIE, 'kang.small': 'case' }))).toMatchObject({ daySum: 3_490_000, missed: false });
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
    const lines = (pick: Record<string, string>): string[] => play(pick, 2).events.flatMap((e) => (e.type === 'line' ? [e.line.text] : []));
    expect(lines({})).not.toContain('서랍은 비어 있다.');
    expect(lines({})).toContain('문 쪽에서 소리가 나지 않는다.');
    expect(lines({ 'jin.addon': 'case' })).toContain('서랍은 비어 있다.');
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

describe('저장', () => {
  const mem = (): { getItem(k: string): string | null; setItem(k: string, v: string): void } => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
  };
  it('아무 데서나 저장하고 이어하면 같은 상태다', () => {
    const { log } = play({ 'baek.deal': 'hide', reply0444: 'send', 'd2.texting': 'kang:arrival', 'heosu.deal': 'hold' }, 2).g;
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
  it('이야기와 어긋난 기록은 그 자리에서 끊고 이어 간다', () => {
    const save = play({}).g.save();
    save.log[3] = ['없는.물음', 'x'];
    const g = Session.resume(save);
    expect(g.log).toHaveLength(3);
    expect(g.ask).not.toBeNull();
  });
  it('한여름에게 문자를 보냈던 옛 저장도 이어진다', () => {
    const save = play({}, 2).g.save();
    save.log.splice(save.log.findIndex(([id]) => id === 'texting'), 0, ['texting', 'hanyeoreum:greeting']);
    const g = Session.resume(save);
    expect(g.ask?.kind).toBe('end');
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
        if (++n > 500) throw new Error('끝나지 않는다');
      }
      expect(g.ask?.kind).toBe('end');
      expect(g.state.day).toBe(3);
      expect(Object.keys(g.state.outcomes).length).toBe(2 + Number(g.state.cards.some((c) => c.item === 'tie')));
      expect(g.state.drawer.every((x) => x === 'watch' || g.state.outcomes[x] === 'hold')).toBe(true);
    }
  });
});

describe('로즈의 쪽지', () => {
  it('1일차에 처음 해 보는 일마다 한 번씩, 하는 순서대로 나온다', () => {
    const { g } = play({}, 1);
    const ids = g.state.tips.filter((x) => x.day === 1).map((x) => x.id);
    expect(ids).toEqual(['texting', 'goal', 'greet', 'probe', 'propose', 'close', 'keep', 'vip', 'serve', 'addon', 'night', 'drawer', 'deal', 'report']);
  });
});
