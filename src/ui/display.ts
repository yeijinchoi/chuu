import { PRODUCTS, keptDef } from '../core/data';
import type { Category, KeptCard, KeptId, Product, Shift } from '../core/types';
import { itemImg, keptCardEl } from './card';
import { button, el, t } from './dom';

const CATS: Category[] = ['bag', 'apparel', 'jewelry'];
const SLOTS = 7;
/** 서랍이 이만큼 차면 접수 카드를 나란히 둘 자리가 없다: 물건 칸과 펼친 카드 한 장으로 바꾼다 */
const TRAY = 3;

export const shortWon = (n: number): string => `₩${(Math.round(n / 10000) / 100).toString()}M`;
const fullWon = (n: number): string => `₩${n.toLocaleString('en-US')}`;

/**
 * 진열 프레임. 낮에는 카탈로그, 제안 단계에선 상품 카드. 새벽에는 같은 자리가 보관함 서랍이 된다:
 * 물건과 접수 카드를 나란히 놓고, 제안 단계에서는 그중 하나를 고른다.
 */
export class DisplayPanel {
  private shift: Shift = 'afternoon';
  private cat: Category = 'bag';
  private offers: { products: Product[]; onPick: (id: string) => void } | null = null;
  /** gone: 오늘 반품돼 밤손님이 걸치고 오는 물건. 서랍의 그 칸은 비어 있다 */
  private drawer: { cards: KeptCard[]; items: KeptId[]; gone: KeptId[]; onPick: ((id: string) => void) | null } = { cards: [], items: [], gone: [], onPick: null };
  private cards: HTMLButtonElement[] = [];

  constructor(private readonly root: HTMLElement) {
    this.render();
  }

  setShift(s: Shift): void { this.shift = s; this.render(); }

  /** 평소 모습으로. 새벽이면 서랍에 든 물건을 보여 주기만 한다 */
  showCatalog(): void { this.offers = null; this.drawer.onPick = null; this.render(); }
  showOffers(ids: string[], onPick: (id: string) => void): void {
    this.offers = { products: ids.map((id) => PRODUCTS.find((p) => p.id === id) as Product), onPick };
    this.render();
    this.cards[0]?.focus({ preventScroll: true });
  }
  setDrawer(cards: KeptCard[], items: KeptId[], gone: KeptId[]): void { this.drawer = { cards, items, gone, onPick: this.drawer.onPick }; if (this.shift === 'dawn') this.render(); }
  showDrawer(cards: KeptCard[], items: KeptId[], onPick: (id: string) => void): void {
    this.drawer = { cards, items, gone: this.drawer.gone, onPick };
    this.render();
    this.cards[0]?.focus({ preventScroll: true });
  }
  get proposing(): boolean { return this.offers !== null || this.drawer.onPick !== null; }
  /** 숫자 키 */
  pick(n: number): boolean {
    const b = this.cards[n - 1];
    if (!b) return false;
    b.click();
    return true;
  }

  private render(): void {
    const r = this.root;
    this.cards = [];
    r.replaceChildren();
    r.dataset.mode = this.proposing ? 'offers' : 'catalog';
    const side = el('div', 'display__side');
    const body = el('div', 'display__body');
    if (this.offers) this.renderOffers(side, body, this.offers);
    else if (this.shift === 'dawn') this.renderDrawer(side, body);
    else this.renderCatalog(side, body);
    r.append(side, body, el('div', 'display__title', `${t('display.title')} ✦ ${t(`display.shift.${this.shift}`)}`));
  }

  private renderOffers(side: HTMLElement, body: HTMLElement, o: { products: Product[]; onPick: (id: string) => void }): void {
    side.append(el('div', 'display__label', t('display.proposeLabel')), el('div', 'display__hint', t('display.proposeHint')));
    body.dataset.count = String(o.products.length);
    o.products.forEach((p, i) => {
      const b = el('button', 'card');
      b.type = 'button';
      b.title = p.name;
      const text = el('div', 'card__text');
      text.append(el('span', 'card__name', p.name));
      const meta = el('div', 'card__meta');
      const chip = el('span', 'chip');
      chip.dataset.color = p.color;
      meta.append(chip, el('span', 'card__color', `${t(`display.colors.${p.color}`)}${o.products.length > 3 ? '' : ` · ${p.kind}`}`));
      const price = el('div', 'price');
      price.append(el('span', 'price__value', fullWon(p.price)));
      text.append(meta, price);
      b.append(itemImg(p.id), text, el('span', 'card__key', `[${i + 1}]`));
      b.addEventListener('click', () => o.onPick(p.id));
      body.append(b);
      this.cards.push(b);
    });
  }

