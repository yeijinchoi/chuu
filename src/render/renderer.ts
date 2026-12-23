import { DRAIN_LIGHT, DRAIN_RIBBON, PALETTE, buildLut, type Mood, type PaletteKey } from './palette';
import { Layer, toImageData } from './pixel';
import {
  W, H, APPARITION_ART, APPARITION_SPOTS, DEFAULT_LAYOUT, DOOR_GLASS, DOOR_GLASS_LEFT, apparitionAnim, apparitionDuration, apparitionSpots, bakeScene, drawApparition, drawChandelier, drawMannequinHeadOverlay, drawSceneCue, drawSilhouette, mannequinSlots,
  type Apparition, type SceneBake, type SceneCueView, type SceneLayout, type Shift,
} from './scene';
import { drawCustomer, type SpriteDef } from './customerSprite';
import { createFlicker, scanlines, type Flicker } from './effects';
import { createLoop, type Loop } from './loop';
import { clearSpriteCache, loadArt, neonFrame, spriteFor, type CustomerSprite } from './sprites';

export interface CounterView { mark: { kind: 'frost' | 'wet'; level: number } | null; /** 문 유리의 김: 입김 하나 · 유리 전체 · 한쪽 모서리 */ breath: 'none' | 'breath' | 'full' | 'corner' }
const NONE: ReadonlySet<PaletteKey> = new Set();
/** 카운터 위 자리 (화면 캔버스 640×360 기준): 물건은 손님 오른쪽, 자국은 카운터 앞 모서리를 따라 */
const MARK_Y = 268;

/** 오프스크린 320×180 버퍼에 그린 뒤 화면 캔버스로 복사한다. 정적 배경은 교대·mood별로 한 번만 굽는다. */
/** 유리 한 짝을 덮는 입김의 자리. 아래로 갈수록 성기게 놓아 유리가 조금 비친다 */
const FOG: readonly (readonly [number, number])[] = [
  [-8, -9], [4, -11], [16, -8], [-3, -2], [9, 1], [19, 4], [-9, 8], [2, 10], [13, 13], [-5, 19], [7, 21], [18, 22],
  [-10, 30], [1, 32], [12, 31], [-4, 42], [8, 43], [19, 41], [-9, 53], [3, 55], [14, 52], [-4, 66], [10, 65], [20, 63], [0, 78], [15, 76],
];

export class Renderer {
  shift: Shift = 'afternoon';
  mood: Mood = 'calm';
  customer: SpriteDef | null = null;
  reduced: boolean;
  scan = false;
  /** 컨셉 아트에서 오린 손님 스프라이트. 있으면 코드 도트 대신 쓴다. */
  sprites = new Map<string, CustomerSprite>();

  private t = 0;
  private acc = 0;
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private bakes = new Map<Shift, SceneBake>();
  /**
   * 굽힌 정적 레이어는 캔버스가 아니라 픽셀(ImageData)로 들고 있다가 매 장마다 다시 찍는다.
   * 아이패드 사파리는 탭이 뒤로 가면 화면에 붙지 않은 캔버스의 내용을 지워 버려서,
   * 한 번 그려 두고 재사용하던 배경·카운터가 검게 비는 일이 있었다.
   */
  private baked = new Map<string, ImageData>();
  private frontCv!: HTMLCanvasElement;
  private frontCx!: CanvasRenderingContext2D;
  private luts = new Map<string, Uint8Array>();
  private mid = new Layer(W, H);
  private top = new Layer(W, H);
  private midCv: HTMLCanvasElement;
  private topCv: HTMLCanvasElement;
  private midImg: ImageData;
  private topImg: ImageData;
  private flicker: Flicker;
  private loop: Loop | null = null;

