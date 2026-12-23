import kept from '../data/kept.json';
import people from '../data/people.json';
import products from '../data/products.json';
import story from '../data/story.json';
import templates from '../data/templates.json';
import type { DayPerson, KeptId, NightPerson, NotePage, Outcome, PersonId, Probe, Product, TemplateId } from './types';

type Lines = string[];
export interface PersonDef { name: string; sprite: string; enter: Lines; greet: Record<string, Lines>; probe: Record<string, Lines>; leave: Lines }
/** whomOn: '누구에게' 칸을 채우는 물음(니즈 파악의 물음이거나 접수의 'ask'). why가 비면 끝내 들을 수 없다 */
export interface CardText { what: string; whom: string; whomOn: string; why: string; clue: string; clueOn: string }
export interface DayDef extends PersonDef {
  fixed: boolean;
  /** 물건만 사고 간다: VIP도 접수도 없다 */
  once?: boolean;
  time: string;
  /** 연락처에 적히는 메모와, 문자를 보냈을 때의 답장 */
  contact?: { memo: string; reply?: { likes: TemplateId; dislikes: TemplateId; good: string; ok: string; /** 없으면 읽기만 하고 답하지 않는다 */ bad?: string }; /** 그날만 다른 답장 */ replyOn?: Partial<Record<string, { good: string; ok: string }>> };
  greetMatch: string;
  serveMatch?: string;
  serve?: Record<string, Lines>;
  /** 이 질문을 먼저 했으면 예산을 물어도 실수가 아니다. 'enter'면 들어오면서 이미 말했다 */
  budgetKnownAfter: string;
  /** over: 예산을 넘는 상품이 매장에 없으면 비운다 */
  offers: { perfect: string; near: string; over?: string; wrong: string };
  offer: { perfect: Lines; near: Lines; over?: Lines; wrong: Lines };
  close: { try: Lines; red: Lines; gold: Lines; pay: Lines };
  goldAfterUse?: Lines;
  /** 금색 상자를 마다한다: 다른 것을 다시 고른다 */
  noGold?: boolean;
  /** 빨간 상자도 마다한다: 상자 없이 가져간다 */
  noRed?: boolean;
  tryEnds: boolean;
  gift?: { ask: Lines; yes: Lines };
  addon?: Record<'cloth' | 'case', { price: number; ask: Lines; yes: Lines; no: Lines }>;
  paid: Lines;
  /** 산 물건을 하루 맡기고 간다. 접수가 아니라서 카드도 서랍 칸도 없다 */
  overnight?: Lines;
  /** 산 옷을 바로 입고 간다 */
  dress?: { look: string; lines: Lines };
  /** 어제 산 물건을 찾으러 온 날. handed: 다른 직원이 응대했던 손님이면 그 직원이 건넨다. 없으면 오지 않는다 */
  pickup?: { time: string; enter: Lines; leave: Lines; handed?: Lines };
  keep?: { item: KeptId; ask: Lines; why: Lines; after: Lines; lookAfter: string; card: CardText; /** 서랍에 넣기 전에 업무폰에 꽂아 본다 */ plug?: { in: Lines; out: Lines } };
  regular?: { yes: Lines; no: Lines };
  /** VIP가 되어 문자를 받고 다시 온 날 (docs/SCRIPT_V2_REVISIT.md §6). 접수(keep)는 이날 열린다 */
  revisit?: { time: string; enter: Lines; small: Lines; paid: Lines; /** 물건을 맡기고 나가는 모습이 첫 방문과 다를 때 */ leave?: Lines; /** 그날만 다른 모습과 첫마디 */ on?: Partial<Record<string, { sprite?: string; enter: Lines }>> };
  /** 다른 직원에게 넘어간 날 */
  handover?: { enter: Lines; after: Lines; /** 맡기는 물건이 없는 손님이면 카드도 없다 */ item?: KeptId; what?: string };
}
/** 반품된 물건을 걸치고 다시 온 밤 */
export interface AgainDef { sprite: string; enter: Lines; tell: Lines; back: Lines; hold: Lines; pay: { label: string }; /** 문밖에서 만날 때도 걸치고 온 모습 그대로인 손님 */ door?: { tell: Lines; back: Lines } }
export interface NightDef extends PersonDef {
  time: string;
  wants: KeptId;
  /** 카운터에 번지는 자국. 남기지 않는 손님도 있다 */
  mark?: 'frost' | 'wet';
  /** 숨기고 팔기 전에 한 번 더 묻는다 */
  confirm?: boolean;
  sfx: string;
  greetRule?: Partial<Record<string, number>>;
  /** 이렇게 인사하면 그 밤은 거기서 끝난다. 짝은 한 번 미룬 것으로 센다 */
  greetEnds?: string;
  /** 차를 내밀 수 있는 손님 */
  serve?: Record<string, Lines>;
  serveRule?: Partial<Record<string, number>>;
  /** 관찰했을 때 접수 카드의 '왜' 칸에 보태지는 한 줄 */
  clue?: string;
  probeRule: Partial<Record<string, number>>;
  /** 제안으로 넘어가기 전에 꼭 물어야 하는 것. 묻지 않으면 수칙을 어긴다 */
  must?: { probe: Probe; rule: number; lines: Lines };
  /** 매장에 들어오지 못하고 문밖에 선 채로 응대를 받는다 */
  atDoor?: boolean;
  drawer: { right: Lines; wrong: Partial<Record<KeptId, Lines>>; none: Lines; /** 다른 물건을 꺼내면 어기는 수칙 */ wrongRule?: number };
  /** 시착도 포장도 묻지 않는다 */
  plain?: boolean;
  /** 숨기고 팔 수 없는 이유 (strings choices.why) */
  noHide?: string;
  fit?: { offer: Lines; hand: Lines };
  /** 시착 자리의 선택지 문구가 다를 때 (strings choices.<키>) */
  fitMenu?: string;
  fitRule?: Partial<Record<string, number>>;
  /** 사연을 들었을 때만: 카드의 이야기를 읽어 준다. 결과는 바뀌지 않는다 */
  talk?: Lines;
  talkRule?: number;
  /** 카드를 읽는 대신 손님의 말을 따라 할 수도 있다 */
  mimic?: { rule: number; lines: Lines };
  /** 상자를 미리 폈을 때의 반응과 수칙 */
  pack?: Partial<Record<string, Lines>>;
  packRule?: Partial<Record<string, number>>;
  /** 상자 말고 다른 것을 고를 때 */
  packMenu?: { menu: string; options: string[] };
  /** 밤손님이 많아 문밖에서 만나는 밤 */
  door?: { enter: Lines; tell: Lines; back: Lines };
  tell: Lines; tellEmpty: Lines; tellAfter: Lines; hide: Lines; back: Lines;
  /** 이 수칙을 어긴 밤에 말하고 팔면 첫 줄 뒤에 끼어드는 말 */
  broke?: { rule: number; lines: Lines };
  /** 상자를 펴 두었을 때 달라지는 말 */
  boxed?: { tell: Lines; tellEmpty: Lines; hide: Lines };
  /** 고른 것에 따라 달라지는 퇴장 지문. 없으면 leave */
  leaveBy?: Partial<Record<Outcome, Lines>>;
  /** 나간 뒤에 이어지는 장면. sound는 멀리서 나는 소리 */
  after?: Partial<Record<Outcome, { sound?: string; lines: Lines }>>;
  /** 수칙을 어길 때마다 금이 가는 거울 */
  crack?: { look: string; heal: Lines; left: Lines; gone: Lines; clear: Lines };
  /** 문 유리에 남은 김을 보고 나갈 때 */
  wipe?: { turn: Lines; after: Lines };
  /** 말하고 판 손님이 나간 뒤 */
  gone?: Lines;
  hold?: Lines;
  again?: AgainDef;
  /** 값을 놓고 가지 않는 손님도 있다. 그러면 장부에도 적히지 않는다 */
  pay?: { label: string };
}
export interface KeptDef { name: string; owner: DayPerson; price: number; comp: number; returned: string }

