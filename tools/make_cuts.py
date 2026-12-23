"""컷씬 도트 영상을 만든다.  python3 tools/make_cuts.py [id ...]

입력: docs/concept/v2-cuts/<id>.mp4 (힉스필드에서 생성한 영상), docs/concept/v2-cuts/cuts.json (쓸 구간)
출력: public/art/cuts/<id>.png (208×117 장면을 세로로 이어 붙인 시트, 팔레트 색), src/render/cuts.json (장 수·빠르기)
cuts.json 한 칸: src(영상) from·to(초) fps lift(밝기) rose(장미색 천이 나옴. 값만큼 어둡게 고른다) mute(푸른 회색을 회색으로) loop('again' 처음부터 다시 / 'sway' 앞뒤로 오감, 없으면 끝 장에서 멈춤) still(움직임 줄이기에서 보일 장)
    skin(노란 조명을 받은 살색을 스탠딩의 살색으로. 금속은 그대로) gray(이 다각형 안의 팔을 스탠딩처럼 회색으로) flower(꽃을 다는 자리) tan(황갈색 옷을 스탠딩처럼 회색으로)
    reverse(거꾸로 틂) beam(회색 조명. 빛줄기의 살색을 같은 밝기의 회색으로, 노란 옷과 망토는 그대로) neon(팔레트에 없는 '바깥에서 온 색'이 나옴. 형광색 점은 무지갯빛 열두 색으로 둔다. DESIGN_SYSTEM.md의 유일한 예외)
새벽 톤은 게임이 틀 때 맞춘다(palette.ts의 cutKey). 여기서 어둡게 하지 않는다.
그림과 움직임은 전부 힉스필드 결과다. 여기서는 줄이고 팔레트 색에 맞추기만 한다. 새로 그리지 않는다.
필요한 것: ffmpeg, Pillow, numpy
"""
import colorsys, json, os, re, subprocess, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs/concept/v2-cuts')
OUT = os.path.join(ROOT, 'public/art/cuts')
W, H = 208, 117
pal = re.findall(r"'?([\w-]+)'?: '#([0-9a-f]{6})'", open(os.path.join(ROOT, 'src/render/palette.ts')).read())
# 회색(무채색)과 살색·황동·장미·와인·물빛·오크블러드를 모두 쓴다. 상품용 변환(make_items.py)과 달리 사람 손과 매장이 나온다
RGB = np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for _, h in pal], float)

def lab(rgb):
    u = rgb / 255
    u = np.where(u > 0.04045, ((u + 0.055) / 1.055) ** 2.4, u / 12.92)
    x = (u @ [0.4124, 0.3576, 0.1805]) / 0.95047
    y = u @ [0.2126, 0.7152, 0.0722]
    z = (u @ [0.0193, 0.1192, 0.9505]) / 1.08883
    f = lambda t: np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    return np.stack([116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))], -1)

LAB = lab(RGB)
KEEP = 7.0  # 원본이 이만큼(ΔE)도 안 바뀐 점은 앞 장의 색을 그대로 둔다. 점이 제자리에서 깜빡이지 않고 잔상도 남지 않는다
SLACK = 1.6  # 그래도 새 색이 이보다 더 잘 맞으면 바꾼다. 천천히 옅어지는 그림자가 줄무늬로 남지 않게 한다

def shrink(im):
    """그림의 굵은 점 하나가 도트 하나가 되도록 줄인다"""
    return np.asarray(im.convert('RGB').resize((W, H), Image.BOX).filter(SHARP), float)

SHARP = ImageFilter.UnsharpMask(radius=1, percent=60, threshold=2)

ROSY = np.array([k in ('rose-dark', 'rose', 'rose-light') for k, _ in pal])

# '바깥에서 온 색'만 쓰는 형광색. 팔레트 뒤에 이어 붙인다
NEON = np.array([[round(255 * v) for v in colorsys.hls_to_rgb(h / 12, 0.55, 1)] for h in range(12)], float)

def neon(rgb, idx):
    hi, lo = rgb.max(-1), rgb.min(-1)
    on = (hi - lo > 110) & ((rgb[..., 2] > 120) | (rgb[..., 1] > 150))  # 벽의 와인색과 상자의 크림색은 채도가 낮거나 붉기만 하다
    best = ((rgb[:, :, None, :] - NEON[None, None]) ** 2).sum(-1).argmin(-1)
    return np.where(on, len(RGB) + best, idx)

NAMES = [k for k, _ in pal]
BEAM = {'skin-c': 'paper', 'skin-a': 'bone', 'skin-b': 'mist', 'taupe': 'mist', 'brass-light': 'ash'}
def beam(idx):
    """옷은 노란 점이 모여 있는 곳이다. 그 밖의 따뜻한 밝은 점은 조명이다"""
    cloth = np.isin(idx, [NAMES.index(k) for k in ('brass', 'brass-light')])
    near = np.asarray(Image.fromarray((cloth * 255).astype('uint8')).filter(ImageFilter.BoxBlur(4))) > 255 * 0.28
    out = idx.copy()
    for a, b in BEAM.items(): out[(idx == NAMES.index(a)) & ~near] = NAMES.index(b)
    return out

