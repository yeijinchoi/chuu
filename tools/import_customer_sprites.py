"""캐릭터 시트에서 손님 스프라이트와 눈 깜빡임 프레임을 만든다.

입력: docs/concept/sheets/sheet-<x>-open.png  (4명이 한 줄, 평평한 회색 배경, 1344x752)
      docs/concept/sheets/sheet-<x>-closed.png (같은 시트, 눈만 감음. 없으면 깜빡임 없음)
      docs/concept/sheets/sheet-<x>-alpha.png  (힉스필드 배경 제거 결과의 알파. 없으면 배경색으로 분리)
출력: public/art/customers/<id>.png         게임 해상도 스프라이트
      public/art/customers/<id>.blink.png   눈 감은 프레임에서 달라진 픽셀만 (투명 바탕)
      public/art/customers/manifest.json    장면 좌표와 숨쉬기 분할선

규칙
- 모든 시트를 같은 배율(SCALE)로 줄인다 → 손님마다 도트 밀도와 머리 크기가 같다.
- 배경색에서 먼 픽셀을 캐릭터로 보고, 열(column)별 가장 큰 덩어리만 남긴 뒤 안쪽 구멍을 채운다.
- 색은 매장 팔레트(Dusk Mono 24)에 Lab 거리로 맞춘다. 그래야 배경과 같은 색·같은 또렷함으로 섞인다.
- 바깥 테두리는 한 단계 어두운 색(sel-out)으로 둘러 배경 물체와 같은 외곽 처리를 한다.
- 스프라이트 아래 끝(카운터에 올린 손)을 장면의 COUNTER_Y에 맞추고 가로 중앙(CUSTOMER_X)에 둔다.
"""
import json, math, os, re
from collections import deque
from PIL import Image, ImageChops, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---- 매장 팔레트(Dusk Mono 24)에 맞추기: Lab 거리, 포인트 색은 원본 채도가 충분할 때만, 고립 잡티 제거, 바깥 테두리 한 단계 어둡게(sel-out)
pal=re.findall(r"'?([\w-]+)'?: '#([0-9a-f]{6})'", open(os.path.join(ROOT, 'src/render/palette.ts')).read())
cols={k:tuple(int(h[i:i+2],16) for i in (0,2,4)) for k,h in pal if not k.startswith('ox')}  # 환경 램프(ox*)는 사람에게 쓰지 않는다
def lab(c):
    def f(u):
        u/=255; return ((u+0.055)/1.055)**2.4 if u>0.04045 else u/12.92
    r,g,b=map(f,c)
    X=(0.4124*r+0.3576*g+0.1805*b)/0.95047; Y=0.2126*r+0.7152*g+0.0722*b; Z=(0.0193*r+0.1192*g+0.9505*b)/1.08883
    g2=lambda t: t**(1/3) if t>0.008856 else 7.787*t+16/116
    return (116*g2(Y)-16, 500*(g2(X)-g2(Y)), 200*(g2(Y)-g2(Z)))
L={k:lab(v) for k,v in cols.items()}
SPRITE_EXCLUDE={'taupe'}  # 상품 색 '베이지'. 피부가 여기로 가면 올리브색으로 뜬다
ACCENT={k for k in cols if k.split('-')[0] in ('rose','brass','steel','wine')}
memo={}
def nearest(c, chroma_min=14, taupe=False, skin=True):
    m = (c, taupe, skin)
    if m in memo: return memo[m]
    lc=lab(c); chroma=math.hypot(lc[1],lc[2])
    cand=[k for k in L if (taupe or k not in SPRITE_EXCLUDE) and (skin or k not in SKIN_KEYS) and (chroma>=chroma_min or k not in ACCENT)]
    best=min(cand,key=lambda k:(lc[0]-L[k][0])**2*1.0+(lc[1]-L[k][1])**2+(lc[2]-L[k][2])**2)
    memo[m]=best; return best
