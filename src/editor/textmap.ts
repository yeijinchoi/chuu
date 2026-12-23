/**
 * 문구 편집기의 핵심 로직 (DOM 없음).
 * 데이터 JSON 여섯 개(UI 문구·손님·이야기·보관품·상품·문자)에서 "사람이 읽는 글"만 골라 낱개(Leaf)로 펼치고, 낱개마다 고유한 경로 id를 준다.
 * 편집 내용은 { 경로 id: 새 글 } 패치로 저장·내보내기·게임 미리보기에 쓰인다.
 */

export type FileId = 'strings' | 'people' | 'story' | 'kept' | 'products' | 'templates';
export const FILE_IDS: readonly FileId[] = ['strings', 'people', 'story', 'kept', 'products', 'templates'];
export const FILE_NAMES: Record<FileId, string> = {
  strings: 'strings.ko.json',
  people: 'people.json',
  story: 'story.json',
  kept: 'kept.json',
  products: 'products.json',
  templates: 'templates.json',
};

export type DataSet = Record<FileId, unknown>;

/** 글이 아닌 키(식별자·분류·시각). 영어 소문자로만 된 값(손님 id, 정답 선택지 …)은 아래에서 따로 거른다 */
const SKIP_KEYS = new Set(['id', 'category', 'color', 'time', 'owner', 'fitMenu', 'menu']);

export interface Leaf {
  file: FileId;
  /** 경로 조각: 객체 키, 배열 안의 id 있는 항목은 그 id, 그 밖의 배열 항목은 "#번호" */
  path: string[];
  text: string;
}

export const leafId = (file: FileId, path: readonly string[]): string => `${file}/${path.join('/')}`;

