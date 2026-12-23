"""예식 날의 마은재: 재킷 깃에 꽃 장식을 단다 (docs/SCRIPT_V2_DAY6.md S121).

입력: docs/concept/sheets/flower-open.png (힉스필드, 평평한 회색 배경), 이미 들여온 마은재 스탠딩
출력: public/art/customers/ma_flower.png(.blink.png)
컷씬(key_flower)에는 tools/make_cuts.py가 cuts.json의 flower 자리에 같은 꽃을 단다.
  python3 tools/pin_flower.py
"""
import importlib.util, json, os, shutil
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('cust', os.path.join(ROOT, 'tools/import_customer_sprites.py'))
cust = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cust)
CUST = os.path.join(ROOT, 'public/art/customers')


def flower(size):
    im = Image.open(os.path.join(ROOT, 'docs/concept/sheets/flower-open.png')).convert('RGB')
    bg, p = cust.bg_color(im), im.load()
    on = Image.new('L', im.size)
    q = on.load()
    for y in range(im.height):
        for x in range(im.width):
            if max(abs(p[x, y][i] - bg[i]) for i in range(3)) > 34: q[x, y] = 255
    box = on.getbbox()
    im, on = im.crop(box), on.crop(box)
    s = size / max(im.size)
    wh = (max(1, round(im.width * s)), max(1, round(im.height * s)))
    small, a = im.resize(wh, Image.BOX), on.resize(wh, Image.BOX).load()
    mask = [[a[x, y] > 128 for x in range(wh[0])] for y in range(wh[1])]
    keys, _ = cust.convert_limited(small, mask, 0, wh[0], max_keys=7)
    out = Image.new('RGBA', wh, (0, 0, 0, 0))
    for (x, y), k in keys.items(): out.putpixel((x, y), cust.cols[k] + (255,))
    return out


def main():
    f = flower(17)
    im = Image.open(os.path.join(CUST, 'ma.png')).convert('RGBA')
    im.alpha_composite(f, (63 - f.width // 2, 93 - f.height // 2))
    im.save(os.path.join(CUST, 'ma_flower.png'))
    shutil.copy(os.path.join(CUST, 'ma.blink.png'), os.path.join(CUST, 'ma_flower.blink.png'))
    path = os.path.join(CUST, 'manifest.json')
    m = json.load(open(path))
    m['ma_flower'] = m['ma']
    json.dump(m, open(path, 'w'), indent=1, ensure_ascii=False)


if __name__ == '__main__': main()
