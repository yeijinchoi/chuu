// 도메인 타입. core는 브라우저 API를 쓰지 않는다 (유니티 이식 경계).
// 이야기는 대본대로 한 줄씩 흐르는 제너레이터(story.ts)이고, 저장은 "무엇을 골랐는지"의 기록뿐이다.

export type Shift = 'afternoon' | 'dawn';
export type Category = 'bag' | 'apparel' | 'jewelry';
export type Color = 'beige' | 'pink' | 'black' | 'white' | 'brown' | 'gold' | 'silver' | 'gray';
export type DayPerson = 'hanyeoreum' | 'kang' | 'jin' | 'oh' | 'yoon' | 'park' | 'cha' | 'song' | 'do' | 'lee' | 'jamie' | 'ma' | 'yeom' | 'bang' | 'noh' | 'gitae' | 'jang' | 'shin' | 'hwangbo' | 'seojin' | 'jung';
export type NightPerson = 'baek' | 'marsh' | 'heosu' | 'sleeper' | 'faceless' | 'corner' | 'colour' | 'actor' | 'rain' | 'beyond' | 'cylinder' | 'cats' | 'shades' | 'sprout' | 'echo' | 'tag' | 'mirror';
export type PersonId = DayPerson | NightPerson;
export type KeptId = 'gloves' | 'necklace' | 'tie' | 'pajama' | 'coat' | 'watch' | 'box' | 'cape' | 'umbrella' | 'shoes' | 'suitcase' | 'key' | 'glasses' | 'pot' | 'earphone' | 'nametag' | 'charger';
export type Step = 'greet' | 'probe' | 'propose' | 'close';
export type Probe = 'item' | 'use' | 'budget' | 'watch';
export type TemplateId = 'arrival' | 'private' | 'greeting';
/** 밤손님과의 끝: 사연을 말하고 팔기 · 숨기고 팔기 · 돌려보내기 · 다음 날 밤으로 미루기(2일차부터) */
export type Outcome = 'tell' | 'hide' | 'back' | 'hold';

/** 월요일 아침의 끝: 찾아 나간다 · 서랍이 열리지 않아 남는다 · 서랍은 열렸지만 남는다 · 새벽 근무에서 빠진다 */
export type Ending = 'A' | 'B1' | 'B2' | 'C';

export interface Product { id: string; name: string; category: Category; kind: string; color: Color; price: number }

/** 접수 카드: 물어본 만큼만 채워진다 */
export interface KeptCard {
  item: KeptId;
  /** 접수한 날 */
  day: number;
  who: DayPerson;
  what: string;
  whom: string | null;
  why: string | null;
  clue: string | null;
  /** unclaimed: 찾아오는 이가 없거나 두 번 미룬 물건 */
  stamp: 'kept' | 'sold' | 'back' | 'returned' | 'unclaimed';
  /** 다른 직원이 쓴 카드 (인계된 손님) */
  byStaff?: boolean;
}

/** 하룻밤에 한 번씩 남는 기록. 정산과 다음 날 아침이 이걸 읽는다 */
export interface Deal { day: number; item: KeptId; who: NightPerson; kind: Outcome; amount: number; comp: number }

export interface Message { with: string; dir: 'in' | 'out'; text: string; day: number; at: string; photo?: string; alt?: string; read?: boolean }

