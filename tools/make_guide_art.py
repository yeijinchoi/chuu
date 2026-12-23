"""로즈의 쪽지 그림을 만든다.  python3 tools/make_guide_art.py

입력: docs/concept/v2-guide/card.png (덩굴장미 편지지), seal.png (체크가 찍힌 봉랍). 힉스필드 원본
출력: src/ui/art/guide-card.png (9-slice 테두리, 모서리 SLICE px, 종이 바탕은 투명)
      src/ui/art/guide-seal.png (체크 버튼)
원본의 도트 한 칸을 1px로 줄이고 팔레트 색만 맞춘다. 새로 그리지 않는다.
"""
import os, re
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs/concept/v2-guide')
OUT = os.path.join(ROOT, 'src/ui/art')
SLICE = 58
pal = dict(re.findall(r"'?([\w-]+)'?: '#([0-9a-f]{6})'", open(os.path.join(ROOT, 'src/render/palette.ts')).read()))
C = {k: tuple(int(v[i:i + 2], 16) for i in (0, 2, 4)) for k, v in pal.items()}

def cells(a, x0, x1, y0, y1, nx, ny):
    """도트 한 칸의 가운데 색(3×3 중앙값)을 읽어 nx×ny로 줄인다"""
    out = np.zeros((ny, nx, 3), int)
    for j in range(ny):
        for i in range(nx):
            cx = int(x0 + (i + .5) * (x1 - x0) / nx); cy = int(y0 + (j + .5) * (y1 - y0) / ny)
            out[j, i] = np.median(a[cy - 1:cy + 2, cx - 1:cx + 2].reshape(-1, 3), axis=0)
    return out

def bbox(a):
    m = a.sum(2) > 90
    xs = np.where(m.mean(0) > .02)[0]; ys = np.where(m.mean(1) > .02)[0]
    return xs[0], xs[-1] + 1, ys[0], ys[-1] + 1

def near(c, ref):
    """원본 색 → 팔레트 키. ref: 원본에서 쓰인 대표색 → 키"""
    return C[min(ref, key=lambda r: sum((int(c[i]) - r[0][i]) ** 2 for i in range(3)))[1]]

def card():
    a = np.asarray(Image.open(os.path.join(SRC, 'card.png')).convert('RGB')).astype(int)
    x0, x1, y0, y1 = bbox(a)
    n = 281; m = round((y1 - y0) / ((x1 - x0) / n))
    g = cells(a, x0, x1, y0, y1, n, m)
    print('card', (x0, x1, y0, y1), n, m)
    ref = [((248, 241, 226), 'paper'), ((221, 205, 176), 'bone'), ((226, 200, 140), 'brass-light'), ((201, 162, 58), 'brass'), ((142, 104, 26), 'brass-dark'),
           ((212, 126, 140), 'rose-light'), ((196, 90, 110), 'rose'), ((160, 66, 82), 'rose-dark')]
    im = Image.new('RGBA', (n, m), (0, 0, 0, 0))
    for y in range(m):
        for x in range(n):
            c = near(g[y, x], ref)
            edge = min(x, y, n - 1 - x, m - 1 - y) == 0  # 종이 가장자리 한 줄만 회색으로 남긴다
            if c != C['paper'] and (edge or c != C['bone']): im.putpixel((x, y), c + (255,))
    # 가운데는 곧은 줄뿐이라 4px만 남겨 늘려 쓴다
    s = SLICE; k = 4
    o = Image.new('RGBA', (2 * s + k, 2 * s + k), (0, 0, 0, 0))
    for sx, dx, w in ((0, 0, s), (n // 2, s, k), (n - s, s + k, s)):
        for sy, dy, h in ((0, 0, s), (m // 2, s, k), (m - s, s + k, s)):
            o.paste(im.crop((sx, sy, sx + w, sy + h)), (dx, dy))
    o.quantize(32, dither=Image.Dither.NONE).save(os.path.join(OUT, 'guide-card.png'), optimize=True)

def seal():
    a = np.asarray(Image.open(os.path.join(SRC, 'seal.png')).convert('RGB')).astype(int)
    g = cells(a, 0, a.shape[1], 0, a.shape[0], 80, 80)
    ref = [((0, 0, 0), None), ((124, 44, 64), 'rose-dark'), ((168, 72, 95), 'rose-dark'), ((202, 106, 128), 'rose'), ((230, 146, 166), 'rose-light'), ((255, 178, 196), 'skin-c'),
           ((247, 232, 212), 'paper'), ((226, 196, 164), 'bone')]
    C[None] = (-1, -1, -1)
    # 바깥 윤곽·홈의 가장 어두운 줄은 한 단계 더 어둡게 두어야 두 톤이 뭉치지 않는다
    ref[1] = (ref[1][0], 'wine-dark')
    im = Image.new('RGBA', (80, 80), (0, 0, 0, 0))
    for y in range(80):
        for x in range(80):
            c = near(g[y, x], ref)
            if c != C[None]: im.putpixel((x, y), c + (255,))
    im = im.crop(im.getbbox()); print('seal', im.size)
    im.quantize(32, dither=Image.Dither.NONE).save(os.path.join(OUT, 'guide-seal.png'), optimize=True)

os.makedirs(OUT, exist_ok=True)
card(); seal()
