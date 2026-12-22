import { keptDef, personName } from './data';
import type { KeptCard, State } from './types';

export const daySales = (s: State): number => s.sales.reduce((n, x) => n + x.amount, 0);
export const nightSales = (s: State): number => s.nightSales.reduce((n, x) => n + x.amount, 0);
/** 지금 실적: 낮 판매 + 밤에 정가로 판 것 − 반품 */
export const total = (s: State): number =>
  daySales(s) + nightSales(s) - s.returned.reduce((n, id) => n + (s.nightSales.find((x) => x.item === id)?.amount ?? 0), 0);

export interface Report {
  sales: { name: string; amount: number }[];
  daySum: number;
  target: number;
  night: { card: KeptCard; name: string; kind: 'tell' | 'hide' | 'back'; amount: number; comp: number }[];
  sum: number;
  missed: boolean;
  manner: number;
  violations: number;
  calm: number;
}
export function reportOf(s: State): Report {
  const people = [...new Set(s.sales.map((x) => x.who))];
  return {
    sales: people.map((id) => ({ name: personName(id), amount: s.sales.filter((x) => x.who === id).reduce((n, x) => n + x.amount, 0) })),
    daySum: daySales(s),
    target: s.target,
    night: s.cards.flatMap((card) => {
      const kind = s.outcomes[card.item];
      const k = keptDef(card.item);
      return kind ? [{ card, name: k.name, kind, amount: kind === 'hide' ? k.price : 0, comp: kind === 'tell' ? k.comp : 0 }] : [];
    }),
    sum: daySales(s) + nightSales(s),
    missed: daySales(s) + nightSales(s) < s.target,
    manner: s.mannerSlips.length,
    violations: s.violations.length,
    calm: s.calm,
  };
}