export interface State {
  name: string;
  seed: number;
  /** 목표를 낮추기 전에 정산을 마친 날 수 */
  oldDays: number;
  day: number;
  clock: string;
  shift: Shift;
  target: number;
  calm: number;
  visitor: { id: PersonId; look: string; step: Step; affinity: number; night: boolean; /** 응대하지 않고 지나가는 손님 */ passing: boolean; /** 문밖에 서 있는 손님 */ outside?: boolean; /** 문밖에 선 채로 인사부터 끝까지 응대한다 */ whole?: boolean } | null;
  /** 낮 판매. label은 상품 id나 덧붙인 물건 */
  sales: { day: number; who: DayPerson; label: string; amount: number }[];
  deals: Deal[];
  /** 숨겨 팔았다가 돌아온 물건. 그날 실적에서 빠진다 */
  returned: { day: number; item: KeptId; amount: number }[];
  textsLeft: number;
  /** 손님마다 마지막으로 보낸 문자 */
  sent: Partial<Record<DayPerson, { day: number; tpl: TemplateId }>>;
  liking: Partial<Record<DayPerson, number>>;
  asked: Partial<Record<PersonId, Probe[]>>;
  cards: KeptCard[];
  drawer: KeptId[];
  outcomes: Partial<Record<KeptId, Outcome>>;
  ledger: { who: NightPerson; label: string }[];
  mannerSlips: { day: number; who: DayPerson }[];
  violations: { day: number; rule: number }[];
  vips: DayPerson[];
  regulars: DayPerson[];
  /** 업무폰 연락처에 오른 손님. 새 손님은 응대가 끝난 뒤에 오른다 */
  contacts: DayPerson[];
  giftBox: 'red' | 'gold' | null;
  /** 받은 새벽 근무 수칙 쪽지의 장 수 */
  dawnRules: number;
  /** 어제 목표를 못 채워 오늘 마지막 손님이 다른 직원에게 간다 */
  handover: boolean;
  /** 반품 때문에 목표를 못 채운 날 */
  blamed: number[];
  /** 이틀 이어 그러면 새벽 근무에서 빠지고 업무폰을 돌려준다 */
  excluded: boolean;
  /** 빠진 날. 업무폰은 이날까지만 손에 있다 */
  excludedOn: number | null;
  /** 업무폰 배터리(%). null이면 평정심이 배터리로 보이는 평소, 0이면 꺼져 있다 */
  power: number | null;
  /** 시착 거울에 간 금 */
  cracks: number;
  /** 매장 · 정유나의 월요일 */
  stage: 'store' | 'monday';
  ending: Ending | null;
  bookOpen: boolean;
  messages: Message[];
  /** 받은 팁 (업무폰 메모에 남는다) */
  tips: { id: string; day: number; at: string }[];
  /** 카운터에 나와 있는 접수 카드 */
  slip: KeptId | null;
  /** 지금 떠 있는 컷씬 창 */
  cut: CutId | null;
  mark: { kind: 'frost' | 'wet'; level: number } | null;
  /** 문 유리 한쪽 모서리에 남은 김. 누가 닦거나 날이 밝으면 없어진다 */
  fog: boolean;
  breath: boolean;
  /** 바깥에서 온 색이 가져간 색: 머무는 동안의 리본 · 그 뒤로 내내 명찰 · 그다음 장면의 조명 */
  gray: { ribbon: boolean; tag: boolean; light: boolean };
  lastLine: Line | null;
}

