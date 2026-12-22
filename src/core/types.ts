// 도메인 타입. core는 브라우저 API를 쓰지 않는다 (유니티 이식 경계).
// 이야기는 대본대로 한 줄씩 흐르는 제너레이터(day1.ts)이고, 저장은 "무엇을 골랐는지"의 기록뿐이다.

export type Shift = 'afternoon' | 'dawn';
export type Category = 'bag' | 'apparel' | 'jewelry';
export type Color = 'beige' | 'pink' | 'black' | 'white';
export type DayPerson = 'hanyeoreum' | 'kang' | 'jin';
export type NightPerson = 'baek' | 'marsh';
export type PersonId = DayPerson | NightPerson;
export type KeptId = 'gloves' | 'necklace';
export type Step = 'greet' | 'probe' | 'propose' | 'close';
export type Probe = 'item' | 'use' | 'budget' | 'watch';
export type TemplateId = 'arrival' | 'private' | 'greeting';
/** 밤손님과의 끝: 사연을 말하고 팔기 · 숨기고 팔기 · 돌려보내기 */
export type Outcome = 'tell' | 'hide' | 'back';

export interface Product { id: string; name: string; category: Category; kind: string; color: Color; price: number }

/** 접수 카드: 물어본 만큼만 채워진다 */
export interface KeptCard {
  item: KeptId;
  who: DayPerson;
  what: string;
  whom: string | null;
  why: string | null;
  clue: string | null;
  stamp: 'kept' | 'sold' | 'back';
}

export interface Message { with: string; dir: 'in' | 'out'; text: string; day: number; at: string; photo?: string; alt?: string; read?: boolean }

export interface State {
  name: string;
  seed: number;
  day: number;
  clock: string;
  shift: Shift;
  target: number;
  calm: number;
  visitor: { id: PersonId; look: string; step: Step; affinity: number; night: boolean } | null;
  /** 낮 판매. label은 상품 이름 */
  sales: { who: DayPerson; label: string; amount: number }[];
  /** 밤에 정가로 판 것 (실적에 들어간다) */
  nightSales: { item: KeptId; amount: number }[];
  returned: KeptId[];
  textsLeft: number;
  sent: Partial<Record<DayPerson, TemplateId>>;
  liking: Partial<Record<DayPerson, number>>;
  asked: Partial<Record<PersonId, Probe[]>>;
  cards: KeptCard[];
  drawer: KeptId[];
  outcomes: Partial<Record<KeptId, Outcome>>;
  ledger: { who: NightPerson; label: string }[];
  mannerSlips: DayPerson[];
  violations: number[];
  vips: DayPerson[];
  regulars: DayPerson[];
  /** 업무폰 연락처에 오른 손님. 새 손님은 응대가 끝난 뒤에 오른다 */
  contacts: DayPerson[];
  giftBox: 'red' | 'gold' | null;
  addonOffered: boolean;
  dawnRules: boolean;
  bookOpen: boolean;
  messages: Message[];
  /** 받은 팁 (업무폰 메모에 남는다) */
  tips: { id: string; day: number; at: string }[];
  /** 카운터에 나와 있는 접수 카드 */
  slip: KeptId | null;
  /** 지금 떠 있는 컷씬 창 */
  cut: CutId | null;
  mark: { kind: 'frost' | 'wet'; level: number } | null;
  breath: boolean;
  lastLine: Line | null;
}

/** 컷씬 (public/art/cuts/<id>.png). 물건을 건네고 끼고 놓는 순간을 도트 영상으로 보여 준다 */
export const CUTS = [
  'note_phone', 'glove_show', 'glove_leave', 'jin_necklace', 'jin_nape',
  'baek_tag', 'baek_frost', 'baek_wear', 'baek_pause', 'baek_sweep', 'frost_vial',
  'marsh_pearl', 'marsh_fit', 'marsh_feel', 'marsh_card', 'bangle',
  'box_gloves', 'box_necklace', 'jin_pearl', 'jin_wrap',
] as const;
export type CutId = (typeof CUTS)[number];

export interface Line { kind: 'say' | 'narr' | 'think'; who: string | null; text: string }

export type GameEvent =
  | { type: 'line'; line: Line }
  | { type: 'enter'; id: PersonId; look: string }
  | { type: 'look'; look: string }
  | { type: 'leave' }
  | { type: 'step'; step: Step }
  | { type: 'affinity'; value: number; delta: number }
  | { type: 'calm'; value: number; delta: number }
  | { type: 'breach'; rule: number }
  | { type: 'manner' }
  | { type: 'clock' }
  | { type: 'sale'; amount: number }
  | { type: 'message'; message: Message; slow?: boolean }
  | { type: 'card'; item: KeptId }
  | { type: 'toast'; key: string; vars?: Record<string, string> }
  | { type: 'tip'; id: string }
  | { type: 'scene' } // slip · mark · breath가 바뀌었다
  | { type: 'cut' } // 컷씬 창이 열리거나 닫힌다
  | { type: 'shutter'; down: boolean }
  | { type: 'day' }
  | { type: 'sfx'; id: string };

export interface Option { id: string; /** 고를 수 없는 이유 (strings choices.why.<키>) */ why?: string }

export type Ask =
  | { id: string; kind: 'note'; page: 'manner' | 'dawn' }
  | { id: string; kind: 'texting' }
  | { id: string; kind: 'choice'; menu: string; options: Option[] }
  | { id: string; kind: 'offer'; products: string[] }
  | { id: string; kind: 'drawer'; items: KeptId[] }
  | { id: string; kind: 'act'; item: KeptId }
  | { id: string; kind: 'reply' }
  | { id: string; kind: 'report' }
  | { id: string; kind: 'returned'; item: KeptId; amount: number; remark: string; first: boolean }
  | { id: string; kind: 'end' };

export interface SaveV2 { v: 2; name: string; seed: number; log: [string, string][]; day: number; clock: string }
export type Flow<T = void> = Generator<GameEvent | { type: 'ask'; ask: Ask }, T, string>;
