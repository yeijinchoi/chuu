"""상품·보관품 아이콘을 만든다.  python3 tools/make_items.py [시트 이름 일부 …]

입력: docs/concept/v2-items-afternoon-*.png, docs/concept/items-v3/*.png, docs/concept/v2-items-dawn-*.png (받침대 위 상품이 한 줄로 놓인 시트)
출력: public/art/items/<id>.png  (팔레트 24색, 투명 바탕)
docs/concept/v2-kept/*.png (보관품·값·수트 두 벌·문자 사진. 힉스필드에서 생성)
그림은 전부 힉스필드 결과를 오려 색만 맞춘다. 여기서 새로 그리지 않는다.
"""
import colorsys, json, math, os, re, sys
from collections import deque
from PIL import Image

ONLY = sys.argv[1:]  # 시트 이름 일부를 주면 그 시트만 다시 만든다
skip = lambda name: bool(ONLY) and not any(o in name for o in ONLY)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/art/items')
os.makedirs(OUT, exist_ok=True)
pal = dict(re.findall(r"'?([\w-]+)'?: '#([0-9a-f]{6})'", open(os.path.join(ROOT, 'src/render/palette.ts')).read()))
C = {k: tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) for k, h in pal.items()}
USE = [k for k in C if not k.startswith('ox') and k not in ('hair',)]

def lab(c):
    def f(u):
        u /= 255
        return ((u + 0.055) / 1.055) ** 2.4 if u > 0.04045 else u / 12.92
    r, g, b = map(f, c)
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    h = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return 116 * h(y) - 16, 500 * (h(x) - h(y)), 200 * (h(y) - h(z))

LAB = {k: lab(C[k]) for k in USE}
GRAYS = ['ink', 'shadow', 'dusk', 'stone', 'mist', 'ash', 'bone', 'paper']
memo = {}
def near(c):
    if c in memo: return memo[c]
    l = lab(c); chroma = math.hypot(l[1], l[2])
    # 시트의 보랏빛 회색은 색이 아니라 회색이다
    purple = l[2] < 2 and -1 < l[1] < 14
    keys = GRAYS if purple or chroma < 7 else USE
    k = min(keys, key=lambda q: (l[0] - LAB[q][0]) ** 2 + (0 if keys is GRAYS else (l[1] - LAB[q][1]) ** 2 + (l[2] - LAB[q][2]) ** 2))
    # 상품에는 살색을 쓰지 않는다: 베이지는 taupe, 크림은 bone·paper
    k = {'skin-b': 'taupe', 'skin-a': 'bone', 'skin-c': 'paper'}.get(k, k)
    memo[c] = C[k]
    return C[k]

def holes(seen, px, IW, IH, bg, d, tol, area):
    """손잡이 안쪽처럼 갇힌 배경도 투명하게"""
    vis = [[False] * IW for _ in range(IH)]
    for y0 in range(IH):
        for x0 in range(IW):
            if seen[y0][x0] or vis[y0][x0] or d(px[x0, y0], bg) >= tol: continue
            q = [(x0, y0)]; vis[y0][x0] = True
            for x, y in q:
                for a, b in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= a < IW and 0 <= b < IH and not seen[b][a] and not vis[b][a] and d(px[a, b], bg) < tol: vis[b][a] = True; q.append((a, b))
            if len(q) >= area:
                for x, y in q: seen[y][x] = True

ROSES = ['wine-dark', 'rose-dark', 'rose', 'rose-light']
def rosy(c):
    """장미색 천: 붉은 기가 도는 점은 밝기만 보고 장미 계열에 맞춘다. 그냥 두면 옅은 장미색이 베이지로 떨어진다"""
    l = lab(c)
    if l[0] < 34 or l[1] < 10 or l[2] > l[1] * 1.1: return near(c)
    return C[min(ROSES, key=lambda k: abs(l[0] - ROSE_DIM - LAB[k][0]))]
ROSE_DIM = 6

CLAY = ['oxm', 'oxw', 'oxl', 'skin-b', 'skin-a']
def clay(c):
    """구운 흙과 갈색 가죽: 주황 기가 도는 점은 밝기만 보고 한 갈래에 맞춘다. 그냥 두면 황동색과 와인색이 얼룩진다"""
    h, s_, _ = colorsys.rgb_to_hsv(*(x / 255 for x in c)); l = lab(c)
    if s_ < 0.4 or not (h * 360 < 27 or h * 360 > 350) or l[0] < 12: return near(c)
    return C[min(CLAY, key=lambda k: abs(l[0] - LABS[k]))]
