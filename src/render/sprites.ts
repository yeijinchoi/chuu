import { KEYS, PALETTE, cutKey, resolveKey, type Mood, type PaletteKey } from './palette';

/**
 * 컨셉 아트에서 오린 손님 스프라이트(public/art/customers).
 * tools/import_customer_sprites.py 가 만든 PNG와 manifest.json(장면 좌표)을 읽는다.
 * mood가 calm이 아니면 각 픽셀을 가장 가까운 팔레트 키로 보고, 장면과 같은 mood 규칙으로 바꾼다.
 */
export interface SpriteEntry { x: number; y: number; w: number; h: number; breathSplit: number; blink: boolean }
export interface CustomerSprite extends SpriteEntry { img: HTMLImageElement; blinkImg: HTMLImageElement | null }

const BASE = 'art/customers/';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`sprite load failed: ${src}`));
    img.src = src;
  });
}

/** 실패한 스프라이트는 빠지고, 그 손님은 코드로 그린 도트로 대체된다. */
export async function loadCustomerSprites(): Promise<Map<string, CustomerSprite>> {
  const out = new Map<string, CustomerSprite>();
  let manifest: Record<string, SpriteEntry>;
  try {
    const res = await fetch(BASE + 'manifest.json');
    if (!res.ok) return out;
    manifest = (await res.json()) as Record<string, SpriteEntry>;
  } catch {
    return out;
  }
  await Promise.all(
    Object.entries(manifest).map(async ([id, e]) => {
      try {
        const img = await loadImage(`${BASE}${id}.png`);
        const blinkImg = e.blink ? await loadImage(`${BASE}${id}.blink.png`).catch(() => null) : null;
        out.set(id, { ...e, img, blinkImg });
      } catch {
        /* 코드 도트로 대체 */
      }
    }),
  );
  return out;
}

/** 새벽 괴현상 그림(public/art/apparitions, tools/import_apparitions.py). 못 불러오면 코드 도트로 대신한다 */
export async function loadApparitionArt(): Promise<Map<string, CustomerSprite>> {
  const out = new Map<string, CustomerSprite>();
  const base = 'art/apparitions/';
  let manifest: Record<string, { x: number; y: number; w: number; h: number; lids?: boolean }>;
  try {
    const res = await fetch(base + 'manifest.json');
    if (!res.ok) return out;
    manifest = (await res.json()) as typeof manifest;
  } catch {
    return out;
  }
  await Promise.all(Object.entries(manifest).map(async ([kind, e]) => {
    try {
      const img = await loadImage(`${base}${kind}.png`);
      out.set(kind, { ...e, breathSplit: e.h, blink: false, img, blinkImg: null });
      // 눈꺼풀 덧그림: <kind>.lid1 (반쯤 감김), <kind>.lid2 (감김). 같은 크기, 열린 그림 위에 겹친다
      if (e.lids) {
        for (const n of [1, 2]) {
          const lid = await loadImage(`${base}${kind}.lid${n}.png`);
          out.set(`${kind}.lid${n}`, { ...e, breathSplit: e.h, blink: false, img: lid, blinkImg: null });
        }
      }
    } catch { /* 코드 도트로 대체 (눈꺼풀이 없으면 뜬 눈 그대로) */ }
  }));
  return out;
}

/** 카운터 위에 놓이는 물건과 번지는 자국 (public/art/items, public/art/marks). 처음 쓸 때 불러온다 */
export function loadArt(src: string): Promise<CustomerSprite> {
  return loadImage(src).then((img) => ({ x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight, breathSplit: img.naturalHeight, blink: false, img, blinkImg: null }));
}

const RGB: [PaletteKey, number, number, number][] = KEYS.filter((k) => !k.startsWith('ox')).map((k) => { // 환경 램프(ox*)는 사람에게 쓰지 않는다
  const n = parseInt(PALETTE[k].slice(1), 16);
  return [k, (n >> 16) & 255, (n >> 8) & 255, n & 255];
});

function nearestKey(r: number, g: number, b: number): PaletteKey {
  let best: PaletteKey = 'ink';
  let bd = Infinity;
  for (const [k, kr, kg, kb] of RGB) {
    const d = (r - kr) * (r - kr) * 0.3 + (g - kg) * (g - kg) * 0.59 + (b - kb) * (b - kb) * 0.11;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

const cache = new Map<string, HTMLCanvasElement>();
/** 사파리가 화면 밖 캔버스를 비웠을 수 있을 때(탭이 다시 보일 때) 부른다 */
export function clearSpriteCache(): void { cache.clear(); }

/** "바깥에서 온 색"의 형광색 열두 가지. 팔레트 밖 색을 쓰는 유일한 그림이다 (DESIGN_SYSTEM.md, tools/make_cuts.py NEON) */
const HUES = 12;
/** 그림의 형광색을 k칸씩 돌린다: 색이 몸을 따라 흐르는 것처럼 보인다 */
export function neonFrame(s: CustomerSprite, k: number): CanvasImageSource {
  const turn = k % HUES;
  if (turn === 0) return s.img;
  const key = `neon|${turn}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = s.w;
  cv.height = s.h;
  const cx = cv.getContext('2d');
  if (!cx) return s.img;
  cx.drawImage(s.img, 0, 0);
  const data = cx.getImageData(0, 0, s.w, s.h);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const r = px[i] ?? 0, g = px[i + 1] ?? 0, b = px[i + 2] ?? 0;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    if (d === 0) continue;
    const h = ((hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 2 + turn + 24) % HUES;
    const at = (n: number): number => { const q = (n + h) % HUES; return Math.round(lo + d * Math.min(1, Math.max(0, Math.min(q - 2, 10 - q) / 2))); };
    // 색상환에서 h(0~12)칸의 색: 빨강은 0, 초록은 8, 파랑은 4만큼 어긋난 같은 곡선이다
    px[i] = hi + lo - at(0); px[i + 1] = hi + lo - at(8); px[i + 2] = hi + lo - at(4);
  }
  cx.putImageData(data, 0, 0);
  cache.set(key, cv);
  return cv;
}

/** mood가 적용된 스프라이트 캔버스. calm이면 원본 그대로. */
export function spriteFor(id: string, s: CustomerSprite, mood: Mood, blink = false): CanvasImageSource {
  const src = blink && s.blinkImg ? s.blinkImg : s.img;
  if (mood === 'calm') return src;
  const key = `${id}|${mood}|${blink ? 'b' : 'o'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = s.w;
  cv.height = s.h;
  const cx = cv.getContext('2d');
  if (!cx) return src;
  cx.drawImage(src, 0, 0);
  const data = cx.getImageData(0, 0, s.w, s.h);
  const px = data.data;
  const memo = new Map<number, [number, number, number]>();
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] ?? 0, g = px[i + 1] ?? 0, b = px[i + 2] ?? 0;
    if ((px[i + 3] ?? 0) === 0) continue;
    const packed = (r << 16) | (g << 8) | b;
    let rgb = memo.get(packed);
    if (!rgb) {
      // 노란 옷은 회색 조명 아래에서도 노랗다. 컷씬 속 배우와 같은 규칙으로 어두워진다
      const near = nearestKey(r, g, b);
      const k = id.startsWith('actor') ? cutKey(near, mood) : resolveKey(near, mood);
      const n = parseInt(PALETTE[k].slice(1), 16);
      rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      memo.set(packed, rgb);
    }
    px[i] = rgb[0];
    px[i + 1] = rgb[1];
    px[i + 2] = rgb[2];
  }
  cx.putImageData(data, 0, 0);
  cache.set(key, cv);
  return cv;
}
