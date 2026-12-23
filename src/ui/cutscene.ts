import type { CutId } from '../core/types';
import META from '../render/cuts.json';
import { type Mood, PALETTE, type PaletteKey, cutKey } from '../render/palette';
import { el } from './dom';

/** 컷씬 한 장의 크기(도트). 데스크톱에서는 장면과 같은 2배로 보인다 */
export const CUT_W = 208;
export const CUT_H = 117;
const CLOSE_MS = 120;

interface Cut { n: number; fps: number; /** again: 처음부터 다시, sway: 앞뒤로 오감, 없음: 끝 장에서 멈춤 */ loop?: string; /** 움직임 줄이기에서 보일 장. 없으면 끝 장 */ still?: number }
const CUTS = META as Record<string, Cut>;

/** k번째 박자에 보일 장 */
export function frameAt(c: Cut, k: number): number {
  if (k < c.n) return k;
  if (c.loop === 'again') return k % c.n;
  if (c.loop === 'sway') { const p = Math.max(1, c.n * 2 - 2); const i = k % p; return i < c.n ? i : p - i; }
  return c.n - 1;
}

const rgb = (k: PaletteKey): number => parseInt(PALETTE[k].slice(1), 16);

/** 시트를 그 순간의 스탠딩과 같은 톤으로 바꾼다. 시트에는 팔레트 색만 있다 */
function tint(img: HTMLImageElement, mood: Mood, gray: boolean): CanvasImageSource {
  const swap = new Map<number, number>();
  for (const k of Object.keys(PALETTE) as PaletteKey[]) { const to = cutKey(k, mood, gray); if (to !== k) swap.set(rgb(k), rgb(to)); }
  if (!swap.size) return img;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return img;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, cv.width, cv.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const to = swap.get(((px[i] ?? 0) << 16) | ((px[i + 1] ?? 0) << 8) | (px[i + 2] ?? 0));
    if (to === undefined) continue;
    px[i] = to >> 16; px[i + 1] = (to >> 8) & 255; px[i + 2] = to & 255;
  }
  g.putImageData(data, 0, 0);
  return cv;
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
  /** 그림 위에 얹는 글자 칸 (명단 줄, 서류의 이름) */
  private readonly over = el('div', 'cut__over');
  private timer = 0;

  constructor(private readonly host: HTMLElement, private readonly reduced: boolean) {
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true'); // 같은 내용을 아래 지문이 읽어 준다
    this.canvas.width = CUT_W;
    this.canvas.height = CUT_H;
    this.g = this.canvas.getContext('2d');
    const box = el('div', 'cut__frame');
    box.append(this.canvas, this.over);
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

  show(id: CutId | null, mood: Mood = 'calm', gray = false, inset: (() => HTMLElement | null) | null = null): void {
    if (id === this.id) return;
    this.id = id;
    window.clearTimeout(this.timer);
    if (!id) { this.close(); return; }
    const img = this.sheet(id);
    const open = (): void => { if (this.id !== id) return; const x = inset?.(); this.over.replaceChildren(...(x ? [x] : [])); this.play(id, tint(img, mood, gray)); };
    if (img.complete && img.naturalWidth > 0) open(); else img.addEventListener('load', open, { once: true });
  }

  private close(): void {
    if (this.root.hidden) return;
    this.root.classList.add('is-closing');
    this.timer = window.setTimeout(() => { this.root.hidden = true; this.root.classList.remove('is-closing'); }, this.reduced ? 0 : CLOSE_MS);
  }

  private play(id: CutId, img: CanvasImageSource): void {
    const c = CUTS[id];
    if (!c) return;
    this.fit();
    this.root.classList.remove('is-closing');
    this.root.hidden = false;
    let k = this.reduced && !c.loop ? (c.still ?? c.n - 1) : 0;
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
