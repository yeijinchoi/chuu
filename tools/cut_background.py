"""평평한 바탕 위 그림에서 바탕만 투명하게 만든다.  python3 tools/cut_background.py 입력.png 출력.png [--mask] [--width N] [--tol N] [--shrink 3]

가장자리에서 이어진 바탕색만 지운다. 물건 안쪽의 비슷한 색은 남는다. --mask는 손님 시트용 흑백 알파를 저장한다.
--shrink는 물건 둘레에 남은 바탕색 테두리를 그만큼 깎는다(홀수).
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

def cut(src, tol=16.0, width=None, hole=400):
    im = Image.open(src).convert('RGB')
    if width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)), float); h, w = a.shape[:2]
    # 바탕은 한 색이지만 비네트로 조금씩 달라진다. 네 귀퉁이 색을 이어 칸마다 바탕색을 어림한다
    c = [np.median(a[ys, xs].reshape(-1, 3), 0) for ys in (slice(0, 12), slice(h - 12, h)) for xs in (slice(0, 12), slice(w - 12, w))]
    u = np.linspace(0, 1, w)[None, :, None]; v = np.linspace(0, 1, h)[:, None, None]
    bg = (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[2] * (1 - u) + c[3] * u) * v
    near = np.abs(a - bg).max(-1) < tol
    seen = np.zeros((h, w), bool); q = deque()
    for y in range(h):
        for x in ((range(w)) if y in (0, h - 1) else (0, w - 1)):
            if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    def grow(q, n=0):
        out = []
        while q:
            y, x = q.popleft(); out.append((y, x))
            for b, d in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= b < h and 0 <= d < w and near[b, d] and not seen[b, d]: seen[b, d] = True; q.append((b, d))
        return out
    grow(q)
    keep = np.zeros((h, w), bool)
    if hole:  # 고리 안쪽처럼 갇힌 넓은 바탕
        for y, x in zip(*np.nonzero(near & ~seen)):
            if seen[y, x]: continue
            seen[y, x] = True; blob = grow(deque([(y, x)]))
            if len(blob) < hole:
                for p in blob: keep[p] = True
    alpha = Image.fromarray(np.where(seen & ~keep, 0, 255).astype('uint8'))
    return im, alpha

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opt = lambda n, d: float(sys.argv[sys.argv.index(n) + 1]) if n in sys.argv else d
    src, dst = args[:2]
    im, alpha = cut(src, opt('--tol', 16.0), int(opt('--width', 0)) or None, int(opt('--hole', 400)))
    if '--shrink' in sys.argv: alpha = alpha.filter(ImageFilter.MinFilter(int(opt('--shrink', 3))))
    if '--mask' in sys.argv: alpha.save(dst)
    else: im.putalpha(alpha); im.save(dst, optimize=True)
