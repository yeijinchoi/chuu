import { describe, expect, it } from 'vitest';
import { textable } from '../../src/core/afternoon';
import { RELEASE, SEEKER, STORY, dayDef, nightDef } from '../../src/core/data';
import { codaOf, endingOf, reportOf, tally, total } from '../../src/core/results';
import { Session } from '../../src/core/session';
import type { GameEvent, KeptId, State } from '../../src/core/types';
import { OLD, play } from './helpers';

type P = Record<string, string | string[]>;
/** 6일차까지 날마다 목표를 채우고 부를 수 있는 손님을 다 부른다 */
const TO6: P = {
  'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'],
  'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'], 'lee.small': 'case',
  'd6.texting': ['yeom:private', 'bang:greeting', 'noh:arrival', 'finish'], 'yeom.small': 'case',
};
const ALL: P = { ...TO6, 'd7.texting': ['hwangbo:greeting', 'seojin:private', 'finish'], 'hwangbo.keep': 'ask', 'seojin.keep': 'ask' };
const deals = (of: (v: 'tell' | 'back') => 'tell' | 'back'): P => Object.fromEntries(Object.entries(RELEASE).map(([item, v]) => [`${SEEKER[item as KeptId]}.deal`, of(v)]));
/** 모든 짝을 풀림 쪽으로 / 반대쪽으로 닫는다 */
const FREE = deals((v) => v);
const SHUT = deals((v) => (v === 'tell' ? 'back' : 'tell'));
const end = (pick: P, old = 0): State => play(pick, 'end', old).g.state;
const s7 = (pick: P): State => play(pick, 'd7.report').g.state;
const ids = (pick: P, until: string = 'end'): string[] => play(pick, until).g.log.map(([id]) => id);
const today = (pick: P, until: string, old = 0): GameEvent[] => { const { events } = play(pick, until, old); return events.slice(events.map((e) => e.type).lastIndexOf('day')); };
const text = (e: GameEvent[]): string => e.flatMap((x) => (x.type === 'line' ? [x.line.text] : [])).join(' ');
const has = (e: GameEvent[], lines: readonly string[]): boolean => lines.every((l) => text(e).includes(l.replace(/^(> |[^:]{1,8}: )/, '')));
const came = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'enter' ? [x.id] : []));

describe('7일차 낮', () => {
  it('배터리가 1%인 업무폰으로 황보선과 한서진만 부를 수 있고, 문자를 마치면 폰이 꺼진다', () => {
    const s = play(ALL, 'd7.texting').g.state;
    expect([s.power, textable(s)]).toEqual([1, ['hwangbo', 'seojin']]);
    expect(play(ALL, 'hwangbo.greet').g.state.power).toBe(0);
    expect(ids(ALL).filter((id) => id === 'd7.texting')).toHaveLength(2); // 두 통을 보내면 저절로 넘어간다
    expect(has(today(ALL, 'hwangbo.greet'), STORY.power.off)).toBe(true);
  });
  it('충전기를 맡기면 폰이 켜지고 문자 목록이 거슬러 올라간다', () => {
    const e = today(ALL, 'jung.greet');
    expect(e.filter((x) => x.type === 'scroll')).toHaveLength(1);
    expect(has(e, dayDef('seojin').keep!.plug!.out)).toBe(true);
    expect(play(ALL, 'jung.greet').g.state).toMatchObject({ power: 10, drawer: ['nametag', 'charger'] });
  });
  it('금액: 셋이 795만, 목표는 630만. 못 채워도 넘어가는 손님은 없다', () => {
    const r = reportOf(s7(ALL));
    expect(r).toMatchObject({ daySum: 7_950_000, target: 6_300_000, missed: false, handover: false });
    expect(reportOf(play(ALL, 'd7.report', OLD).g.state)).toMatchObject({ missed: true, handover: false });
    expect(today({ ...ALL, 'd6.texting': 'finish' }, 'd7.report', OLD).some((e) => e.type === 'enter' && e.id === 'jung')).toBe(true);
  });
  it('정유나는 상자를 둘 다 마다하고, 단골 제안도 연락처도 없다', () => {
    expect(play(ALL, 'jung.close1').g.ask).toMatchObject({ options: [{ id: 'try' }, { id: 'red' }, { id: 'gold' }, { id: 'pay' }] });
    expect(ids({ ...ALL, 'jung.close': ['red', 'gold', 'pay'] }).filter((x) => x.startsWith('jung.close'))).toHaveLength(3);
    const s = s7(ALL);
    expect([s.vips.includes('jung'), s.contacts.includes('jung')]).toEqual([false, false]);
  });
});

