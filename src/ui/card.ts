import { keptDef, personName } from '../core/data';
import type { KeptCard, KeptId } from '../core/types';
import { el, t } from './dom';

export const itemUrl = (id: string): string => `art/items/${id}.png`;

/** 물건 그림. 칸(정사각) 안에 정수 배로 들어간다 */
export function itemImg(id: string, cls = 'icon'): HTMLImageElement {
  const i = el('img', cls);
  i.src = itemUrl(id);
  i.alt = '';
  return i;
}

/** 접수 카드: 물건 · 누가 · 누구에게 · 왜. 못 들은 칸은 비어 있다. 다른 직원이 쓴 카드에는 누가와 물건뿐이다. 단서는 '왜' 칸에 한 줄 더 */
export function keptCardEl(c: KeptCard, o: { stamp?: boolean; icon?: boolean } = {}): HTMLElement {
  const box = el('div', 'kept-card');
  box.dataset.item = c.item;
  const head = el('div', 'kept-card__head');
  if (o.icon) head.append(itemImg(`kept_${c.item}`, 'kept-card__icon'));
  head.append(el('span', 'kept-card__what', c.byStaff ? t('card.byStaff') : c.what));
  box.append(head);
  if (c.byStaff) box.dataset.by = 'staff';
  const rows: [string, (string | null)[]][] = c.byStaff
    ? [['who', [personName(c.who)]], ['what', [c.what]]]
    : [['who', [personName(c.who)]], ['whom', [c.whom]], ['why', [c.why, c.clue]]];
  for (const [k, v] of rows) {
    const r = el('div', 'kept-card__row');
    r.append(el('span', 'kept-card__k', t(`card.${k}`)), el('span', 'kept-card__v', v.filter(Boolean).join(' · ')));
    box.append(r);
  }
  if (o.stamp) box.append(stampEl(c.stamp));
  return box;
}

export function stampEl(s: KeptCard['stamp']): HTMLElement {
  const x = el('span', 'kept-stamp', t(`card.stamp.${s}`));
  x.dataset.stamp = s;
  return x;
}

export const itemName = (id: KeptId): string => keptDef(id).name;