DARK={'paper':'bone','bone':'ash','ash':'mist','mist':'stone','stone':'dusk','dusk':'shadow','shadow':'ink','ink':'ink','skin-c':'skin-a','skin-a':'skin-b','skin-b':'stone','hair':'ink','rose':'rose-dark','rose-light':'rose','rose-dark':'wine-dark','taupe':'stone','brass':'brass-dark','brass-light':'brass','brass-dark':'shadow','steel':'steel-dark','steel-light':'steel','steel-dark':'dusk','wine':'wine-dark','wine-dark':'ink'}
def convert(rgb, mask, x0, x1, selout=True):
    w,h=rgb.size; ip=rgb.load(); keys={}
    for y in range(h):
        for x in range(x0,x1):
            if mask[y][x]: keys[(x,y)]=nearest(ip[x,y])
    # 고립 잡티 제거: 4방향 이웃이 모두 다른 키면 가장 많은 이웃 키로
    for (x,y),k in list(keys.items()):
        nb=[keys.get((x+dx,y+dy)) for dx,dy in((1,0),(-1,0),(0,1),(0,-1))]
        nb=[n for n in nb if n]
        if len(nb)>=3 and k not in nb:
            keys[(x,y)]=max(set(nb),key=nb.count)
    if selout:
        out={}
        for (x,y),k in keys.items():
            edge=any((x+dx,y+dy) not in keys for dx,dy in((1,0),(-1,0),(0,1),(0,-1)))
            out[(x,y)]=DARK[k] if edge else k
        keys=out
    return keys

