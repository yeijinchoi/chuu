import { total } from '../core/results';
import type { State } from '../core/types';
import { el, t, won } from './dom';

/** 평정심 배터리 10칸 (power면 진짜 배터리). 30% 이하면 wine(low). delta가 있으면 방금 깎인 것: 칸이 깜빡이고 변화량이 뜬다. */
export function batteryEl(calm: number, delta = 0, power = false): HTMLElement {
  const hit = power ? 0 : delta; // 진짜 배터리를 보이는 일요일에는 평정심이 깎여도 티를 내지 않는다 (docs/RULES_NOW.md §5)
  const bat = el('span', hit !== 0 ? 'battery battery--hit' : 'battery');
  bat.setAttribute('role', 'img');
  bat.setAttribute('aria-label', power ? t('phone.powerLeft', { n: calm }) : `${t('phone.battery')} ${calm}`);
  const filled = Math.ceil(calm / 10);
  bat.dataset.level = calm >= 70 ? 'hi' : calm > 30 ? 'mid' : 'low';
  for (let i = 0; i < 10; i++) bat.append(el('i', i < filled ? 'cell cell--on' : 'cell'));
  if (hit !== 0) bat.append(el('b', 'battery__delta num', `${hit > 0 ? '+' : '−'}${Math.abs(hit)}`));
  return bat;
}

/** 목표를 만 단위로 */
export const man = (n: number): string => `${Math.round(n / 10000).toLocaleString('en-US')}만`;

/** 모바일 상단 정보 명판: DAY · 시각 · ₩ · 목표 · 배터리 (읽기 전용) */
/** 새벽인데 아직 오늘 목표에 모자라다 */
export const isShort = (s: Readonly<State>): boolean => s.shift === 'dawn' && total(s) < s.target;

/** 폰 배터리에 보일 값: 평소에는 평정심이고, 충전 단자가 문제인 일요일에는 진짜 배터리다. 토요일에는 한 칸 덜 찬 것으로 보인다 (평정심은 그대로) */
export const charge = (s: Readonly<State>): number => s.power ?? (s.day === 6 ? Math.max(0, s.calm - 10) : s.calm);
/** 업무폰을 돌려준 뒤다 */
export const phoneGone = (s: Readonly<State>): boolean => s.excludedOn !== null && s.day > s.excludedOn;
/** 폰 화면에서 볼 것이 없다: 꺼졌거나 돌려줬다 */
export const phoneDark = (s: Readonly<State>): boolean => s.power === 0 || phoneGone(s);

export function fillMobileStatus(root: HTMLElement, s: Readonly<State>, hit = 0): void {
  root.classList.toggle('is-dark', phoneDark(s)); // 폰이 꺼져 있으면 배터리 칸은 비운다
  root.replaceChildren(
    el('span', 'm-status__day num', `${t('hud.day')} ${s.day}`),
    el('span', 'm-status__clock num', s.clock),
    el('span', `m-status__money num${isShort(s) ? ' is-short' : ''}`, won(total(s))),
    el('span', 'm-status__regs', s.target > 0 ? `${t('hud.target')} ${man(s.target)}` : ''),
    ...(s.power !== null ? [el('span', 'm-status__power', t('phone.powerLeft', { n: s.power }))] : []),
    batteryEl(charge(s), hit, s.power !== null),
  );
}