/** 컷씬 (public/art/cuts/<id>.png). 물건을 건네고 끼고 놓는 순간을 도트 영상으로 보여 준다 */
export const CUTS = [
  'note_phone', 'glove_show', 'glove_leave', 'jin_necklace', 'jin_nape',
  'baek_tag', 'baek_frost', 'baek_wear', 'baek_pause', 'baek_sweep', 'frost_vial',
  'marsh_pearl', 'marsh_fit', 'marsh_feel', 'marsh_card', 'bangle',
  'box_gloves', 'box_necklace', 'jin_pearl', 'jin_wrap',
  'tie_show', 'tie_watch', 'tie_touch', 'tie_sleeve', 'tie_wear', 'tie_new', 'tie_bare', 'tie_tilt', 'box_tie',
  'baek_unglove', 'baek_melt', 'baek_spread',
  'pack_ledger', 'ring_case', 'pajama_show', 'oh_shoe', 'coat_show', 'yoon_album', 'watch_show', 'park_wrist',
  'sleeper_hug', 'sleeper_feel', 'sleeper_sit', 'sugar_lump',
  'faceless_list', 'faceless_hair', 'faceless_box', 'faceless_air', 'faceless_paper', 'gold_coins',
  'corner_sniff', 'corner_fold', 'corner_take', 'corner_sit', 'hourglass',
  'door_sleeper', 'door_faceless', 'door_heosu', 'door_corner', 'box_pajama', 'box_coat', 'box_watch',
  'box_show', 'box_photo', 'cape_show', 'song_zip', 'umbrella_show', 'do_shoulder', 'do_bag',
  'colour_rise', 'colour_sink', 'colour_take', 'colour_leave', 'colour_floor',
  'actor_stage', 'actor_tape', 'actor_wear', 'cue_sheet', 'actor_arm', 'actor_fold', 'actor_light',
  'rain_enter', 'rain_tea', 'rain_fold', 'rain_open', 'rain_vial', 'rain_wipe', 'rain_back', 'rain_hold',
  'door_colour', 'door_actor', 'door_rain', 'box_cape', 'box_umbrella',
  'shoes_show', 'suitcase_show', 'key_show', 'beyond_enter', 'beyond_take', 'beyond_clear', 'sea_stone',
  'cylinder_land', 'cylinder_tag', 'cylinder_fit', 'cylinder_zip', 'cylinder_walk', 'star_map',
  'cats_key', 'cats_eyes', 'cats_scratch', 'cats_down', 'whiskers', 'wipe_fog',
  'door_cylinder', 'door_cats', 'box_shoes', 'box_suitcase', 'box_key', 'mop_line',
  'glasses_show', 'pot_show', 'earphone_show', 'key_flower', 'beyond_again',
  'shades_wipe', 'shades_on', 'shades_lens', 'shades_look', 'shades_case',
  'sprout_pot', 'sprout_take', 'sprout_root', 'sprout_leaf', 'dry_soil', 'sprout_label',
  'echo_tap', 'echo_wear', 'echo_tip', 'echo_note',
  'door_shades', 'door_sprout', 'door_echo', 'box_glasses', 'box_pot', 'box_earphone', 'bang_phone',
  'tag_show', 'charger_show', 'charger_plug', 'coat_button', 'coat_ticket',
  'door_shades_again', 'door_sprout_again', 'door_echo_again',
  'tag_trace', 'tag_timecard', 'tag_punched', 'tag_exit', 'tag_back', 'tag_row',
  'mirror_button', 'mirror_take', 'mirror_shard', 'coat_rebutton', 'room_stand', 'charger_bag',
  'drawer_shut', 'drawer_watch', 'drawer_touch', 'box_nametag', 'box_charger',
  'mon_corridor', 'mon_terminal', 'mon_photo', 'mon_flower', 'mon_coat', 'mon_watch', 'mon_form', 'mon_phone', 'mon_back',
  'mon_keys', 'mon_mannequins', 'mon_night', 'mon_receipt', 'mon_locked',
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
  | { type: 'card'; item: KeptId; /** 내가 쓴 카드가 아니다 */ byStaff?: boolean }
  | { type: 'toast'; key: string; vars?: Record<string, string> }
  | { type: 'tip'; id: string }
  | { type: 'scene' } // slip · mark · breath · gray가 바뀌었다
  | { type: 'cut' } // 컷씬 창이 열리거나 닫힌다
  | { type: 'shutter'; down: boolean; /** 새 쪽지가 오지 않는 날 */ quiet?: true }
  | { type: 'close' } // 하루가 끝나 셔터가 내려온다
  | { type: 'day' } // 날짜 화면이 뜨고 셔터가 올라간다
  | { type: 'power' } // 업무폰이 켜지거나 꺼진다
  | { type: 'scroll' } // 04:44 문자 목록이 5년 전까지 거슬러 간다
  | { type: 'stage' } // 매장을 떠나 검은 화면으로
  | { type: 'sfx'; id: string };

export interface Option { id: string; /** 고를 수 없는 이유 (strings choices.why.<키>) */ why?: string; /** 이름을 다른 묶음에서 가져온다 (strings choices.<menu>.<id>) */ menu?: string }

export type NotePage = 'manner' | 'dawn' | 'dawn2' | 'dawn3' | 'dawn4' | 'dawn5' | 'dawn6';

export type Ask =
  | { id: string; kind: 'note'; page: NotePage }
  | { id: string; kind: 'texting' }
  | { id: string; kind: 'choice'; menu: string; options: Option[]; /** 고르기 전에 대사창에 띄우는 물음 (strings choices.prompt.<키>) */ prompt?: string }
  | { id: string; kind: 'offer'; products: string[] }
  | { id: string; kind: 'drawer'; items: KeptId[] }
  | { id: string; kind: 'act'; item: KeptId }
  | { id: string; kind: 'reply' }
  | { id: string; kind: 'report' }
  | { id: string; kind: 'returned'; item: KeptId; amount: number; remark: string; first: boolean }
  | { id: string; kind: 'week' } // 주간 장부
  | { id: string; kind: 'caption'; text: string } // 검은 화면의 자막
  | { id: string; kind: 'coda' } // 닫힌 짝이 지나가는 마지막 화면
  | { id: string; kind: 'end' };

export interface SaveV2 { v: 2; name: string; seed: number; log: [string, string][]; /** 목표를 낮추기 전에 정산을 마친 날 수 */ oldDays: number; day: number; clock: string }
export type Flow<T = void> = Generator<GameEvent | { type: 'ask'; ask: Ask }, T, string>;