SHEETS = os.path.join(ROOT, 'docs/concept/sheets')
OUT = os.path.join(ROOT, 'public/art/customers')
# 손님은 장면(320×180)의 2배 촘촘한 화면 해상도(640×360)로 그린다. 장면 해상도로 줄이면 눈·코·입이 1~2도트가 되어 사라진다.
DENSITY = 2
SCALE = 0.15 * DENSITY  # 시트 1344px → 약 400px. 머리~허리가 화면에서 약 160px(장면 기준 80px)
COUNTER_Y = 132 * DENSITY
CUSTOMER_X = 160 * DENSITY
HANDS_ROWS = 10 * DENSITY  # 카운터 위 손은 숨쉴 때 움직이지 않는다
SHEET_IDS = {
    'a': ['hanyeoreum', 'kang', 'jin', 'oh'],
    'b': ['cha', 'park', 'yoon', 'seojin'],
    'c': ['marsh', 'faceless', None, None],
    'actor': [None, None, None, 'actor'],  # 가면 배우: 시트 c의 사람 같은 얼굴을 밋밋한 하얀 가면으로 바꾸고 키를 늘렸다
    # 확장(docs/EXPANSION.md): 오후 7명 + 새벽 사람형 6명. 같은 배율·같은 톤 맞춤(시트 a 기준)으로 들어간다
    'd': ['ma', None, 'hwangbo', 'jamie'],
    'rain': [None, None, 'do', None],  # 도민혁: 시트 d에 접이식 우산과 젖은 어깨를 더하고, 젖은 쪽이 본인의 왼쪽이 되게 좌우를 뒤집었다
    'e': ['song', 'lee', 'jung', None],
    'f': ['mirror', None, None, None],
    # 1일차 이야기로 바뀐 진영숙(docs/concept/v2-kept, 힉스필드에서 시트 a를 고친 것): 목걸이를 맡긴 뒤 / 검은 진주 귀걸이
    'jin-bare': [None, None, 'jin_bare', None],
    'jin-black': [None, None, 'jin_black', None],
    # 숨겨 판 물건을 걸치고 다시 온 밤손님(docs/SCRIPT_V2_DAY2.md S30): 장갑을 낀 백설 / 젖은 목걸이를 건 마시
    'back-baek': [None, None, 'baek_gloves', None],
    'back-marsh': ['marsh_necklace', None, None, None],
    # 사람처럼 멀쩡하던 밤손님을 크리처로 바꾼 시트(힉스필드에서 위 시트를 고친 것). 옛 시트(c·e·f·g)는 그 출발점으로 남긴다
    'night-c': [None, None, 'baek', None],  # 마시는 원래 스탠딩(시트 c)을 그대로 쓴다(사용자 지시) / 백설: 눈으로 깎은 얼굴. 옷과 손은 컷씬과 같다
    'night-e': [None, None, None, 'heosu'],  # 허수: 짚으로 엮은 사람. 눈가와 입이 실로 꿰매져 있다
    'night-f': [None, 'sleeper', 'cats', 'rain'],  # 달 머리 아이 / 고양이 아홉 마리에 파묻힌 노파 / 빗물로 된 손님
    # 3일차: 회색 원피스의 얼굴 없는 여자(시트 c에서 코트만 바꿈) / 벽 모서리에서 나온 개 / 매듭 없는 넥타이를 목에 건 허수(시트 night-e에 넥타이만 더함)
    'dress': [None, 'faceless_dress', None, None],
    'corner': [None, None, None, 'corner'],
    'tie': [None, None, None, 'heosu_tie'],
    # 숨겨 판 물건을 들고 다시 온 3일차 밤손님: 잠옷을 안은 달 머리 아이 / 시계를 문 개
    'sleeper-pajama': [None, 'sleeper_pajama', None, None],
    'corner-watch': [None, None, None, 'corner_watch'],
    # 5일차: 안경사·꽃집·보컬 트레이너 / 원통을 든 날개 손님(docs/concept/v2-09) / 숨겨 판 망토를 걸친 배우와 우산을 편 비 손님
    'h': ['yeom', 'bang', 'noh'],
    'cylinder': ['cylinder'],
    'actor-cape': [None, None, None, 'actor_cape'],
    'rain-umbrella': [None, None, None, 'rain_umbrella'],
    # 6일차: 변호사·영상 찍는 손님·퇴직 교사 / 선글라스를 쓴 유리 얼굴 신사·나무둥치 노인·두 겹으로 어긋난 메아리 / 숨겨 판 가방을 걸친 원통 손님과 열쇠를 쥔 노파
    'i': ['gitae', 'jang', 'shin'],
    'night-h': ['shades', 'sprout', 'echo'],
    'cylinder-case': ['cylinder_case'],
    'cats-key': [None, None, 'cats_key', None],
    'night-h-again': ['shades_again', 'sprout_again', 'echo_again'],  # 7일차 밤에 다시 온 세 손님: 안경을 겹쳐 쓴 신사 / 토분을 안은 노인 / 이어폰을 꽂은 메아리
    'night-g': ['nametag', 'nametag_2', 'nametag_3', 'nametag_4'],  # 명찰을 단 손님: 이음매가 드러난 마네킹. 방문마다 다른 어드바이저
    # 7일차: 새 하얀 코트를 입은 한서진(시트 b에서 옷만 바꿈) / 브로치 없이 가방을 멘 황보선(시트 d를 고친 것) / 이름 칸이 빈 명찰을 단 손님(시트 g를 고친 것) / 거울 속 손님과 금이 간 거울
    'seojin-white': [None, None, None, 'seojin_white'],
    'hwangbo-bag': [None, None, 'hwangbo_bag', None],
    'tag': [None, 'nametag_blank', None, None],
    'glass': ['mirror_coat', 'mirror_crack'],
}
BLINK_KEEP = {'jin', 'lee', 'yeom', 'bang', 'noh', 'gitae', 'jang', 'shin'}  # 눈 상자 안에 머리카락이나 눈썹이 걸리는 손님: 달라지지 않은 곳은 건드리지 않는다
BLINK_FROM = {'jin_bare': 'jin', 'jin_black': 'jin', 'seojin_white': 'seojin', 'hwangbo_bag': 'hwangbo'}  # 같은 자리·같은 크기의 변형: 눈 감은 덧그림을 원래 그림에서 가져온다
NO_BLINK = {'faceless_dress', 'corner', 'heosu_tie', 'marsh', 'marsh_necklace', 'faceless', 'actor', 'actor_cape', 'sleeper', 'sleeper_pajama', 'corner_watch', 'cylinder', 'rain_umbrella', 'shades', 'sprout', 'echo', 'cylinder_case', 'cats_key', 'shades_again', 'sprout_again', 'echo_again', 'nametag_blank', 'mirror_coat', 'mirror_crack'}  # 마시: 눈꺼풀이 없다. 얼굴 없는 여자·가면 배우: 눈이 안 보인다. 잠든 아이: 늘 감고 있다. 크리처 시트에는 눈 감은 그림이 없어 모두 깜빡이지 않는다
TAUPE_OK = {'heosu', 'heosu_tie', 'sprout', 'sprout_again'}  # 피부가 없는 짚과 나무껍질만 베이지를 쓴다
# 사람 피부색을 쓰지 않는 크리처: 위에서부터 이 비율까지. 마시는 얼굴만이다(손은 컷씬과 같은 색)
NO_SKIN = {'heosu': 1, 'heosu_tie': 1, 'corner': 1, 'corner_watch': 1, 'actor': 1, 'actor_cape': 1, 'cylinder': 1, 'shades': 1, 'sprout': 1, 'echo': 1, 'shades_again': 1, 'sprout_again': 1, 'echo_again': 1, 'nametag': 1, 'nametag_2': 1, 'nametag_3': 1, 'nametag_4': 1, 'nametag_blank': 1, 'mirror_coat': 1, 'mirror_crack': 1}
STILL = {'mirror_coat', 'mirror_crack'}  # 거울 틀은 숨을 쉬지 않는다
SKIN_KEYS = {'skin-a', 'skin-b', 'skin-c'}


def bg_color(im):
    px = im.load()
    corners = [px[2, 2], px[im.width - 3, 2], px[2, im.height - 3], px[im.width - 3, im.height - 3]]
    return tuple(sorted(c[i] for c in corners)[1] for i in range(3))