describe('일요일 밤', () => {
  it('두 손님은 정해진 시각에 오고, 둔다는 고를 수 없다', () => {
    const e = today(ALL, 'd7.reply0444');
    expect(came(e).slice(-2)).toEqual(['tag', 'mirror']);
    expect(play(ALL, 'tag.greet').g.state.clock).toBe('03:20');
    expect(play(ALL, 'mirror.greet').g.state.clock).toBe('03:50');
    expect(play(ALL, 'tag.deal1').g.ask).toMatchObject({ options: [{ id: 'tell' }, { id: 'hide' }, { id: 'back' }, { id: 'hold', why: 'lastDay' }] });
  });
  it('숨겨 판 셋이 다시 오면 첫 손님만 안에서 받고, 나머지는 걸치고 온 모습 그대로 문밖에서 만난다', () => {
    const hid = { ...ALL, 'shades.deal': 'hide', 'sprout.deal': 'hide', 'echo.deal': 'hide' };
    expect(ids(hid).filter((x) => /^(shades|sprout|echo)\.(again|door)$/.test(x))).toEqual(['shades.again', 'sprout.door', 'echo.door']);
    expect(play(hid, 'sprout.door').g.state.visitor).toMatchObject({ look: 'sprout_again', outside: true });
    for (const a of ['tell', 'back'] as const) {
      const e = today({ ...hid, 'shades.again': a, 'sprout.door': a, 'echo.door': a }, 'd7.reply0444');
      expect(has(e, nightDef('shades').again![a])).toBe(true);
      for (const id of ['sprout', 'echo'] as const) expect(has(e, nightDef(id).again!.door![a]), `${id} ${a}`).toBe(true);
    }
  });
  it('이틀 밤을 미룬 물건은 일요일에 찾아오는 이가 없고 미수령이 된다', () => {
    const s = s7({ ...ALL, 'cats.deal': 'hold', 'd6.cats.deal': 'hold' });
    expect(s.deals.filter((d) => d.item === 'key').map((d) => d.day)).toEqual([5, 6]);
    expect(s.cards.find((c) => c.item === 'key')?.stamp).toBe('unclaimed');
  });
  it('수칙: 명찰 손님에게 쓸 자리를 물으면 16, 거울 앞에서 고개를 숙이지 않으면 12, 예산은 2', () => {
    const rules = (pick: P): number[] => s7({ ...ALL, ...pick }).violations.filter((v) => v.day === 7).map((v) => v.rule);
    expect(rules({})).toEqual([]);
    expect(rules({ 'tag.probe1': 'use' })).toEqual([16]);
    expect(rules({ 'mirror.greet': 'bright' })).toEqual([12]);
    expect(rules({ 'mirror.greet': 'direct', 'mirror.probe1': 'budget' })).toEqual([12, 2]);
  });
  it('거울의 금: 어기면 늘고, 카드를 읽어 주면 하나 아물고, 돌려보내면 남지 않는다', () => {
    const c = nightDef('mirror').crack!;
    const bad = { ...ALL, 'mirror.greet': 'bright', 'mirror.probe1': 'budget' };
    expect(play(bad, 'mirror.drawer1').g.state).toMatchObject({ cracks: 2, visitor: { look: 'mirror_crack' } });
    const after = (pick: P): GameEvent[] => today({ ...bad, ...pick }, 'd7.reply0444');
    expect(play({ ...bad, 'mirror.talk': 'read' }, 'mirror.deal1').g.state.cracks).toBe(1);
    expect(has(after({ 'mirror.talk': 'none', 'mirror.deal': 'tell' }), c.left)).toBe(true);
    expect(has(after({ 'mirror.talk': 'none', 'mirror.deal': 'back' }), c.gone)).toBe(true);
    const clean = today({ ...ALL, 'mirror.deal': 'tell' }, 'd7.reply0444');
    expect([has(clean, c.clear), has(clean, c.left)]).toEqual([true, false]);
  });
  it('내 서랍은 충전기를 돌려보낸 밤에만 열리고, 한서진이 충전기를 가져가 서랍에 남지 않는다', () => {
    const open = play(ALL, 'mine.drawer').g;
    expect(open.ask).toMatchObject({ kind: 'choice', options: [{ id: 'touch' }, { id: 'shut' }] });
    expect(open.state.drawer).not.toContain('charger');
    for (const d of ['tell', 'hide']) {
      expect(ids({ ...ALL, 'mirror.deal': d })).not.toContain('mine.drawer');
      expect(has(today({ ...ALL, 'mirror.deal': d }, 'd7.reply0444'), STORY.mine.shut)).toBe(true);
    }
    expect(end({ ...ALL, ...FREE, 'mine.drawer': 'shut' }).ending).toBe('A');
  });
});