def inside(poly):
    im = Image.new('L', (W, H))
    ImageDraw.Draw(im).polygon([tuple(p) for p in poly], fill=1)
    return np.asarray(im) > 0

def index(rgb, prev=None, lift=1.0, rose=None, mute=False, skin=False, gray=None, tan=False):
    """팔레트 번호와, 그 번호를 정할 때의 원본 색을 돌려준다"""
    l = lab(np.clip(rgb * lift, 0, 255))
    if mute: l = np.where(l[..., 2:] < -2, l * [1, 0.3, 0.3], l)  # 푸르스름한 회색 손과 자줏빛 검은 머리는 스탠딩처럼 회색으로
    if skin:  # 살은 금속보다 붉고 덜 노랗다
        on = (l[..., 0] > 62) & (l[..., 1] > 8) & (l[..., 1] < 21) & (l[..., 2] > 16) & (l[..., 2] < 32)
        l = np.where(on[..., None], l * [1, 0.6, 0.4], l)
    if tan:  # 황갈색 옷은 스탠딩처럼 회색으로. 살은 더 붉고 밝고, 금속은 더 노랗다
        on = (l[..., 0] > 30) & (l[..., 0] < 67) & (l[..., 1] < 15) & (l[..., 2] > 10) & (l[..., 2] < 32)
        l = np.where(on[..., None], l * [1, 0.12, 0.12], l)
    if gray is not None: l = np.where(gray[..., None], l * [1, 0.12, 0.12], l)
    d = np.sqrt(((l[:, :, None, :] - LAB[None, None]) ** 2 * [1.15, 1, 1]).sum(-1))
    if rose is not None:  # 장미색 천(코트·넥타이): 살색보다 붉고 벽보다 밝은 점은 장미 계열에서만 고른다
        a, b = l[..., 1], l[..., 2]
        cloth = (l[..., 0] > 38) & (a > 12) & (a < 36) & (b < a * 0.8)
        by_light = np.abs(l[:, :, None, 0] - rose - LAB[None, None, :, 0]) + 1000 * ~ROSY
        d = np.where(cloth[..., None], by_light, d)
    best = d.argmin(-1)
    if prev is None: return best, l
    was, seen = prev
    still = np.sqrt(((l - seen) ** 2).sum(-1)) < KEEP
    near = np.take_along_axis(d, was[..., None], -1)[..., 0] - d.min(-1) < SLACK
    keep = still & near
    return np.where(keep, was, best), np.where(keep[..., None], seen, l)

def frames(path, fps):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps={fps},scale=832:468:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return [Image.frombytes('RGB', (832, 468), raw[i:i + 832 * 468 * 3]) for i in range(0, len(raw), 832 * 468 * 3)]

def save(idx, path):
    im = Image.fromarray(np.concatenate(idx).astype('uint8'), 'P')
    im.putpalette([int(v) for c in (*RGB, *NEON) for v in c])
    im.save(path, optimize=True)

def make(job):
    cid, c = job
    fps = c.get('fps', 10)
    fs = frames(os.path.join(SRC, f'{c["src"]}.mp4'), fps)
    a, b = round(c.get('from', 0) * fps), round(c['to'] * fps) if 'to' in c else len(fs)
    prev, idx = None, []
    arm = inside(c['gray']) if 'gray' in c else None
    for f in fs[a:b][::-1 if c.get('reverse') else 1]:
        prev = index(shrink(f), prev, c.get('lift', 1.0), c.get('rose'), c.get('mute', False), c.get('skin', False), arm, c.get('tan', False))
        idx.append(neon(shrink(f), prev[0]) if c.get('neon') else beam(prev[0]) if c.get('beam') else prev[0])
    if 'flower' in c:  # 스탠딩에 단 꽃과 같은 꽃을 장마다 같은 자리에 단다
        from pin_flower import flower
        f, (x, y) = flower(17), c['flower']
        for (i, j) in ((i, j) for j in range(f.height) for i in range(f.width) if f.getpixel((i, j))[3]):
            for k in idx: k[y - f.height // 2 + j, x - f.width // 2 + i] = [tuple(map(int, v)) for v in RGB].index(f.getpixel((i, j))[:3])
    path = os.path.join(OUT, f'{cid}.png')
    save(idx, path)
    return cid, {'n': len(idx), 'fps': fps, **{k: c[k] for k in ('loop', 'still') if k in c}}, os.path.getsize(path) // 1024

def main(only):
    os.makedirs(OUT, exist_ok=True)
    spec = json.load(open(os.path.join(SRC, 'cuts.json')))
    meta_path = os.path.join(ROOT, 'src/render/cuts.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    with Pool(min(4, os.cpu_count() or 1)) as pool:
        for cid, m, kb in pool.imap(make, [j for j in spec.items() if not only or j[0] in only]):
            meta[cid] = m
            print(cid, m['n'], kb, 'KB')
    with open(meta_path, 'w') as f: f.write(json.dumps({k: meta[k] for k in spec if k in meta}, indent=2) + '\n')

if __name__ == '__main__': main(sys.argv[1:])