export function splitId(id: string): { file: FileId; path: string[] } | null {
  const i = id.indexOf('/');
  if (i < 0) return null;
  const file = id.slice(0, i) as FileId;
  if (!FILE_IDS.includes(file)) return null;
  return { file, path: id.slice(i + 1).split('/') };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function segmentOf(item: unknown, index: number): string {
  if (isObj(item) && (typeof item.id === 'string' || typeof item.id === 'number')) return String(item.id);
  return `#${index}`;
}

/** 파일 하나에서 글 낱개를 모은다 (문서 순서 그대로) */
export function collectLeaves(file: FileId, data: unknown): Leaf[] {
  const out: Leaf[] = [];
  const walk = (node: unknown, path: string[]): void => {
    if (typeof node === 'string') {
      const ident = file !== 'strings' && /^[a-z][a-z0-9_]*$/.test(node);
      if (node !== '' && !ident) out.push({ file, path, text: node });
      return;
    }
    if (Array.isArray(node)) { node.forEach((item, i) => walk(item, [...path, segmentOf(item, i)])); return; }
    if (isObj(node)) for (const [k, v] of Object.entries(node)) if (file === 'strings' || !SKIP_KEYS.has(k)) walk(v, [...path, k]);
  };
  walk(data, []);
  return out;
}

export function collectAll(data: DataSet): Leaf[] {
  return FILE_IDS.flatMap((f) => collectLeaves(f, data[f]));
}

/** 경로로 노드를 찾는다. 없으면 undefined */
export function getAt(data: unknown, path: readonly string[]): unknown {
  let cur: unknown = data;
  for (const seg of path) {
    if (Array.isArray(cur)) {
      if (seg.startsWith('#')) cur = cur[Number(seg.slice(1))];
      else cur = cur.find((x) => isObj(x) && String(x.id) === seg);
    } else if (isObj(cur)) cur = cur[seg];
    else return undefined;
  }
  return cur;
}

/** 경로에 있는 문자열을 바꾼다. 문자열이 아니면 false */
export function setAt(data: unknown, path: readonly string[], value: string): boolean {
  if (path.length === 0) return false;
  const parent = getAt(data, path.slice(0, -1));
  const last = path[path.length - 1] as string;
  if (Array.isArray(parent)) {
    const i = last.startsWith('#') ? Number(last.slice(1)) : parent.findIndex((x) => isObj(x) && String(x.id) === last);
    if (typeof parent[i] !== 'string') return false;
    parent[i] = value;
    return true;
  }
  if (isObj(parent) && typeof parent[last] === 'string') {
    parent[last] = value;
    return true;
  }
  return false;
}

export type Patch = Record<string, string>;

/** 패치를 데이터에 제자리에서 적용한다. 적용한 수와, 찾지 못한 id를 돌려준다. */
export function applyPatch(data: Partial<DataSet>, patch: Patch): { applied: number; missing: string[] } {
  let applied = 0;
  const missing: string[] = [];
  for (const [id, text] of Object.entries(patch)) {
    const p = splitId(id);
    const root = p ? data[p.file] : undefined;
    if (p && root !== undefined && setAt(root, p.path, text)) applied++;
    else missing.push(id);
  }
  return { applied, missing };
}

/** "{name}" "{n}" 같은 자리표시자. 편집하다 지우면 게임에서 글자 그대로 나오지 않으므로 경고한다. */
export function placeholders(text: string): string[] {
  return [...new Set(text.match(/\{[a-zA-Z0-9_]+\}/g) ?? [])];
}

export function missingPlaceholders(original: string, edited: string): string[] {
  const now = new Set(placeholders(edited));
  return placeholders(original).filter((p) => !now.has(p));
}

/** 지문("> "로 시작) 여부: 손님 대사가 아니라 장면 묘사로 나온다 */
export const isNarration = (text: string): boolean => text.startsWith('> ');

// ------------------------------------------------------------------ 이름표

const nth = (seg: string | undefined): string => (seg?.startsWith('#') ? ` ${Number(seg.slice(1)) + 1}` : '');
const GREET = { bright: '밝게 인사했을 때', nod: '가볍게 고개만 숙였을 때', direct: '바로 용건을 물었을 때' };
const PROBE = { item: '품목을 물었을 때', use: '쓸 자리를 물었을 때', budget: '예산을 물었을 때', watch: '관찰했을 때' };
/** 손님 데이터의 첫 단계 키 → [소제목, 그 아래 키의 이름] */
export const PERSON_KEYS: Record<string, [string, Record<string, string>?]> = {
  name: ['기본'], contact: ['문자·연락처', { memo: '연락처 메모', good: '좋아하는 문자에 답장', ok: '보통 문자에 답장', bad: '싫어하는 문자에 답장', replyOn: '예식 날 답장' }],
  enter: ['입장'], greet: ['인사', GREET], serve: ['대접', { water: '탄산수', choco: '초콜릿', none: '내지 않았을 때', tea: '따뜻한 차' }], clue: ['접수 카드 단서'], probe: ['니즈 파악', PROBE],
  offer: ['제안', { perfect: '맞는 상품', near: '비슷한 상품', over: '예산을 넘는 상품', wrong: '다른 상품' }],
  close: ['클로징', { try: '시착', red: '빨간 상자', gold: '금색 상자', pay: '바로 결제' }], goldAfterUse: ['클로징'],
  gift: ['선물 카드', { ask: '묻는 말', yes: '넣어 드릴 때' }], addon: ['덧붙여 권하기', { cloth: '천 세트', case: '보관 상자' }],
  paid: ['결제'], keep: ['보관 접수', { ask: '맡기는 말', why: '어떤 물건인지 물었을 때', after: '접수 직후', plug: '충전기를 꽂을 때', card: '접수 카드' }],
  overnight: ['하루 보관'], pickup: ['산 물건을 찾으러 온 날', { enter: '입장', leave: '퇴장', handed: '다른 직원이 건넬 때' }], revisit: ['문자 받고 다시 온 날', { enter: '입장', small: '소품', paid: '결제', leave: '퇴장', on: '예식 날 입장' }], handover: ['다른 직원에게 넘어간 날', { enter: '입장', what: '접수 카드', after: '속마음' }],
  dress: ['새 코트로 갈아입기'], regular: ['단골 제안', { yes: '권했을 때', no: '권하지 않았을 때' }],
  drawer: ['서랍', { right: '맞는 물건', wrong: '다른 물건', none: '닫았을 때' }], talk: ['말 건네기'], mimic: ['말 건네기 (따라 했을 때)'], fit: ['시착 선택', { offer: '시착을 권했을 때', hand: '그대로 건넸을 때' }],
  pack: ['상자 준비', { red: '빨간 상자를 폈을 때', gold: '금색 상자를 폈을 때', none: '펴지 않았을 때' }],
  door: ['문밖 응대', { enter: '입장', tell: '사연을 말하고 판다', back: '돌려보낸다' }],
  tell: ['사연을 말하고 판다'], tellEmpty: ['사연을 말하고 판다'], tellAfter: ['사연을 말하고 판다'], broke: ['사연을 말하고 판다 (수칙을 어긴 밤)'], must: ['예산을 묻지 않았을 때'],
  boxed: ['상자를 펴 두었을 때', { tell: '사연을 말하고 판다', tellEmpty: '사연을 말하고 판다', hide: '숨기고 판다' }], leaveBy: ['퇴장', { back: '돌려보낸 뒤', hold: '둔 뒤' }], wipe: ['퇴장 (유리에 김이 남은 밤)'], hide: ['숨기고 판다'], back: ['돌려보낸다'], hold: ['둔다'],
  after: ['나간 뒤', { tell: '사연을 말하고 팔았을 때', hide: '숨기고 팔았을 때', back: '돌려보냈을 때' }], crack: ['거울의 금', { heal: '금이 아물 때', left: '금이 남았을 때', gone: '금이 사라졌을 때', clear: '금이 없을 때' }],
  again: ['반품된 다음 밤', { enter: '입장', door: '문밖 응대', tell: '사연을 말하고 판다', back: '돌려보낸다', hold: '둔다', pay: '놓고 간 값' }],
  pay: ['밤손님이 놓고 간 값'], leave: ['퇴장'], gone: ['퇴장 뒤 (사연을 말하고 팔았을 때)'],
};
const STORY_KEYS: Record<string, string> = {
  opening: '오프닝', arrive: '출근', note: '접객 매너 쪽지', phoneFound: '업무폰', phoneLocked: '업무폰', closing: '영업 종료', dawnNote: '새벽 근무 수칙', dawnNote2: '새벽 근무 수칙 (추가)', dawnNote3: '새벽 근무 수칙 (추가)', dawnNote4: '새벽 근무 수칙 (추가)', dawnNote5: '새벽 근무 수칙 (추가)', dawnNote6: '새벽 근무 수칙 (추가)', power: '업무폰 배터리', mine: '이름이 붙은 서랍', monday: '월요일 아침', excluded: '새벽 근무 제외', packLedger: '포장 장부', emptyNight: '아무도 오지 않는 밤',
  at0444: '04:44 문자', ledger: '정산 뒤', night: '정산 뒤', missed: '정산서', morning: '다음 날 아침',
};
const TOP_NAMES: Record<string, string> = {
  loading: '로딩', stage: '무대', unknown: '빈 칸', defaultPlayerName: '기본 이름', title: '타이틀', opening: '오프닝', frame: '프레임', hud: 'HUD', note: '쪽지 화면',
  stage_labels: '응대 단계 이름', stepper: '단계 표시', a11y: '접근성 라벨', mobile: '모바일', rotate: '화면 회전 안내', choices: '선택지 문구', display: '진열·서랍',
  card: '접수 카드', act: '태그 떼기', phone: '업무폰', notify: '알림', tips: '로즈의 쪽지와 팁', tipNames: '쪽지·팁 제목', guide: '로즈의 쪽지 화면', toast: '토스트', results: '정산서', returned: '반품 영수증', ending: '끝 화면', week: '주간 장부', caption: '자막 화면', coda: '마지막 화면', debug: '디버그',
};

export interface Label {
  /** 사이드바 묶음 (예: "손님 · 한여름") */
  group: string;
  /** 묶음 안의 소제목 (예: "니즈 파악") */
  section: string;
  /** 한 줄 이름 */
  name: string;
}

/** 낱개의 사람 말 이름표. 파일 데이터를 참조해 손님 이름 등을 붙인다. */
export function labelOf(leaf: Leaf, data: DataSet): Label {
  const p = leaf.path;
  const at = (i: number): string => p[i] ?? '';
  const nameOf = (file: 'people' | 'kept' | 'products'): string => { const v = getAt(data[file], [at(0), 'name']); return typeof v === 'string' ? v : at(0); };
  const last = p[p.length - 1];
  switch (leaf.file) {
    case 'people': {
      const [section, sub] = PERSON_KEYS[at(1)] ?? [at(1)];
      const name = sub?.[at(2) === 'reply' ? at(3) : at(2)] ?? (at(1) === 'name' ? '이름' : section);
      return { group: `손님 · ${nameOf('people')}`, section, name: `${name}${nth(last)}` };
    }
    case 'story': {
      const section = STORY_KEYS[at(0)] ?? at(0);
      return { group: '이야기', section, name: `${section}${nth(p.find((x) => x.startsWith('#')))}` };
    }
    case 'kept':
      return { group: '맡은 물건', section: nameOf('kept'), name: at(1) === 'name' ? '이름' : '반품으로 돌아왔을 때' };
    case 'templates':
      return { group: '문자 템플릿', section: '영업 문자', name: at(1) === 'name' ? '이름' : '본문' };
    case 'products':
      return { group: '상품', section: nameOf('products'), name: at(1) === 'name' ? '이름' : '종류' };
    case 'strings': {
      const top = at(0);
      return { group: `UI·시스템 · ${TOP_NAMES[top] ?? top}`, section: TOP_NAMES[top] ?? top, name: p.slice(1).join(' › ') || (TOP_NAMES[top] ?? top) };
    }
  }
}