LABS = {k: lab(C[k])[0] for k in CLAY}

def cut(sheet, ids, w=256, hole=False, tone=None):
    if skip(sheet): return
    im = Image.open(os.path.join(ROOT, 'docs/concept', sheet)).convert('RGB')
    im = im.resize((w, round(im.height * w / im.width)), Image.BOX)
    W, H = im.size; px = im.load(); bg = px[2, 2]
    d = lambda a, b: max(abs(a[i] - b[i]) for i in range(3))
    seen = [[False] * W for _ in range(H)]; q = deque()
    for x in range(W):
        for y in (0, H - 1): q.append((x, y)); seen[y][x] = True
    for y in range(H):
        for x in (0, W - 1): q.append((x, y)); seen[y][x] = True
    while q:
        x, y = q.popleft()
        for a, b in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= a < W and 0 <= b < H and not seen[b][a] and d(px[a, b], bg) < 9:
                seen[b][a] = True; q.append((a, b))
    cols = [sum(not seen[y][x] for y in range(H)) for x in range(W)]
    if hole: holes(seen, px, W, H, bg, d, 6, 24)
    # 받침대 줄(가장 아래쪽 꽉 찬 띠)로 상품 구간을 나눈다
    rows = [sum(not seen[y][x] for x in range(W)) for y in range(H)]
    base = max(y for y in range(H) if rows[y] > W * 0.45)
    runs = []; x = 0
    while x < W:
        if not seen[base - 1][x]:
            s = x
            while x < W and not seen[base - 1][x]: x += 1
            if x - s > 10: runs.append((s, x))
        x += 1
    assert len(runs) >= len(ids), (sheet, runs)  # 시트 끝의 대금 그림은 쓰지 않는다 (컷씬이 보여 준다)
    for (s, e), pid in zip(runs, ids):
        if not pid: continue
        s = max(0, s - 2); e = min(W, e + 2)
        ys = [y for y in range(H) if any(not seen[y][x] for x in range(s, e))]
        t, b = min(ys), base + 1
        out = Image.new('RGBA', (e - s, b - t))
        for y in range(t, b):
            for x in range(s, e):
                if not seen[y][x]: out.putpixel((x - s, y - t), (tone or near)(px[x, y]) + (255,))
        save(pid, out)

def save(pid, im):
    im = im.crop(im.getbbox()); im.save(os.path.join(OUT, pid + '.png')); sizes[pid] = im.size
sizes = {}

cut('v2-items-afternoon-bag.png', ['luna_tote_beige', 'luna_tote_rose', 'opera_shoulder', 'cloud_hobo', 'card_wallet'], hole=True)
cut('v2-items-afternoon-apparel.png', ['tailored_suit', '', 'knit_dress', 'garden_scarf'])
cut('v2-items-afternoon-jewelry.png', ['moondrop_pearl', 'blackpearl_ear', 'petite_pearl_ring', 'chrono_onyx', 'rose_gold_band'])
cut('items-v3/items-a-bag.png', ['bucket_ink', 'chain_clutch_pearl', 'coin_purse_peach', 'weekender_dune'], hole=True)
cut('items-v3/items-a-apparel.png', ['trench_three', 'silk_blouse_window', 'velvet_jacket_rose', 'leather_glove_night'])
cut('items-v3/items-a-jewelry.png', ['cameo_letter', 'tennis_constellation', 'pearl_pin_morning', 'rosequartz_first'])

cut('items-v3/items-e-sunglasses.png', ['sunglasses_noon', 'sunglasses_thick', 'sunglasses_gold'])
cut('items-v3/items-e-muffler.png', ['muffler_fog', 'muffler_snow', 'shawl_fur'])
cut('items-v3/items-e-loafer.png', ['loafer_slow', 'loafer_soft', 'loafer_buckle'])
cut('items-v3/items-g-sunday.png', ['firstsnow_coat', 'coat_short', 'cameo_dusk', 'blouse_sheer'])  # 7일차: 단추가 앞에 한 줄로 달린 긴 코트와 짧은 코트 / 색이 한 톤 어두운 카메오 / 얇은 블라우스
cut('items-v3/items-f-briefcase.png', ['briefcase_monday', 'briefcase_brown', 'briefcase_croc'], hole=True, tone=clay)
cut('items-v3/items-f-perfume.png', ['perfume_seven', 'perfume_one', 'perfume_crystal'])
cut('items-v3/items-f-cufflinks.png', ['cuff_ginkgo', 'cuff_gold', 'cuff_diamond'])


