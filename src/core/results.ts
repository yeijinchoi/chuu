import { keptDef, personName } from './data';
import type { Deal, KeptCard, State } from './types';

const sum = (list: readonly { day: number; amount: number }[], day: number): number => list.reduce((n, x) => n + (x.day === day ? x.amount : 0), 0);
/** 그날 낮에 판 값 */
export const daySales = (s: State, day = s.day): number => sum(s.sales, day);
/** 그날 실적: 낮 판매 + 밤에 정가로 판 것 − 그날 돌아온 반품 */
export const total = (s: State, day = s.day): number => sum(s.sales, day) + sum(s.deals, day) - sum(s.returned, day);

export interface Report {
  sales: { name: string; amount: number }[];
  daySum: number;
  /** 오늘 돌아온 물건 */
  returns: { name: string; amount: number }[];
  target: number;
  night: { card: KeptCard; name: string; kind: Deal['kind']; amount: number; comp: number }[];
  sum: number;
  missed: boolean;
  /** 못 채운 만큼 다음 날 손님을 넘긴다. 첫 반품 때문에 모자란 날은 한 번 봐준다 */
  handover: boolean;
  /** 오늘 돌아온 반품만 아니었으면 목표를 채웠다 */
  blamed: boolean;
  manner: number;
  violations: number;
  calm: number;
}
/** 오늘의 정산서 */
export function reportOf(s: State): Report {
  const today = <T extends { day: number }>(list: readonly T[]): T[] => list.filter((x) => x.day === s.day);
  const sales = today(s.sales);
  const returned = today(s.returned);
  const back = returned.reduce((n, x) => n + x.amount, 0);
  const t = total(s);
  const missed = t < s.target;
  const blamed = missed && back > 0 && t + back >= s.target;
  const forgiven = blamed && s.returned[0]?.day === s.day;
  return {
    sales: [...new Set(sales.map((x) => x.who))].map((id) => ({ name: personName(id), amount: sales.filter((x) => x.who === id).reduce((n, x) => n + x.amount, 0) })),
    daySum: daySales(s),
    returns: returned.map((x) => ({ name: keptDef(x.item).name, amount: x.amount })),
    target: s.target,
    night: today(s.deals).map((d) => ({ card: s.cards.find((c) => c.item === d.item) as KeptCard, name: keptDef(d.item).name, kind: d.kind, amount: d.amount, comp: d.comp })),
    sum: t,
    missed,
    handover: missed && !forgiven && s.day !== 6, // 7일차의 마지막 낮손님은 다른 직원에게 넘어가지 않는다
    blamed,
    manner: today(s.mannerSlips).length,
    violations: today(s.violations).length,
    calm: s.calm,
  };
}
