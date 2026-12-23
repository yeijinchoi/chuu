"""게임 대사와 대본(docs/SCRIPT_V2_DAY1~6.md, REVISIT.md)을 양쪽으로 견준다.
  python3 tools/check_script.py
- 게임에만 있는 글: 대본에 없는 대사·지문 (편집기로 고쳤거나 새로 쓴 글)
- 대본에만 있는 글: 대본의 대사·지문 중 게임 데이터에 없는 것 (아직 안 옮긴 갈래)
DAY6의 S130 다시 온 모습은 7일차 밤에 쓰는 글이라 남는 것이 정상이다.
테스트에는 넣지 않는다. 편집기로 대사를 고치면 어긋나는 것이 정상이다.
"""
import json, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
read = lambda p: open(os.path.join(ROOT, p), encoding='utf8').read()
norm = lambda s: re.sub(r'^\d+\. |[\s"“”‘’\'.…,]|\*\*|`|\\', '', re.sub(r'^\(속마음\)|^[^:]{1,8}: ', '', s.strip().lstrip('>').strip()))

def texts(node, path=''):
    if isinstance(node, str):
        if not re.fullmatch(r'[a-z0-9_]+|\d\d:\d\d', node): yield path, node
    elif isinstance(node, list):
        for i, x in enumerate(node): yield from texts(x, f'{path}/{i}')
    elif isinstance(node, dict):
        for k, x in node.items(): yield from texts(x, f'{path}/{k}')

DOCS = ('DAY1', 'DAY2', 'DAY3', 'DAY4', 'DAY5', 'DAY6', 'REVISIT')
NAMES = '한여름|강도윤|진영숙|백설|마시(?: 씨)?|주인공|로즈|서윤|오미란|윤재희|박정호|허수|차은호|송하람|도민혁|이복순|제이미|마은재|염가람|방미경|노가영|오기태|장민서|신경희|신사|할머니|메아리|원통 손님|원통 속 목소리|노파|배우|비 손님|아이|여자|나'
game = [t for f in ('people', 'story', 'kept') for t in texts(json.loads(read(f'src/data/{f}.json')), f)]
clean = norm(re.sub(r'\{[^}]*\}', '', ''.join(read(f'docs/SCRIPT_V2_{d}.md') for d in DOCS)))
flat = re.sub(r'\n', '', clean)
only_game = [(p, t) for p, t in game if len(norm(t)) > 3 and norm(re.sub(r'\{[^}]*\}', '', t)) not in flat]
body = norm(' '.join(re.sub(r'\{[^}]*\}', '', t) for _, t in game))
only_script = []
for d in DOCS:
    for n, line in enumerate(read(f'docs/SCRIPT_V2_{d}.md').split('\n'), 1):
        line = re.sub(r'^\s*- [^:>]{1,20}: (?=>)', '', line)
        m = re.match(r'\s*(?:> ?|\(속마음\) |(?:' + NAMES + r'): )(.+)', line)
        t = norm(re.sub(r'\{[^}]*\}', '', line))
        if m and len(t) > 5 and t not in body: only_script.append((f'{d}:{n}', line.strip()))
print(f'게임에만 있는 글 {len(only_game)}개'); [print('  ', p, '|', t) for p, t in only_game]
print(f'대본에만 있는 글 {len(only_script)}개'); [print('  ', n, '|', t) for n, t in only_script]
