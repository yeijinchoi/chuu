import { total } from '../core/results';
import type { State } from '../core/types';
import { el, t, won } from './dom';

/** 평정심 배터리 10칸. 30% 이하면 wine(low). hit != 0이면 방금 깎인 것: 칸이 깜빡이고 변화량이 뜬다. */
export function batteryEl(calm: number, hit = 0): HTMLElement {
  const bat = el('span', hit !== 0 ? 'battery battery--hit' : 'battery');
  bat.setAttribute('role', 'img');
  bat.setAttribute('aria-label', `${t('phone.battery')} ${calm}`);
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

export function fillMobileStatus(root: HTMLElement, s: Readonly<State>, hit = 0): void {
  root.replaceChildren(
    el('span', 'm-status__day num', `${t('hud.day')} ${s.day}`),
    el('span', 'm-status__clock num', s.clock),
    el('span', `m-status__money num${isShort(s) ? ' is-short' : ''}`, won(total(s))),
    el('span', 'm-status__regs', s.target > 0 ? `${t('hud.target')} ${man(s.target)}` : ''),
    batteryEl(s.calm, hit),
  );
}