def mask_of(im, bg, tol=26):
    w, h = im.size
    px = im.load()
    return [[max(abs(px[x, y][i] - bg[i]) for i in range(3)) > tol for x in range(w)] for y in range(h)]


def components(mask, w, h, x0, x1):
    seen = set()
    comps = []
    for y in range(h):
        for x in range(x0, x1):
            if mask[y][x] and (x, y) not in seen:
                q = deque([(x, y)]); seen.add((x, y)); comp = []
                while q:
                    cx, cy = q.popleft(); comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if x0 <= nx < x1 and 0 <= ny < h and mask[ny][nx] and (nx, ny) not in seen:
                            seen.add((nx, ny)); q.append((nx, ny))
                comps.append(comp)
    return comps


def fill_holes(keep, w, h, max_hole=120):
    outside = set()
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if (x, y) not in keep: outside.add((x, y)); q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if (x, y) not in keep and (x, y) not in outside: outside.add((x, y)); q.append((x, y))
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in keep and (nx, ny) not in outside:
                outside.add((nx, ny)); q.append((nx, ny))
    # 바깥과 이어지지 않은 빈칸 중 작은 것(옷 사이 틈 등)만 채운다. 큰 빈칸은 배경이 맞다.
    holes = {(x, y) for y in range(h) for x in range(w) if (x, y) not in outside and (x, y) not in keep}
    filled = set(keep)
    seen = set()
    for p in holes:
        if p in seen: continue
        q = deque([p]); seen.add(p); comp = [p]
        while q:
            cx, cy = q.popleft()
            for n in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                if n in holes and n not in seen: seen.add(n); q.append(n); comp.append(n)
        if len(comp) <= max_hole: filled.update(comp)
    return filled