describe('월요일 아침', () => {
  it('결말 A: 충전기를 돌려보내고 풀린 짝이 절반 이상', () => {
    const { g, events } = play({ ...ALL, ...FREE }, 'end');
    const s = g.state;
    expect([s.ending, s.stage, tally(s)]).toEqual(['A', 'monday', { pairs: 15, freed: 15, need: 8 }]);
    expect(has(events, [...STORY.monday.done, ...STORY.monday.flower, ...STORY.monday.A.lines])).toBe(true);
    expect(has(events, STORY.monday.still)).toBe(false);
    expect(codaOf(s)).toEqual({ rows: [], roster: STORY.monday.row.done, boxes: [] });
  });
  it('결말 A와 B2는 기준에서 딱 하나로 갈린다', () => {
    const only = (n: number): P => ({ ...ALL, ...FREE, ...Object.fromEntries(Object.entries(SHUT).filter(([k]) => k !== 'mirror.deal').slice(0, n)) });
    const a = end(only(7)), b = end(only(8));
    expect([tally(a).freed, a.ending]).toEqual([8, 'A']);
    expect([tally(b).freed, b.ending]).toEqual([7, 'B2']);
  });
  it('적어도 셋은 풀려야 하고, 다른 직원이 받은 미수령 물건도 접수한 짝으로 센다', () => {
    const few: P = { 'jin.addon': 'case', 'mirror.deal': 'back', 'tag.deal': 'tell' };
    const two = end({ ...few, 'baek.deal': 'tell', 'marsh.deal': 'tell' }, OLD);
    expect(two.cards.filter((c) => c.byStaff).map((c) => c.stamp)).toEqual(['unclaimed', 'unclaimed', 'unclaimed']);
    expect([tally(two), two.ending]).toEqual([{ pairs: 6, freed: 2, need: 3 }, 'B2']);
    expect(end({ ...few, 'baek.deal': 'tell', 'marsh.deal': 'back' }, OLD).ending).toBe('A');
  });
  it('돌려보내기만 하면 닿지 않고, 충전기만 돌려보내고 모두 말하고 팔면 딱 닿는다', () => {
    const same = (v: 'tell' | 'back'): P => ({ ...ALL, ...deals(() => v), 'mirror.deal': 'back' });
    expect([tally(end(same('back'))), end(same('back')).ending]).toEqual([{ pairs: 15, freed: 7, need: 8 }, 'B2']);
    expect([tally(end(same('tell'))), end(same('tell')).ending]).toEqual([{ pairs: 15, freed: 8, need: 8 }, 'A']);
  });
  it('결말 B1: 충전기를 돌려보내지 않으면 아무리 풀어도 남는다. 숨겨 판 물건은 상자로 돌아온다', () => {
    const { g, events } = play({ ...ALL, ...FREE, 'tag.deal': 'hide', 'mirror.deal': 'hide' }, 'end');
    expect(g.state.ending).toBe('B1');
    expect(has(events, [...STORY.monday.still, ...STORY.monday.bare, ...STORY.monday.B1.lines, ...STORY.monday.B1.last])).toBe(true);
    expect(codaOf(g.state)).toMatchObject({ roster: STORY.monday.row.still, boxes: ['nametag', 'charger'] });
  });
  it('결말 B2: 닫힌 짝이 마지막 화면에 한 줄씩 남는다', () => {
    const s = end({ ...ALL, ...SHUT, 'mirror.deal': 'back' });
    expect([s.ending, tally(s).freed, codaOf(s).rows.length]).toEqual(['B2', 0, 15]);
  });
  it('결말 C: 마지막 밤 정산에서 빠지면 문자가 사라지고 업무폰을 돌려준다', () => {
    const pick = { ...ALL, 'beyond.deal': 'hide', 'cylinder.deal': 'hide', 'd6.texting': ['yeom:private', 'finish'], 'shades.deal': 'hide', 'tag.deal': 'hide', 'mirror.deal': 'hide' };
    const { g, events } = play(pick, 'end', OLD);
    expect(g.state.blamed.slice(-2)).toEqual([6, 7]);
    expect([g.state.excludedOn, g.state.ending]).toEqual([7, 'C']);
    expect(has(events, [...STORY.excluded.after7, ...STORY.monday.C.lines])).toBe(true);
  });
  it('낮춘 목표에서도 큰 물건을 이틀 이어 숨겨 팔면 결말 C에 닿는다', () => {
    // 4일차 밤에 망토, 5일차 밤에 코트와 시계를 숨겨 판다: 5·6일차에 반품이 이어진다
    const s = end({ ...ALL, 'd3.texting': ['oh:arrival', 'finish'], 'd5.texting': ['yoon:private', 'park:greeting', 'lee:greeting', 'finish'], 'd6.texting': 'finish', 'actor.deal': 'hide', 'rain.deal': 'hide', 'faceless.deal': 'hide', 'corner.deal': 'hide' });
    expect([s.blamed.slice(-2), s.excludedOn, s.ending]).toEqual([[5, 6], 6, 'C']);
  });
  it('일찍 빠진 뒤에는 폰도 새벽도 없이 낮만 지나가고, 맡은 물건은 서랍에 남는다', () => {
    const pick: P = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'marsh.deal': 'hide', 'heosu.deal': 'hide', 'd3.texting': ['oh:arrival', 'yoon:private', 'finish'], 'oh.small': 'case', 'yoon.small': 'cloth' };
    const { g, events } = play(pick, 'end', OLD);
    const s = g.state;
    expect([s.excludedOn, s.ending, s.power]).toEqual([3, 'C', null]);
    expect(s.deals.some((d) => d.day > 3) || s.messages.some((m) => m.day > 3)).toBe(false);
    expect(events.some((e) => e.type === 'scroll')).toBe(false);
    expect(s.drawer).toEqual(expect.arrayContaining(['nametag', 'charger']));
    expect(s.sales.filter((x) => x.day === 7).length).toBeGreaterThan(0);
  });
  it('월요일 화면 어디서 이어해도 같은 결말로 간다', () => {
    const { g } = play({ ...ALL, ...FREE }, 'end');
    for (let n = g.log.findIndex(([id]) => id === 'd7.report'); n <= g.log.length; n++) {
      const r = Session.resume({ ...g.save(), log: g.log.slice(0, n) });
      while (r.ask && r.ask.kind !== 'end') r.answer('ok');
      expect(r.state.ending).toBe('A');
      expect(endingOf(r.state)).toBe('A');
      expect(total(r.state)).toBe(total(g.state));
    }
  });
});
