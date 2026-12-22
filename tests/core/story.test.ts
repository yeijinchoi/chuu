import { describe, expect, it } from 'vitest';
import { reportOf, total } from '../../src/core/results';
import { Session, readSave, valid, writeSave } from '../../src/core/session';
import { STORY, dayDef } from '../../src/core/data';
import { answers, play } from './helpers';

// 글은 편집기에서 바뀔 수 있으니 문장을 직접 적어 비교하지 않는다
const k = dayDef('hanyeoreum').keep!.card;

describe('금액', () => {
  it('기본 판매 1,330만, 목표 미달', () => {
    const { g } = play({ 'baek.deal': 'tell', 'marsh.deal': 'back' });
    expect(reportOf(g.state)).toMatchObject({ daySum: 13_300_000, sum: 13_300_000, missed: true });
  });
  it('천 세트를 얹으면 1,342만으로 미달, 보관 상자를 얹으면 1,360만으로 달성', () => {
    expect(reportOf(play({ 'jin.addon': 'cloth' }).g.state)).toMatchObject({ daySum: 13_420_000, missed: true });
    expect(reportOf(play({ 'jin.addon': 'case' }).g.state)).toMatchObject({ daySum: 13_600_000, missed: false });
  });
  it('장갑만 숨겨 팔면 미달, 목걸이를 숨겨 팔면 달성하고 다음 날 반품으로 빠진다', () => {
    expect(reportOf(play({ 'baek.deal': 'hide' }).g.state)).toMatchObject({ sum: 13_580_000, missed: true });
    const { g } = play({ 'baek.deal': 'tell', 'marsh.deal': 'hide' });
    expect(reportOf(g.state)).toMatchObject({ sum: 17_800_000, missed: false });
    expect(g.state.returned).toEqual(['necklace']);
    expect(total(g.state)).toBe(13_300_000);
  });
  it('사연을 말하고 팔면 실적은 0이고 보상가만 적힌다', () => {
    const r = reportOf(play({ 'baek.deal': 'tell', 'marsh.deal': 'tell' }).g.state);
    expect(r.night.map((x) => [x.amount, x.comp])).toEqual([[0, 120_000], [0, 1_800_000]]);
  });
});

describe('낮', () => {
  it('강도윤은 인사와 상품을 맞히면 VIP가 되고, 인사를 틀리면 되지 않는다', () => {
    expect(play({}).g.state.vips).toEqual(['kang']);
    expect(play({ 'kang.greet': 'bright' }).g.state.vips).toEqual([]);
  });
  it('예산: 강도윤은 품목을 먼저 물으면 실수가 아니다. 한여름·진영숙은 늘 실수다', () => {
    expect(play({ 'kang.probe1': 'item', 'kang.probe2': 'budget' }).g.state.mannerSlips).toEqual([]);
    expect(play({ 'kang.probe1': 'use', 'kang.probe2': 'budget' }).g.state).toMatchObject({ mannerSlips: ['kang'], vips: [] });
    expect(play({ 'hanyeoreum.probe1': 'item', 'hanyeoreum.probe2': 'budget', 'jin.probe1': 'budget' }).g.state.mannerSlips).toEqual(['hanyeoreum', 'jin']);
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
    const { g } = play({ 'jin.greet': 'bright', 'jin.serve': 'none', 'jin.addon': 'case' });
    expect(reportOf(g.state).daySum).toBe(13_300_000);
    expect(g.state.addonOffered).toBe(true);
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
    const { g } = play({ 'baek.probe1': 'budget', 'baek.fit': 'offer', 'marsh.probe1': 'budget', 'marsh.probe2': 'watch', reply0444: 'send' });
    expect(g.state.violations).toEqual([2, 1, 2, 5, 3]);
    expect(g.state.calm).toBe(25);
  });
  it('마시 씨에게 시착을 권하는 것과 백설을 살펴보는 것은 위반이 아니다', () => {
    expect(play({ 'marsh.fit': 'offer', 'baek.probe1': 'watch' }).g.state.violations).toEqual([]);
  });
  it('태그를 떼다가 그만두면 다시 고를 수 있다', () => {
    const { g } = play({ 'baek.deal': ['hide', 'back'], 'baek.act': 'cancel' });
    expect(g.state.outcomes.gloves).toBe('back');
    expect(g.state.nightSales).toEqual([]);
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

describe('저장', () => {
  const mem = (): { getItem(k: string): string | null; setItem(k: string, v: string): void } => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
  };
  it('아무 데서나 저장하고 이어하면 같은 상태다', () => {
    const { log } = play({ 'baek.deal': 'hide', reply0444: 'send' }).g;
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
    const save = play({}).g.save();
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
      expect(g.state.calm).toBeGreaterThanOrEqual(25);
      expect(Object.keys(g.state.outcomes)).toHaveLength(2);
    }
  });
});