def strap(c):
    """시계 가죽 줄: 갈색을 컷씬과 같은 적갈색으로 보낸다. 금색 테두리(더 노란 쪽)는 그대로 둔다"""
    h, s_, v = colorsys.rgb_to_hsv(*(x / 255 for x in c)); l = lab(c)
    if s_ < 0.22 or not 0 <= h * 360 < 29 or l[0] > 66: return near(c)
    return C['oxd' if l[0] < 27 else 'oxm' if l[0] < 40 else 'oxw']

def cut_alpha(sheet, ids, w, only=None, tone=None):
    """투명 바탕 시트: 빈 세로줄로 물건을 나눈다"""
    if skip(sheet): return
    im = Image.open(os.path.join(ROOT, 'docs/concept', sheet)).convert('RGBA')
    im = im.resize((w, round(im.height * w / im.width)), Image.BOX)
    W, H = im.size; px = im.load()
    solid = [any(px[x, y][3] > 110 for y in range(H)) for x in range(W)]
    runs = []; x = 0
    while x < W:
        if solid[x]:
            s = x; gap = 0; e = x
            while x < W and gap < 5:
                if solid[x]: e = x; gap = 0
                else: gap += 1
                x += 1
            if e - s > 8: runs.append((s, e + 1))
        else: x += 1
    assert len(runs) >= len(ids), (sheet, runs)  # 시트 끝의 대금 그림은 쓰지 않는다 (컷씬이 보여 준다)
    for (s, e), pid in zip(runs, ids):
        if only and pid != only: continue
        out = Image.new('RGBA', (e - s, H))
        for y in range(H):
            for x in range(s, e):
                p = px[x, y]
                if p[3] > 110: out.putpixel((x - s, y), (tone or near)(p[:3]) + (255,))
        save(pid, out)

def photo(src, dst, w=208, tone=None):
    """문자 사진: 게임 도트 크기로 줄이고 팔레트 색에 맞춘다"""
    if skip(src): return
    im = Image.open(os.path.join(ROOT, 'docs/concept/v2-kept', src)).convert('RGB')
    im = im.resize((w, round(im.height * w / im.width)), Image.BOX)
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            px[x, y] = (tone or near)(px[x, y])
    d = os.path.join(ROOT, 'public/art/photos'); os.makedirs(d, exist_ok=True)
    im.save(os.path.join(d, dst + '.png'))