  private renderCatalog(side: HTMLElement, body: HTMLElement): void {
    for (const c of CATS) {
      const tab = button('dept-tab', t(`display.tabs.${c}`), () => { this.cat = c; this.render(); this.root.querySelector<HTMLElement>('.dept-tab[aria-selected="true"]')?.focus(); });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(c === this.cat));
      side.append(tab);
    }
    const items = PRODUCTS.filter((p) => p.category === this.cat);
    for (let i = 0; i < SLOTS; i++) {
      const p = items[i];
      const slot = el('div', p ? 'slot' : 'slot slot--empty');
      if (p) {
        slot.title = p.name;
        slot.append(itemImg(p.id), el('span', 'slot__name', p.name), el('span', 'slot__price', shortWon(p.price)));
      }
      body.append(slot);
    }
  }

  /** 보관함 서랍: 물건 옆에 접수 카드 */
  private renderDrawer(side: HTMLElement, body: HTMLElement): void {
    const { cards, items, gone, onPick } = this.drawer;
    side.append(el('div', 'display__label', t('display.drawer')), el('div', 'display__hint', t(onPick ? 'display.drawerHint' : 'display.drawerView')));
    body.classList.add('drawer');
    if (items.length + gone.length >= TRAY && document.documentElement.dataset.layout !== 'mobile') { this.renderTray(body); return; }
    if (items.length + gone.length === 0) body.append(el('div', 'empty drawer__empty', t('display.drawerEmpty')));
    for (const id of items) {
      const card = cards.find((c) => c.item === id);
      if (!card) continue;
      const b = el(onPick ? 'button' : 'div', 'card drawer__item');
      if (b instanceof HTMLButtonElement) {
        b.type = 'button';
        b.setAttribute('aria-label', keptDef(id).name);
        b.addEventListener('click', () => onPick?.(id));
        this.cards.push(b);
      }
      b.append(itemImg(`kept_${id}`), keptCardEl(card));
      if (onPick) b.append(el('span', 'card__key', `[${this.cards.length}]`));
      body.append(b);
    }
    for (const id of gone) {
      const b = el('div', 'drawer__gone');
      b.append(el('span', 'drawer__hole', t('display.drawerGone')), el('span', 'drawer__gone-name', keptDef(id).name));
      body.append(b);
    }
    if (onPick && items.length === 1) {
      const n = button('card drawer__none', '', () => onPick('none'));
      this.cards.push(n);
      n.append(el('span', 'card__name', t('display.drawerNone')), el('span', 'card__key', `[${this.cards.length}]`));
      body.append(n);
    }
  }

  /** 물건이 많은 서랍: 왼쪽에 물건 칸, 오른쪽에 짚은 물건의 접수 카드. 손으로 누를 때는 한 번에 카드를 보고 한 번 더 눌러 고른다 */
  private renderTray(body: HTMLElement): void {
    const { cards, items, gone, onPick } = this.drawer;
    body.classList.add('drawer--tray');
    const open = el('div', 'drawer__open');
    open.setAttribute('aria-live', 'polite');
    let now = -1;
    const show = (i: number): void => {
      const card = cards.find((c) => c.item === items[i]);
      if (i === now || !card) return;
      now = i;
      this.cards.forEach((c, k) => { c.dataset.on = String(k === i); });
      open.replaceChildren(keptCardEl(card));
    };
    items.forEach((id, i) => {
      const b = button('card drawer__cell', '', () => {
        if (b.dataset.peek === '1') { b.dataset.peek = ''; return; }
        if (onPick) onPick(id); else show(i);
      });
      b.setAttribute('aria-label', keptDef(id).name);
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(i); });
      b.addEventListener('pointerdown', (e) => { b.dataset.peek = e.pointerType !== 'mouse' && now !== i ? '1' : ''; show(i); });
      b.addEventListener('focus', () => show(i));
      b.append(itemImg(`kept_${id}`), ...(onPick ? [el('span', 'card__key', `[${i + 1}]`)] : []));
      this.cards.push(b);
      body.append(b);
    });
    if (gone.length > 0) {
      const b = el('div', 'drawer__gone');
      b.append(el('span', 'drawer__hole', t('display.drawerGone')), ...gone.map((id) => el('span', 'drawer__gone-name', keptDef(id).name)));
      body.append(b);
    }
    body.append(open);
    show(0);
  }
}
