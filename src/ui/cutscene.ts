import type { CutId } from '../core/types';
import META from '../render/cuts.json';
import { el } from './dom';

/** 컷씬 한 장의 크기(도트). 데스크톱에서는 장면과 같은 2배로 보인다 */
export const CUT_W = 208;
export const CUT_H = 117;
const CLOSE_MS = 120;

interface Cut { n: number; fps: number; /** again: 처음부터 다시, sway: 앞뒤로 오감, 없음: 끝 장에서 멈춤 */ loop?: string }
const CUTS = META as Record<string, Cut>;

/** k번째 박자에 보일 장 */
export function frameAt(c: Cut, k: number): number {
  if (k < c.n) return k;
  if (c.loop === 'again') return k % c.n;
  if (c.loop === 'sway') { const p = Math.max(1, c.n * 2 - 2); const i = k % p; return i < c.n ? i : p - i; }
  return c.n - 1;
}

/**
 * 컷씬 창: 물건을 건네고 끼고 놓는 순간에 장면 위로 뜨는 작은 창.
 * 대사창은 그대로 아래에 있고, 창이 떠 있어도 대사는 평소처럼 넘어간다.
 */
export class Cutscene {
  readonly root = el('div', 'cut');
  private readonly canvas = el('canvas', 'cut__art');
  private readonly g: CanvasRenderingContext2D | null;
  private readonly sheets = new Map<string, HTMLImageElement>();
  private id: CutId | null = null;
  private timer = 0;

  constructor(private readonly host: HTMLElement, private readonly reduced: boolean) {
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true'); // 같은 내용을 아래 지문이 읽어 준다
    this.canvas.width = CUT_W;
    this.canvas.height = CUT_H;
    this.g = this.canvas.getContext('2d');
    const box = el('div', 'cut__frame');
    box.append(this.canvas);
    this.root.append(box);
    host.append(this.root);
  }

  /** 이어질 컷씬을 미리 받아 둔다 */
  preload(): void { for (const id of Object.keys(CUTS)) this.sheet(id); }

  private sheet(id: string): HTMLImageElement {
    let img = this.sheets.get(id);
    if (!img) {
      img = new Image();
      img.src = `art/cuts/${id}.png`;
      img.onerror = () => this.sheets.delete(id);
      this.sheets.set(id, img);
    }
    return img;
  }

  show(id: CutId | null): void {
    if (id === this.id) return;
    this.id = id;
    window.clearTimeout(this.timer);
    if (!id) { this.close(); return; }
    const img = this.sheet(id);
    const open = (): void => { if (this.id === id) this.play(id, img); };
    if (img.complete && img.naturalWidth > 0) open(); else img.addEventListener('load', open, { once: true });
  }

  private close(): void {
    if (this.root.hidden) return;
    this.root.classList.add('is-closing');
    this.timer = window.setTimeout(() => { this.root.hidden = true; this.root.classList.remove('is-closing'); }, this.reduced ? 0 : CLOSE_MS);
  }

  private play(id: CutId, img: HTMLImageElement): void {
    const c = CUTS[id];
    if (!c) return;
    this.fit();
    this.root.classList.remove('is-closing');
    this.root.hidden = false;
    let k = this.reduced && !c.loop ? c.n - 1 : 0;
    const draw = (): void => {
      this.g?.drawImage(img, 0, frameAt(c, k) * CUT_H, CUT_W, CUT_H, 0, 0, CUT_W, CUT_H);
      k++;
      if (this.reduced || (!c.loop && k >= c.n)) return;
      this.timer = window.setTimeout(draw, 1000 / c.fps);
    };
    draw();
  }

  /** 도트 하나가 화면 픽셀 정수 배가 되게 맞춘다 (모바일은 장면 폭 안에서 가장 크게) */
  private fit(): void {
    const dpr = window.devicePixelRatio || 1;
    const room = Math.min(this.host.clientWidth - 24, ((this.host.clientHeight - 24) * CUT_W) / CUT_H);
    const mobile = document.documentElement.dataset.layout === 'mobile';
    const w = mobile ? (Math.max(1, Math.floor((room * dpr) / CUT_W)) * CUT_W) / dpr : CUT_W * 2;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${(w * CUT_H) / CUT_W}px`;
  }
}