cut('v2-kept/suits.png', ['tailored_suit', 'suit_fog', 'suit_tuxedo'])
cut_alpha('v2-kept/gloves.png', ['kept_gloves', 'kept_gloves_bare', 'kept_gloves_frost'], 340)
cut_alpha('v2-kept/necklace.png', ['kept_necklace', 'kept_necklace_bare', 'kept_necklace_wet'], 340)
cut_alpha('v2-kept/tie.png', ['kept_tie', 'kept_tie_bare', 'kept_tie_crumpled'], 340, tone=rosy)
cut_alpha('v2-kept/pajama.png', ['kept_pajama', 'kept_pajama_bare', 'kept_pajama_marks'], 300)
cut_alpha('v2-kept/coat.png', ['kept_coat', 'kept_coat_bare', 'kept_coat_ice'], 260, tone=rosy)
cut_alpha('v2-kept/watch.png', ['kept_watch', 'kept_watch_bare', 'kept_watch_peel'], 340, tone=strap)  # 멈춘 시계: 2시 17분 / 뒷면에 보증 스티커 / 귀퉁이가 들린 스티커
cut_alpha('v2-kept/umbrella.png', ['', 'coin_purse_night'], 340, only='coin_purse_night')
cut_alpha('v2-kept/umbrella-states.png', ['kept_umbrella', 'kept_umbrella_bare', 'kept_umbrella_open'], 290)  # 도민혁의 접이식 우산. 젖은 것 / 물기를 닦은 것 / 펴진 채 돌아온 것
cut_alpha('v2-kept/cape-states.png', ['kept_cape', 'kept_cape_bare', 'kept_cape_patch'], 270)  # 이름 테이프 있음 / 뗌 / 테이프 자리가 하얗게 뜸
cut_alpha('v2-kept/boxkey-states.png', ['kept_box', 'kept_key'], 240)
cut_alpha('v2-kept/shoes-states.png', ['kept_shoes', 'kept_shoes_bare', 'kept_shoes_dirt'], 300)  # 밑창에 마른 흙 / 흙을 턴 것 / 흙이 다시 묻은 것
cut_alpha('v2-kept/suitcase-states.png', ['kept_suitcase', 'kept_suitcase_bare', 'kept_suitcase_cut'], 230, tone=rosy)  # 태그 있음 / 뗌 / 잘린 끈과 휜 지퍼
cut_alpha('v2-kept/keybare-earphone.png', ['kept_key_bare', 'kept_earphone'], 240)  # 방울을 뺀 열쇠 / 이어폰 한 짝
cut_alpha('v2-kept/glasses-states.png', ['kept_glasses', 'kept_glasses_bare', 'kept_glasses_ink'], 300)  # 날짜 칸이 빈 스티커 / 칸을 지운 것 / 잉크가 번진 것
cut_alpha('v2-kept/pot-states.png', ['kept_pot', 'kept_pot_bare', 'kept_pot_wet'], 240, tone=clay)  # 바닥에 이름 스티커 / 흰 라벨로 덮은 것 / 젖은 흙이 번진 것
cut_alpha('v2-kept/nametag-states.png', ['kept_nametag', 'kept_nametag_back', 'kept_nametag_bare'], 330, tone=rosy)  # 이름 칸 / 뒷면의 사원 번호 / 번호를 줄로 긁은 것
cut_alpha('v2-kept/charger-states.png', ['kept_charger', 'kept_charger_bare'], 250)  # 이름 스티커가 보이는 선 / 스티커가 안쪽으로 들어가게 감은 선
cut_alpha('v2-kept/earphone-tip.png', ['kept_earphone_bare'], 152)  # 이어팁을 바꾼 이어폰
for a, b in (('photo-yeom-tell.png', 'yeom_tell'), ('photo-yeom-back.png', 'yeom_back'), ('photo-bang-tell.png', 'bang_tell'), ('photo-noh-tell.png', 'noh_tell'), ('photo-noh-back.png', 'noh_back')): photo(a, b)
for a, b in (('photo-jamie-one.png', 'jamie_one'), ('photo-jamie-two.png', 'jamie_two')): photo(a, b, tone=rosy)
for a, b in (('photo-ma-hand.png', 'ma_hand'),): photo(a, b)
photo('photo-ma-plan.png', 'ma_plan', tone=rosy)
photo('photo-coat-back.png', 'coat_back', tone=rosy)
photo('photo-frame-tie.png', 'frame_tie', tone=rosy)
for a, b in (('photo-coat-tell.png', 'coat_tell'), ('photo-watch-tell.png', 'watch_tell'), ('photo-watch-back.png', 'watch_back')): photo(a, b)
for a, b in (('photo-box.png', 'box_empty'), ('photo-hangers.png', 'cape_tell'), ('photo-cape.png', 'cape_back')): photo(a, b)
for a, b in (('photo-frame.png', 'frame_bare'), ('photo-red.png', 'gift_red'), ('photo-gold.png', 'gift_gold'), ('photo-glove.png', 'glove_hand')): photo(a, b)

def mark(src, dst, w, squash=1.0):
    """카운터에 번지는 서리·물 자국, 문 유리의 입김"""
    if skip(src): return
    im = Image.open(os.path.join(ROOT, 'docs/concept/v2-kept', src)).convert('RGBA')
    im = im.resize((w, round(im.height * w * squash / im.width)), Image.BOX)
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            px[x, y] = near(p[:3]) + (255,) if p[3] > 170 and max(p[:3]) > 70 else (0, 0, 0, 0)
    d = os.path.join(ROOT, 'public/art/marks'); os.makedirs(d, exist_ok=True)
    im = im.crop(im.getbbox()); im.save(os.path.join(d, dst + '.png')); print(dst, im.size)

# 번지는 단계마다 한 장씩. 물은 카운터에 고인 것이라 납작하게 줄인다
for i, w in enumerate((140, 236, 336)):
    mark('mark-frost.png', f'frost{i + 1}', w)
    mark('mark-wet.png', f'wet{i + 1}', w, 0.62)
mark('mark-breath.png', 'breath', 44)
print(json.dumps(sizes))