def despeckle(keys, passes=2):
    """4방향 이웃 중 3개 이상이 같은 키인데 자기만 다르면 그 키로 바꾼다."""
    for _ in range(passes):
        nxt = dict(keys)
        for (x, y), k in keys.items():
            nb = [keys.get((x + dx, y + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            nb = [n for n in nb if n]
            if nb:
                top = max(set(nb), key=nb.count)
                if top != k and nb.count(top) >= 3:
                    nxt[(x, y)] = top
        keys = nxt
    return keys


def convert_limited(img, mask, x0, x1, allowed=None, max_keys=12, taupe=False, no_skin=0):
    """팔레트 매핑 후, 캐릭터에서 많이 쓰인 키 max_keys개만 남겨 다시 매핑한다(드문 색 얼룩 제거).
    눈 감은 프레임은 열린 프레임의 키 집합(allowed)을 그대로 써서 색이 어긋나지 않게 한다."""
    w, h = img.size
    ip = img.load()
    ys = [y for y in range(h) if any(mask[y][x0:x1])]
    cold = min(ys) + no_skin * (max(ys) + 1 - min(ys))  # 이 줄 위로는 피부색을 쓰지 않는다
    raw = {(x, y): nearest(ip[x, y], taupe=taupe, skin=y >= cold) for y in range(h) for x in range(x0, x1) if mask[y][x]}
    if allowed is None:
        counts = {}
        for k in raw.values(): counts[k] = counts.get(k, 0) + 1
        allowed = sorted(counts, key=counts.get, reverse=True)[:max_keys]
    keys = {}
    for (x, y), k in raw.items():
        if k in allowed:
            keys[(x, y)] = k
        else:
            lc = lab(ip[x, y])
            keys[(x, y)] = min([a for a in allowed if y >= cold or a not in SKIN_KEYS] or allowed, key=lambda a: sum((lc[i] - L[a][i]) ** 2 for i in range(3)))
    keys = despeckle(keys)
    out = {}
    for (x, y), k in keys.items():
        edge = any((x + dx, y + dy) not in keys for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        out[(x, y)] = DARK[k] if edge else k
    return out, allowed


_REF_STATS = None


def char_stats(img, alpha):
    """시트에서 캐릭터 픽셀(알파 높음)의 채널별 평균·표준편차"""
    ip, ap = img.load(), alpha.load()
    vals = [ip[x, y] for y in range(img.height) for x in range(img.width) if ap[x, y] > 230]
    out = []
    for c in range(3):
        v = [p[c] for p in vals]; m = sum(v) / len(v)
        out.append((m, (sum((x - m) ** 2 for x in v) / len(v)) ** 0.5))
    return out


def match_to(img, src_stats, ref_stats):
    """시트끼리 톤을 맞춘다(채널별 평균·표준편차를 1번 시트에 맞춤). 시트마다 피부가 한 톤씩 달라지는 것을 막는다."""
    lut = []
    for c in range(3):
        (ms, ss), (mr, sr) = src_stats[c], ref_stats[c]
        lut += [max(0, min(255, round((v - ms) / (ss or 1) * sr + mr))) for v in range(256)]
    return img.point(lut)


# 확장 시트는 시트마다 피부가 한 톤 어둡게 나와서(옷 색이 달라 전체 톤 맞춤만으로는 피부가 밀린다),
# 피부처럼 보이는 픽셀만 시트 a의 피부 평균색으로 옮긴다. 기존 시트(a·b·c)는 건드리지 않는다.
SKIN_FIX = {'d', 'hwangbo-bag', 'rain', 'e', 'f', 'h', 'i'}
SKIN_EACH = {'i'}  # 시트 안에서도 피부가 서로 다른 시트: 사람마다 따로 옮긴다
POT_DARK = (0x84, 0x5d, 0x5c)  # 환경 램프 oxl: 진열 물건의 토분과 같은 그늘색
TONE_FROM = {'night-h': 'c', 'night-h-again': 'c', 'cylinder-case': 'c', 'cats-key': 'f', 'actor': 'c', 'actor-cape': 'c', 'cylinder': 'c', 'rain-umbrella': 'f', 'corner-watch': 'c', 'sleeper-pajama': 'f', 'rain': 'd', 'dress': 'c', 'corner': 'c', 'tie': 'e', 'back-baek': 'c', 'back-marsh': 'c', 'night-c': 'c', 'night-e': 'e', 'night-f': 'f', 'night-g': 'g', 'tag': 'g', 'seojin-white': 'b', 'hwangbo-bag': 'd', 'glass': 'f'}
# 옆 칸으로 조금 넘어간 인물의 가로 범위(시트 폭 비율)
SPAN = {'cats': (0.476, 0.744), 'cats_key': (0.476, 0.744), 'rain_umbrella': (0.69, 1)}
_REF_SKIN = None
DROP = {'cats_key': 12}  # 손 아래로 늘어진 물건이 카운터 위에 놓이게 그만큼 내려 그린다


def skin_like(c):
    Lc, A, B = lab(c)
    return 35 < Lc < 92 and 4 < A < 30 and 6 < B < 35


def skin_zone(img, alpha, n, max_dist=8):
    """칸마다 피부처럼 보이는 픽셀을 덩어리로 묶고, 그 인물 얼굴 피부(위 35%)와 색이 가까운 덩어리만 피부로 본다.
    손은 얼굴과 색 거리 1~3, 베이지 옷은 15 이상이라 옷이 피부색으로 바뀌지 않는다. 얼굴이 피부색이 아닌 인물은 건너뛴다."""
    ip, ap = img.load(), alpha.load(); w, h = img.size; col = w / n
    zone = set()
    for i in range(n):
        x0, x1 = int(i * col), int((i + 1) * col)
        ys = [y for y in range(h) if any(ap[x, y] > 230 for x in range(x0, x1, 2))]
        if not ys: continue
        top, bot = min(ys), max(ys); hh = bot - top
        sk = {(x, y) for y in range(top, bot + 1) for x in range(x0, x1) if ap[x, y] > 230 and skin_like(ip[x, y])}
        face = [ip[x, y] for (x, y) in sk if y < top + hh * 0.35]
        if len(face) < 30: continue
        fm = lab(tuple(sum(p[j] for p in face) / len(face) for j in range(3)))
        seen = set()
        for p0 in sk:
            if p0 in seen: continue
            q = deque([p0]); seen.add(p0); comp = [p0]
            while q:
                cx, cy = q.popleft()
                for nb in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if nb in sk and nb not in seen: seen.add(nb); q.append(nb); comp.append(nb)
            m = lab(tuple(sum(ip[x, y][j] for x, y in comp) / len(comp) for j in range(3)))
            if math.dist(m, fm) < max_dist: zone.update(comp)
    return zone


def skin_mean(img, alpha, zone=None):
    ip, ap = img.load(), alpha.load()
    v = [ip[x, y] for (x, y) in zone] if zone is not None else [ip[x, y] for y in range(img.height) for x in range(img.width) if ap[x, y] > 230 and skin_like(ip[x, y])]
    return tuple(sum(p[i] for p in v) / len(v) for i in range(3)) if v else None


def shift_skin(img, src, ref, zone=None):
    d = [ref[i] - src[i] for i in range(3)]
    out = img.copy(); op = out.load()
    for y in range(img.height):
        for x in range(img.width):
            c = op[x, y]
            if (zone is None or (x, y) in zone) and skin_like(c):
                op[x, y] = tuple(max(0, min(255, round(c[i] + d[i]))) for i in range(3))
    return out


def skin_each(img, alpha, zone, n):
    for i in range(n):
        part = {(x, y) for x, y in zone if int(x * n / img.width) == i}
        m = skin_mean(img, alpha, part)
        if m: img = shift_skin(img, m, _REF_SKIN, part)
    return img


STRAW = {'heosu', 'heosu_tie'}  # 짚으로 엮은 살: 엮은 결이 뭉개지지 않게 또렷이 줄이고 밝기만 보고 짚색에 맞춘다
STRAW_RAMP = ((24, 'shadow'), (37, 'hair'), (50, 'brass-dark'), (63, 'brass'), (999, 'brass-light'))


def weave(keys, sharp):
    px = sharp.load()
    for (x, y), k in keys.items():
        l, a, b = lab(px[x, y])
        near_straw = any(lab(px[x + dx, y + dy])[2] > 24 for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)))
        edge = any((x + dx, y + dy) not in keys for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        if near_straw and not edge and b > 12: keys[(x, y)] = next(n for m, n in STRAW_RAMP if l < m)
    return keys


UNTAN = {'hwangbo-bag'}  # 황갈색 코트: 시트 d에서 온 스탠딩과 컷씬처럼 회색으로


def untan(img):
    out = img.copy(); op = out.load()
    for y in range(img.height):
        for x in range(img.width):
            if 0.53 < y / img.height < 0.8 and 38 < lab(op[x, y])[0] < 62: op[x, y] = (round(sum(op[x, y]) / 3),) * 3  # 목 아래, 손 위
    return out


def process_sheet(key, ids, manifest):
    opened = Image.open(os.path.join(SHEETS, f'sheet-{key}-open.png')).convert('RGB')
    size = (round(opened.width * SCALE), round(opened.height * SCALE))
    small = opened.resize(size, Image.BOX)
    if key in UNTAN: small = untan(small)
    global _REF_STATS
    alpha_full = os.path.join(SHEETS, f'sheet-{key}-alpha.png')
    if os.path.exists(alpha_full):
        a_small = Image.open(alpha_full).convert('L').resize(size, Image.BOX)
        st = char_stats(small, a_small)
        if key in TONE_FROM:
            # 고치기 전 시트와 같은 만큼만 톤을 옮긴다. 크리처의 색(물고기 회색, 삼베)이 평균에 끌려가지 않는다
            b = TONE_FROM[key]
            st = char_stats(*(Image.open(os.path.join(SHEETS, f'sheet-{b}-{n}.png')).convert(m).resize(size, Image.BOX) for n, m in (('open', 'RGB'), ('alpha', 'L'))))
        global _REF_SKIN
        if _REF_STATS is None:
            _REF_STATS = st
            _REF_SKIN = skin_mean(small, a_small)
        else:
            small = match_to(small, st, _REF_STATS)
        if key in SKIN_FIX and _REF_SKIN:
            zone = skin_zone(small, a_small, len(ids))
            if key in SKIN_EACH: small, zone = skin_each(small, a_small, zone, len(ids)), set()
            src_skin = skin_mean(small, a_small, zone)
            if src_skin:
                small = shift_skin(small, src_skin, _REF_SKIN, zone)
                print(key, 'skin', [round(v) for v in src_skin], '->', [round(v) for v in _REF_SKIN])
    closed_path = os.path.join(SHEETS, f'sheet-{key}-closed.png')
    small_closed = Image.open(closed_path).convert('RGB').resize(size, Image.BOX) if os.path.exists(closed_path) else None
    if small_closed is not None and key != 'a' and os.path.exists(alpha_full):
        small_closed = match_to(small_closed, char_stats(small_closed, a_small), _REF_STATS)
        if key in SKIN_FIX and _REF_SKIN:
            czone = skin_zone(small_closed, a_small, len(ids))
            if key in SKIN_EACH: small_closed, czone = skin_each(small_closed, a_small, czone, len(ids)), set()
            cs = skin_mean(small_closed, a_small, czone)
            if cs: small_closed = shift_skin(small_closed, cs, _REF_SKIN, czone)
    w, h = size
    alpha_path = os.path.join(SHEETS, f'sheet-{key}-alpha.png')
    if os.path.exists(alpha_path):
        ap = Image.open(alpha_path).convert('L').resize(size, Image.BOX).load()
        color_mask = mask_of(small, bg_color(small), tol=18)
                # 알파가 확실하면 캐릭터. 애매한 가장자리(96~230)는 시트 배경색과 달라야 캐릭터로 본다
        mask = [[ap[x, y] > 230 or (ap[x, y] >= 96 and color_mask[y][x]) for x in range(w)] for y in range(h)]
    else:
        mask = mask_of(small, bg_color(small))
    col = w / len(ids)
    for i, cid in enumerate(ids):
        if cid is None: continue
        x0, x1 = (int(f * w) for f in SPAN[cid]) if cid in SPAN else (int(i * col), int((i + 1) * col))
        comps = sorted(components(mask, w, h, x0, x1), key=len, reverse=True)
        keep = {p for c in comps if len(c) >= 0.2 * len(comps[0]) for p in c}
        keep = fill_holes(keep, w, h)
        cmask = [[(x, y) in keep for x in range(w)] for y in range(h)]
        keys, allowed = convert_limited(small, cmask, x0, x1, taupe=cid in TAUPE_OK, no_skin=NO_SKIN.get(cid, 0))
        ckeys = convert_limited(small_closed, cmask, x0, x1, allowed)[0] if small_closed and cid not in NO_BLINK and cid not in BLINK_FROM else None
        if cid in STRAW:
            keys = weave(keys, opened.resize(size, Image.LANCZOS).filter(ImageFilter.UnsharpMask(1, 90, 0)))
            if ckeys: ckeys = weave(ckeys, Image.open(closed_path).convert('RGB').resize(size, Image.LANCZOS).filter(ImageFilter.UnsharpMask(1, 90, 0)))
        if cid == 'sprout_again': keys = {p: {'brass': 'skin-b', 'brass-dark': 'pot', 'rose-dark': 'bone', 'wine-dark': 'hair'}.get(k, k) for p, k in keys.items()}  # 품에 안은 토분은 진열 물건과 같은 흙색이고 라벨은 젖은 종이색이다
        xs = [x for x, _ in keys]; ys = [y for _, y in keys]
        bx0, by0, bx1, by1 = min(xs), min(ys), max(xs) + 1, max(ys) + 1
        sw, sh = bx1 - bx0, by1 - by0
        sprite = Image.new('RGBA', (sw, sh), (0, 0, 0, 0))
        blink = Image.new('RGBA', (sw, sh), (0, 0, 0, 0))
        sp, bp = sprite.load(), blink.load()
        for (x, y), k in keys.items():
            sp[x - bx0, y - by0] = (POT_DARK if k == 'pot' else cols[k]) + (255,)
        # 깜빡임: 눈 두 곳만. 눈 높이(위 15~45%), 가운데 70% 폭에서 달라진 픽셀을 모아
        # 가장 큰 덩어리 두 개(양쪽 눈)를 찾고, 그 상자 안만 눈 감은 프레임으로 바꾼다.
        # 그 밖에서 미세하게 달라진 픽셀은 버린다(얼룩 방지).
        blink_px = 0
        if ckeys:
            cx0, cx1 = bx0 + sw * 0.15, bx0 + sw * 0.85
            changed = {(x, y) for (x, y), k in keys.items()
                       if sh * 0.15 < (y - by0) < sh * 0.45 and cx0 <= x < cx1 and ckeys.get((x, y), k) != k}
            blobs, seen = [], set()
            for p0 in changed:
                if p0 in seen: continue
                q = deque([p0]); seen.add(p0); blob = [p0]
                while q:
                    px, py = q.popleft()
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            n = (px + dx, py + dy)
                            if n in changed and n not in seen:
                                seen.add(n); q.append(n); blob.append(n)
                blobs.append(blob)
            # 눈 후보: 크기 6 이상. 양쪽 눈은 높이가 비슷하고 좌우로 떨어져 있으므로,
            # 큰 덩어리 6개 중 세로 중심이 가장 가깝고 가로로 떨어진 한 쌍을 고른다.
            cands = [b for b in sorted(blobs, key=len, reverse=True)[:6] if len(b) >= 6]
            cy = lambda b: sum(y for _, y in b) / len(b)
            cxm = lambda b: sum(x for x, _ in b) / len(b)
            best, score = cands[:2], None
            for a_ in range(len(cands)):
                for b_ in range(a_ + 1, len(cands)):
                    A, B = cands[a_], cands[b_]
                    gap = abs(cxm(A) - cxm(B))
                    if gap < sw * 0.12: continue
                    sc = abs(cy(A) - cy(B)) - 0.05 * (len(A) + len(B))
                    if score is None or sc < score: best, score = [A, B], sc
            eyes = best
            # 눈 감은 시트의 눈 부분을 쓰되, 그 안의 피부는 얼굴 대표 피부색 하나로 통일한다(얼룩 방지).
            # 눈꺼풀 선 같은 피부 아닌 픽셀만 시트에서 가져온다.
            SKIN = {'skin-a', 'skin-b', 'skin-c'}
            for b in eyes:
                ex0 = min(x for x, _ in b) - 1; ex1 = max(x for x, _ in b) + 2
                ey0 = min(y for _, y in b) - 1; ey1 = max(y for _, y in b) + 2
                skin_counts = {}
                for y in range(ey0 - 4, ey1 + 4):
                    for x in range(ex0 - 4, ex1 + 4):
                        k = keys.get((x, y))
                        if k in SKIN: skin_counts[k] = skin_counts.get(k, 0) + 1
                if not skin_counts:  # 살색이 없는 손님: 눈 감은 그림을 그대로 덮는다
                    for y in range(ey0, ey1):
                        for x in range(ex0, ex1):
                            if ckeys.get((x, y), keys.get((x, y))) != keys.get((x, y)): bp[x - bx0, y - by0] = cols[ckeys[(x, y)]] + (255,); blink_px += 1
                    continue
                skin = max(skin_counts, key=skin_counts.get)
                # 뜬 눈 선 색: 기본 이미지의 눈 영역에서 가장 많이 쓰인 어두운(피부·흰자 아닌) 색
                LIGHT = {'paper', 'bone'}
                line_counts = {}
                for y in range(ey0, ey1):
                    for x in range(ex0, ex1):
                        k = keys.get((x, y))
                        if k and k not in SKIN and k not in LIGHT and L[k][0] < L[skin][0] - 25:
                            line_counts[k] = line_counts.get(k, 0) + 1
                line = max(line_counts, key=line_counts.get) if line_counts else 'dusk'
                for y in range(ey0, ey1):
                    for x in range(ex0, ex1):
                        if (x, y) not in keys or (x, y) not in ckeys: continue
                        ck = ckeys[(x, y)]
                        if cid in BLINK_KEEP and ck == keys[(x, y)] and ck not in ('skin-a', 'skin-b'): continue
                        # 피부는 대표 피부색 하나로, 눈꺼풀 선은 뜬 눈 선과 같은 색으로
                        ck = skin if ck in SKIN or ck in LIGHT else line
                        if ck != keys[(x, y)]:
                            bp[x - bx0, y - by0] = cols[ck] + (255,)
                            blink_px += 1
        sprite.save(os.path.join(OUT, f'{cid}.png'))
        entry = {'x': CUSTOMER_X - sw // 2, 'y': COUNTER_Y + 2 - sh + DROP.get(cid, 0), 'w': sw, 'h': sh,
                 'breathSplit': sh if cid in STILL else sh - HANDS_ROWS, 'blink': False}
        if blink_px:
            blink.save(os.path.join(OUT, f'{cid}.blink.png'))
            entry['blink'] = True
        if cid in BLINK_FROM:
            Image.open(os.path.join(OUT, f'{BLINK_FROM[cid]}.blink.png')).save(os.path.join(OUT, f'{cid}.blink.png'))
            entry['blink'] = True
        manifest[cid] = entry
        print(cid, entry, 'blink px', blink_px)


def outside_colour(manifest):
    """바깥에서 온 색: 팔레트에 맞추지 않는 유일한 손님(DESIGN_SYSTEM.md). 줄이고 형광 열두 색으로만 정리한다"""
    import colorsys
    neon = [tuple(round(255 * v) for v in colorsys.hls_to_rgb(h / 12, 0.55, 1)) for h in range(12)]
    im = Image.open(os.path.join(SHEETS, 'colour-cut.png')).convert('RGBA')
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width * 176 / im.height), 176), Image.BOX)
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            px[x, y] = min(neon, key=lambda n: (n[0] - r) ** 2 + (n[1] - g) ** 2 + (n[2] - b) ** 2) + (255,) if a > 110 else (0, 0, 0, 0)
    im.save(os.path.join(OUT, 'colour.png'))
    manifest['colour'] = {'x': CUSTOMER_X - im.width // 2, 'y': COUNTER_Y + 2 - im.height, 'w': im.width, 'h': im.height, 'breathSplit': im.height, 'blink': False}
    print('colour', manifest['colour'])


if __name__ == '__main__':
    import sys
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]  # 시트 이름을 주면 그 시트만 다시 만든다
    if only: manifest = json.load(open(os.path.join(OUT, 'manifest.json')))
    else:
        for f in os.listdir(OUT):
            os.remove(os.path.join(OUT, f))
        manifest = {}
    for key, ids in SHEET_IDS.items():
        # 첫 시트(a)가 톤의 기준이다. 일부만 다시 만들 때도 먼저 읽어야 톤이 어긋나지 않는다
        if only and key not in only and _REF_STATS is not None: continue
        process_sheet(key, ids, manifest)
    if not only or 'colour' in only: outside_colour(manifest)
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1, ensure_ascii=False)