  constructor(reduced: boolean) {
    this.reduced = reduced;
    this.flicker = createFlicker(reduced);
    this.buffer = this.canvas();
    this.bctx = this.ctx2d(this.buffer);
    this.midCv = this.canvas();
    this.topCv = this.canvas();
    this.midImg = this.ctx2d(this.midCv).createImageData(W, H);
    this.topImg = this.ctx2d(this.topCv).createImageData(W, H);
    this.frontCv = this.canvas();
    this.frontCx = this.ctx2d(this.frontCv);
    // 탭이 다시 보이면 화면 밖 캔버스로 만든 캐시(디더·분위기 색 스프라이트)를 버리고 새로 만든다
    const refresh = (): void => { if (document.visibilityState === 'visible') this.invalidate(); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
  }

  /** 화면 밖 캔버스 캐시를 모두 버린다 (사파리가 지웠을 수 있다). 다음 장에서 다시 만든다 */
  invalidate(): void {
    this.ditherCache.clear();
    clearSpriteCache();
    this.acc = 1;
  }

  private canvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  }
  private ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
    const x = c.getContext('2d');
    if (!x) throw new Error('Canvas 2D unavailable');
    x.imageSmoothingEnabled = false;
    return x;
  }

  /** 04:44 문 유리의 실루엣: 현재 짙기, 목표 짙기, 변화 속도(초당) */
  private sil = { level: 0, target: 0, rate: 0, palm: false };
  /** 목표 짙기(0~1)로 seconds초에 걸쳐 바꾼다. reduced-motion이면 즉시. */
  setSilhouette(target: number, seconds = 4, palm = false): void {
    const s = this.sil;
    s.target = target;
    s.palm = palm;
    if (this.reduced || seconds <= 0) { s.level = target; s.rate = 0; }
    else s.rate = Math.abs(target - s.level) / seconds;
    this.acc = 1;
  }
  /** 4일차부터 04:44에 비치는 것은 단발 실루엣이 아니라 다른 얼굴이다 */
  private otherFace: string | null = null;
  setOtherFace(art: string | null): void { this.otherFace = art; this.acc = 1; }
  /** 휴대폰 빛을 받던 얼굴에서 빛이 꺼진다 (6일차). 빛이 없는 얼굴이면 그대로 둔다 */
  dimOtherFace(): void { if (this.otherFace && this.art.has(`${this.otherFace}_dark`)) this.setOtherFace(`${this.otherFace}_dark`); }
  get silhouetteLevel(): number { return this.sil.level; }

  setShift(s: Shift): void { this.shift = s; }

  // ───── 이야기에 따라 바뀌는 배경
  private layout: SceneLayout = DEFAULT_LAYOUT;
  private finaleTurn = false;
  private cue: SceneCueView | null = null;
  /** 날짜·사건으로 바뀐 배경(마네킹 배치, 회색이 된 장밋빛). 바뀌면 배경을 다시 굽는다 */
  setLayout(l: SceneLayout): void {
    if (l.day === this.layout.day && l.roseGray === this.layout.roseGray) return;
    this.layout = { ...l };
    this.bakes.clear();
    this.baked.clear();
    this.acc = 1;
  }
  /** 마지막 밤: 가장 왼쪽 단발 마네킹이 고개를 돌려 이쪽을 본다 */
  setFinaleTurn(on: boolean): void { this.finaleTurn = on; this.acc = 1; }
  /** 대사에 맞춘 잠깐의 연출 (null이면 없음) */
  setCue(c: SceneCueView | null): void { this.cue = c; this.acc = 1; }

  // ───── 새벽의 괴현상: 손님 시계(t)와 따로 흐르는 시계로, 분위기가 나쁠수록 자주
  private clock = 0;
  private app: { a: Apparition; start: number; dur: number } | null = null;
  private nextApp = 10;
  private lastApp = -1;
  private appGap(): number {
    const [lo, hi] = this.mood === 'calm' ? [16, 28] : this.mood === 'uneasy' ? [10, 18] : this.mood === 'dread' ? [6, 12] : [4, 8];
    return lo + Math.random() * (hi - lo);
  }
  /** 확인용(?test=1): 괴현상 하나를 바로 띄운다. 길이를 주지 않으면 계속 떠 있다 */
  debugApparition(kind: string, seconds = 999): void {
    const a = APPARITION_SPOTS.find((x) => x.kind === kind);
    if (!a) return;
    this.app = { a, start: this.clock, dur: seconds };
    this.acc = 1;
  }

  private tickApparition(): void {
    if (this.shift !== 'dawn') { this.app = null; this.nextApp = this.clock + this.appGap(); return; }
    if (this.app && this.clock > this.app.start + this.app.dur) {
      this.app = null;
      this.nextApp = this.clock + this.appGap();
      this.acc = 1;
    }
    if (!this.app && this.clock >= this.nextApp) {
      const tier = this.mood === 'calm' ? 0 : this.mood === 'uneasy' ? 1 : this.mood === 'dread' ? 2 : 3;
      const spots = apparitionSpots(this.layout.day, tier);
      let i = Math.floor(Math.random() * spots.length);
      if (i === this.lastApp) i = (i + 1) % spots.length; // 같은 것이 연달아 나오지 않게
      this.lastApp = i;
      const a = spots[i] as Apparition;
      this.app = { a, start: this.clock, dur: apparitionDuration(a) };
      this.acc = 1;
    }
  }
  setMood(m: Mood): void { this.mood = m; }
  setCustomer(c: SpriteDef | null): void { this.customer = c; this.t = 0; this.acc = 1; this.nextBlink = 1.5; }
  setSprites(s: Map<string, CustomerSprite>): void { this.sprites = s; this.acc = 1; }
  private art = new Map<string, CustomerSprite>();
  /** 새벽 괴현상 그림 */
  setApparitionArt(a: Map<string, CustomerSprite>): void { this.art = a; }
  private artFor(kind: string): CustomerSprite | undefined {
    const ref = APPARITION_ART[kind as keyof typeof APPARITION_ART];
    return ref ? this.art.get(ref.art) : undefined;
  }
  /** 체커 무늬로 스미기: level 0~4 (2×2 순서 디더). 반투명을 쓰지 않아 팔레트 밖 중간색이 생기지 않는다 */
  private ditherCache = new Map<string, HTMLCanvasElement>();
  private dithered(key: string, src: CanvasImageSource, w: number, h: number, level: number): CanvasImageSource {
    if (level >= 4) return src;
    const ck = `${key}|${level}`;
    const hit = this.ditherCache.get(ck);
    if (hit) return hit;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const cx = cv.getContext('2d');
    if (!cx) return src;
    cx.drawImage(src, 0, 0);
    const d = cx.getImageData(0, 0, w, h);
    const bayer = [0, 2, 3, 1];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if ((bayer[(y % 2) * 2 + (x % 2)] as number) >= level) d.data[(y * w + x) * 4 + 3] = 0;
    }
    cx.putImageData(d, 0, 0);
    this.ditherCache.set(ck, cv);
    return cv;
  }

  /** 그림 괴현상: 장면 버퍼를 깐 뒤, 손님보다 먼저(뒤에) 그린다. 움직임은 scene.apparitionAnim이 정한다 */
  private drawApparitionArt(target: CanvasRenderingContext2D, k: number): void {
    const app = this.app;
    if (!app) return;
    const sp = this.artFor(app.a.kind);
    const ref = APPARITION_ART[app.a.kind];
    if (!sp || !ref) return;
    const tt = this.clock - app.start;
    const an = apparitionAnim(app.a.kind, tt, app.dur, this.reduced);
    const key = `app:${ref.art}|${this.mood}`;
    const img = this.dithered(key, spriteFor(`app:${ref.art}`, sp, this.mood), sp.w, sp.h, an.dither);
    // 눈꺼풀: 감은 그림에서 잘라 온 덧그림을 같은 자리·같은 디더로 겹친다
    const lidArt = an.lid ? this.art.get(`${ref.art}.lid${an.lid}`) : undefined;
    const lidImg = lidArt ? this.dithered(`${key}|lid${an.lid}`, spriteFor(`app:${ref.art}.lid${an.lid}`, lidArt, this.mood), sp.w, sp.h, an.dither) : null;
    const doorGlass = app.a.kind === 'doorGapEyes';
    if (doorGlass && an.glass) {
      // 오른쪽 문짝 유리가 어둡게 꺼진다 (반쯤일 땐 체커)
      const g = DOOR_GLASS;
      target.fillStyle = PALETTE.ink;
      if (an.glass >= 1) target.fillRect(g.x * k, g.y * k, g.w * k, g.h * k);
      else for (let y = 0; y < g.h * k; y++) for (let x = 0; x < g.w * k; x++) if ((x + y) % 2 === 0) target.fillRect(g.x * k + x, g.y * k + y, 1, 1);
    }
    if (!an.show || an.dither <= 0) return;
    const place = (sx: number, flip = false): void => {
      const W2 = sp.w * an.sx, H2 = sp.h * an.sy;
      const ax = sx * k + an.dx, ay = app.a.y * k + an.dy;
      const X = ax - W2 / 2;
      const Y = ref.anchor === 'center' ? ay - H2 / 2 : ref.anchor === 'bottom' ? ay - H2 : ay;
      const [c0, c1, c2, c3] = an.clip;
      const srcX = Math.round(c0 * sp.w), srcY = Math.round(c1 * sp.h);
      const srcW = Math.max(1, Math.round((c2 - c0) * sp.w)), srcH = Math.max(1, Math.round((c3 - c1) * sp.h));
      const dx = Math.round(X + c0 * W2), dy = Math.round(Y + c1 * H2);
      const dw = Math.round(srcW * an.sx), dh = Math.round(srcH * an.sy);
      target.save();
      if (doorGlass) {
        const g = DOOR_GLASS;
        target.beginPath(); target.rect(g.x * k, g.y * k, g.w * k, g.h * k); target.clip();
      }
      if (flip) { target.translate(dx * 2 + dw, 0); target.scale(-1, 1); }
      target.drawImage(img, srcX, srcY, srcW, srcH, dx, dy, dw, dh);
      if (lidImg) target.drawImage(lidImg, srcX, srcY, srcW, srcH, dx, dy, dw, dh);
      target.restore();
    };
    if (app.a.kind === 'giantEyes') { place(app.a.x - 52); place(app.a.x + 52, true); }
    else place(app.a.x);
  }

  /** 문 왼쪽 유리에 스미는 다른 얼굴. 유리 밖으로는 나오지 않는다 */
  private drawOtherFace(g: CanvasRenderingContext2D): void {
    const kind = this.otherFace;
    const sp = kind ? this.art.get(kind) : undefined;
    const step = Math.round(this.sil.level * 4);
    if (!sp || step <= 0) return;
    const d = DOOR_GLASS_LEFT;
    g.save();
    g.beginPath(); g.rect(d.x * 2, d.y * 2, d.w * 2, d.h * 2); g.clip();
    g.drawImage(this.dithered(`app:${kind}|${this.mood}`, spriteFor(`app:${kind}`, sp, this.mood), sp.w, sp.h, step), Math.round(d.x * 2 + d.w - sp.w / 2), (d.y + d.h) * 2 - sp.h);
    g.restore();
  }

  // ───── 카운터 위의 자국
  private counter: CounterView = { mark: null, breath: 'none' };
  private counterArt = new Map<string, CustomerSprite | null>();
  /** 카운터에 번지는 서리·물(1~3단계), 문 유리의 입김 */
  setCounter(c: CounterView): void {
    this.counter = c;
    if (c.mark) for (let i = 1; i <= 3; i++) this.fetchArt(`marks/${c.mark.kind}${i}`);
    if (c.breath !== 'none') this.fetchArt('marks/breath');
  }
  private fetchArt(id: string): void {
    if (this.counterArt.has(id)) return;
    this.counterArt.set(id, null);
    void loadArt(`art/${id}.png`).then((sp) => { this.counterArt.set(id, sp); }).catch(() => { this.counterArt.delete(id); });
  }
  private drawCounter(g: CanvasRenderingContext2D): void {
    const c = this.counter;
    const art = (id: string): { sp: CustomerSprite; img: CanvasImageSource } | null => {
      const sp = this.counterArt.get(id);
      return sp ? { sp, img: spriteFor(id, sp, this.mood) } : null;
    };
    const m = c.mark && art(`marks/${c.mark.kind}${c.mark.level}`);
    if (m) g.drawImage(m.img, 320 - Math.round(m.sp.w / 2), MARK_Y - Math.round(m.sp.h / 2)); // 가운데에서 바깥으로 번진다
  }
  private drawBreath(g: CanvasRenderingContext2D): void {
    const how = this.counter.breath;
    const sp = how === 'none' ? null : this.counterArt.get('marks/breath');
    if (!sp) return;
    const img = spriteFor('marks/breath', sp, this.mood);
    for (const d of how === 'full' ? [DOOR_GLASS_LEFT, DOOR_GLASS] : [DOOR_GLASS]) {
      const x = d.x * 2, y = d.y * 2, w = d.w * 2, h = d.h * 2;
      g.save();
      g.beginPath(); g.rect(x, y, w, h);
      if (how === 'full' && d === DOOR_GLASS) g.rect(x + 4, y + 56, 4, 18); // 손잡이 자리는 비운다
      g.clip('evenodd');
      if (how === 'breath') g.drawImage(img, x + d.w - Math.round(sp.w / 2), y + 10);
      else if (how === 'corner') g.drawImage(img, x + w - Math.round(sp.w * 0.7), y - Math.round(sp.h * 0.2));
      else {
        g.globalCompositeOperation = 'lighten'; // 밝은 쪽만 남겨서 입김 자국의 테두리가 겹쳐 보이지 않게 한다
        for (const [dx, dy] of FOG) g.drawImage(img, x + (d === DOOR_GLASS ? w - sp.w - dx : dx), y + dy);
      }
      g.restore();
    }
  }

  /** 라이브2D 느낌의 대기 동작: 2.5~5.5초마다 0.12초 눈 감기, 3.2초 주기로 상체 1도트 숨쉬기 */
  private nextBlink = 1.5;
  private blinkUntil = -1;
  private idle(): { blink: boolean; breath: number } {
    if (this.t >= this.nextBlink) {
      this.blinkUntil = this.t + 0.12;
      this.nextBlink = this.t + 2.5 + Math.random() * 3;
    }
    const breath = this.reduced ? 0 : Math.sin((this.t / 3.2) * Math.PI * 2) > 0.35 ? -1 : 0;
    return { blink: this.t < this.blinkUntil, breath };
  }
  private drawImageSprite(b: CanvasRenderingContext2D, sp: CustomerSprite, id: string): void {
    const { blink, breath } = this.idle();
    // 바깥에서 온 색은 분위기를 따르지 않고 제 색으로 흐른다
    const body = id === 'colour' ? neonFrame(sp, this.reduced ? 0 : Math.floor(this.t * 3)) : spriteFor(id, sp, this.mood, false);
    // 카운터 위 손(아래쪽)은 고정, 그 위 상체만 숨쉰다
    b.drawImage(body, 0, sp.breathSplit, sp.w, sp.h - sp.breathSplit, sp.x, sp.y + sp.breathSplit, sp.w, sp.h - sp.breathSplit);
    b.drawImage(body, 0, 0, sp.w, sp.breathSplit, sp.x, sp.y + breath, sp.w, sp.breathSplit);
    // 상체가 올라가면 손과의 사이에 생기는 빈 줄을, 상체 맨 아래 줄을 늘여 메운다
    for (let gap = breath; gap < 0; gap++) {
      b.drawImage(body, 0, sp.breathSplit - 1, sp.w, 1, sp.x, sp.y + sp.breathSplit + gap, sp.w, 1);
    }
    if (blink && sp.blinkImg) {
      b.drawImage(spriteFor(id, sp, this.mood, true), 0, 0, sp.w, sp.breathSplit, sp.x, sp.y + breath, sp.w, sp.breathSplit);
    }
  }
  private imageSprite(): CustomerSprite | undefined {
    return this.customer ? this.sprites.get(this.customer.id) : undefined;
  }

  private gray = { ribbon: false, light: false };
  /** 바깥에서 온 색이 가져간 색. 손님과 물건 그림은 제 색을 지킨다 */
  setGray(g: { ribbon: boolean; light: boolean }): void {
    if (g.ribbon === this.gray.ribbon && g.light === this.gray.light) return;
    this.gray = { ribbon: g.ribbon, light: g.light };
    this.acc = 1;
  }
  private drained(): ReadonlySet<PaletteKey> { return this.gray.light ? DRAIN_LIGHT : this.gray.ribbon ? DRAIN_RIBBON : NONE; }

  private lut(drained: ReadonlySet<PaletteKey>): { lut: Uint8Array; sig: string } {
    const sig = `${this.mood}|${[...drained].join(',')}`;
    let lut = this.luts.get(sig);
    if (!lut) { lut = buildLut(this.mood, drained); this.luts.set(sig, lut); }
    return { lut, sig };
  }

  /** 정적 레이어를 (교대, mood, 빠진 색)별로 한 번만 래스터화한다 */
  private bakedImage(which: 'back' | 'front', lut: Uint8Array, sig: string): ImageData {
    const key = `${this.shift}|${which}|${sig}`;
    let img = this.baked.get(key);
    if (img) return img;
    let bake = this.bakes.get(this.shift);
    if (!bake) { bake = bakeScene(this.shift, this.layout); this.bakes.set(this.shift, bake); }
    img = this.bctx.createImageData(W, H);
    toImageData(bake[which], lut, img);
    this.baked.set(key, img);
    return img;
  }

  update(dt: number): void {
    this.t += dt;
    this.clock += dt;
    this.tickApparition();
    const sil = this.sil;
    if (sil.level !== sil.target) {
      const step = sil.rate * dt;
      sil.level = Math.abs(sil.target - sil.level) <= step ? sil.target : sil.level + Math.sign(sil.target - sil.level) * step;
      this.acc = 1;
    }
    this.flicker.update(dt);
    this.acc += dt;
  }

  /** 정적이 아닌 레이어(샹들리에, 손님)는 20Hz로 다시 그린다 */
  private refreshDynamic(lut: Uint8Array): void {
    this.mid.clear();
    this.top.clear();
    drawChandelier(this.mid, this.shift, this.flicker.level);
    const left = mannequinSlots(this.layout.day)[0];
    if (this.app && !this.artFor(this.app.a.kind)) drawApparition(this.mid, this.app.a, (this.clock - this.app.start) / this.app.dur, this.reduced);
    const twitch = this.app?.a.kind === 'mannequinTwitch' && (this.reduced || Math.floor((this.clock - this.app.start) * 12) % 3 !== 2);
    if (this.cue) drawSceneCue(this.mid, this.cue, this.layout, this.shift);
    else drawMannequinHeadOverlay(this.mid, this.mood, left?.cx ?? 66, this.finaleTurn || twitch, left?.dy ?? 0);
    if (!this.otherFace || !this.art.has(this.otherFace)) drawSilhouette(this.mid, this.sil.level, this.sil.palm);
    if (this.customer && Object.keys(this.customer.sprite).length > 0 && !this.imageSprite()) {
      drawCustomer(this.customer, { mid: this.mid, top: this.top }, { t: this.t, reduced: this.reduced, shift: this.shift });
    }
    toImageData(this.mid, lut, this.midImg);
    toImageData(this.top, lut, this.topImg);
    this.midCv.getContext('2d')!.putImageData(this.midImg, 0, 0);
    this.topCv.getContext('2d')!.putImageData(this.topImg, 0, 0);
  }

  private lastSig = '';

  render(target: CanvasRenderingContext2D): void {
    const drained = this.drained();
    const { lut, sig } = this.lut(drained);
    if (this.acc >= 1 / 20 || sig !== this.lastSig) {
      this.refreshDynamic(lut);
      this.acc = 0;
      this.lastSig = sig;
    }
    const b = this.bctx;
    b.putImageData(this.bakedImage('back', lut, sig), 0, 0); // 맨 아래 층: 버퍼를 통째로 덮어쓴다
    b.drawImage(this.midCv, 0, 0);
    if (this.scan || this.mood === 'collapse') scanlines(b, W, H);
    // 화면 캔버스는 장면의 2배(640×360). 장면은 2배로 키워 깔고,
    // 사람 모습 손님은 2배 촘촘한 도트로 그 위에 그린 뒤 카운터(앞 레이어)를 덮는다.
    const k = target.canvas.width / W;
    target.imageSmoothingEnabled = false;
    target.drawImage(this.buffer, 0, 0, W * k, H * k);
    this.drawApparitionArt(target, k);
    this.drawOtherFace(target);
    this.drawBreath(target);
    const sp = this.imageSprite();
    if (sp && this.customer) this.drawImageSprite(target, sp, this.customer.id);
    this.frontCx.putImageData(this.bakedImage('front', lut, sig), 0, 0);
    target.drawImage(this.frontCv, 0, 0, W * k, H * k);
    target.drawImage(this.topCv, 0, 0, W * k, H * k);
    this.drawCounter(target);
  }

  start(target: CanvasRenderingContext2D): void {
    this.loop?.stop();
    this.loop = createLoop((dt) => this.update(dt), () => this.render(target));
    this.loop.start();
  }
  stop(): void { this.loop?.stop(); }
}