const table = people as unknown as Record<string, PersonDef>;
export const dayDef = (id: DayPerson): DayDef => table[id] as DayDef;
export const nightDef = (id: NightPerson): NightDef => table[id] as NightDef;
export const personName = (id: PersonId): string => table[id]?.name ?? id;
export const keptDef = (id: KeptId): KeptDef => (kept as unknown as Record<KeptId, KeptDef>)[id];
export const PRODUCTS = products as unknown as Product[];
export const productById = (id: string): Product => {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error(`상품이 없다: ${id}`);
  return p;
};
export const STORY = story;
/** 마감할 때 날마다 하나씩 달라지는 것 */
export const DUSK: Partial<Record<number, Lines>> = story.dusk;
/** 아무도 오지 않는 밤에 날마다 하나씩 달라지는 것 */
export const EMPTY_THING: Partial<Record<number, Lines>> = story.emptyThing;

/** 새벽 근무 수칙 쪽지의 장 번호 (dawn = 1, dawn2 = 2 …) */
export const dawnPage = (page: NotePage): number => (page === 'manner' ? 0 : page === 'dawn' ? 1 : Number(page.slice(4)));
type DawnRule = { n: number; text: string; torn?: boolean };
/** 수칙은 story.json의 dawnNote.rules 한 곳에만 적는다. from장부터 until장까지 실린다 */
export function dawnNote(n: number): { body: Lines; rules: DawnRule[]; foot?: string; once?: string } {
  const page: { body: Lines; foot?: string; once?: string } = story.dawnNote.pages[n - 1] ?? { body: [] };
  const rules = (story.dawnNote.rules as (DawnRule & { from: number; until?: number })[]).filter((r) => r.from <= n && n <= (r.until ?? n));
  return { ...page, rules };
}
export const TEMPLATES = templates as { id: TemplateId; name: string; text: string }[];
/** 날마다 처음 오는 손님 */
export const DAY_PEOPLE: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, DayPerson[]> = { 1: ['hanyeoreum', 'kang', 'jin'], 2: ['oh', 'yoon', 'park'], 3: ['cha', 'song', 'do'], 4: ['lee', 'jamie', 'ma'], 5: ['yeom', 'bang', 'noh'], 6: ['gitae', 'jang', 'shin'], 7: ['hwangbo', 'seojin', 'jung'] };
export const NIGHT_PEOPLE: NightPerson[] = ['baek', 'marsh'];
/** 맡은 물건을 찾아오는 밤손님 */
export const SEEKER: Partial<Record<KeptId, NightPerson>> = { gloves: 'baek', necklace: 'marsh', tie: 'heosu', pajama: 'sleeper', coat: 'faceless', watch: 'corner', box: 'colour', cape: 'actor', umbrella: 'rain', shoes: 'beyond', suitcase: 'cylinder', key: 'cats', glasses: 'shades', pot: 'sprout', earphone: 'echo', nametag: 'tag', charger: 'mirror' };
/** 사연을 말하고 파는 것과 돌려보내는 것 중 어느 쪽이 풀림인가. 상자는 어느 쪽도 아니다 (docs/PAIRS_V2.md) */
export const RELEASE: Partial<Record<KeptId, 'tell' | 'back'>> = {
  gloves: 'tell', pajama: 'tell', watch: 'tell', cape: 'tell', suitcase: 'tell', glasses: 'tell', earphone: 'tell', nametag: 'tell',
  tie: 'back', necklace: 'back', coat: 'back', umbrella: 'back', shoes: 'back', key: 'back', pot: 'back', charger: 'back',
};
/** 업무폰 명부에 처음부터 있는 손님. 한여름은 매장이 처음이라 응대가 끝난 뒤에 오른다 */
export const FIRST_CONTACTS: DayPerson[] = ['jin'];
