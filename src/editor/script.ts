/**
 * 문구 편집기 "대본" 보기 (DOM 없음).
 * 글 낱개(Leaf)를 게임에서 나오는 순서대로 장면 → 줄로 늘어놓는다.
 * 어디에도 놓이지 않은 글(UI 문구·상품 이름 등)은 "그 밖의 글"로 남긴다.
 */
import { PERSON_KEYS, getAt, isNarration, labelOf, leafId, type DataSet, type FileId, type Leaf } from './textmap';

export interface ScriptLine { id: string; who: string; kind: 'speech' | 'narration' | 'thought' | 'text' | 'note' | 'ui' }
export interface ScriptScene { key: string; title: string; sub?: string; lines: ScriptLine[] }
export interface ScriptChapter { key: string; title: string; scenes: ScriptScene[] }

const DAY = ['hanyeoreum', 'kang', 'jin'];
const NIGHT = ['baek', 'marsh'];
const ORDER = Object.keys(PERSON_KEYS).filter((k) => k !== 'contact');
/** 처음 온 날이 아니라 다시 온 날에 나오는 글 */
const LATER: Record<string, string[]> = {
  kang: ['revisit', 'keep'], oh: ['revisit', 'keep'], yoon: ['revisit', 'keep'], park: ['pickup', 'revisit', 'keep'], baek: ['again'], marsh: ['again'], heosu: ['again', 'door'],
  cha: ['revisit', 'keep'], song: ['revisit', 'keep'], do: ['pickup', 'revisit', 'keep'], sleeper: ['again'], faceless: ['again'], corner: ['again'],
  lee: ['revisit', 'keep'], jamie: ['revisit', 'keep'], ma: ['revisit', 'keep'], actor: ['again'], rain: ['again'],
  yeom: ['revisit', 'keep'], bang: ['revisit', 'keep'], noh: ['revisit', 'keep'], beyond: ['again'], cylinder: ['again'], cats: ['again'],
  shades: ['again'], sprout: ['again'], echo: ['again'],
};

export function buildScript(data: DataSet, leaves: readonly Leaf[]): { chapters: ScriptChapter[]; rest: string[] } {
  const used = new Set<string>();
  /** 접두 경로 아래의 글을 문서 순서대로 가져온다 (한 번 쓴 글은 다시 쓰지 않는다) */
  const take = (file: FileId, prefix: string[], who = '', kind: ScriptLine['kind'] = 'speech'): ScriptLine[] =>
    leaves.filter((l) => l.file === file && prefix.every((x, i) => l.path[i] === x) && !used.has(leafId(l.file, l.path))).map((l) => {
      const id = leafId(l.file, l.path);
      used.add(id);
      if (l.text.startsWith('(속마음)')) return { id, who: '속마음', kind: 'thought' };
      if (isNarration(l.text)) return { id, who: '지문', kind: 'narration' };
      return { id, who: who || labelOf(l, data).name, kind };
    });
  /** 새벽 근무 수칙 쪽지: 그 장에서 처음 나오는 수칙만 모은다. 앞 장의 수칙은 그대로 이어서 실린다 */
  const rulesOf = (page: number): ScriptLine[] => {
    const rules = getAt(data.story, ['dawnNote', 'rules']) as { from: number }[];
    return [...take('story', ['dawnNote', 'pages', `#${page - 1}`], '쪽지(로즈)', 'note'), ...rules.flatMap((r, i) => (r.from === page ? take('story', ['dawnNote', 'rules', `#${i}`], '쪽지(로즈)', 'note') : []))];
  };
  const dusk = (n: number): ScriptLine[] => take('story', ['dusk', String(n)]);
  const of = (id: string, keys: readonly string[]): ScriptLine[] => keys.flatMap((k) => take('people', [id, k], '', k === 'keep' ? 'text' : 'speech'));
  const nameOf = (id: string): string => (getAt(data.people, [id, 'name']) as string);
  const person = (id: string): ScriptScene => {
    const time = getAt(data.people, [id, 'time']) as string;
    return { key: id, title: `${time} ${nameOf(id)}`, lines: of(id, ORDER.filter((k) => !LATER[id]?.includes(k))) };
  };
  const later = (id: string, title: string): ScriptScene => ({ key: `${id}-later`, title: `${nameOf(id)} · ${title}`, lines: of(id, LATER[id] as string[]) });
  const day: ScriptScene[] = [
    { key: 'arrive', title: '12:30 출근', lines: [...take('story', ['arrive']), ...take('story', ['note'], '쪽지(로즈)', 'note'), ...take('story', ['phoneFound']), ...take('story', ['phoneLocked'])] },
    { key: 'texting', title: '문자 영업', lines: [...take('templates', [], '나(문자)', 'text'), ...['hanyeoreum', 'jin'].flatMap((id) => take('people', [id, 'contact'], '', 'text'))] },
    ...DAY.map(person),
    { key: 'card', title: '명함', sub: '처음 온 손님이 호감 80 이상이면 나가기 전에 드릴 수 있다. 어느 날이나 같은 글이다', lines: take('story', ['card']) },
    { key: 'closing', title: '18:00 영업 종료 · 새벽 근무 수칙', lines: [...take('story', ['closing']), ...rulesOf(1)] },
    ...NIGHT.map(person),
    { key: '0444', title: '04:44 문자', lines: ['message', 'reply', 'rule', 'after'].flatMap((k) => take('story', ['at0444', k], '"나"의 문자', 'text')) },
    { key: 'report', title: '05:00 매장을 닫고 정산', lines: [...take('story', ['ledger']), ...take('story', ['missed'], '정산서', 'note')] },
  ];
  const morning = (...keys: string[]): ScriptLine[] => keys.flatMap((k) => take('story', ['morning', k], '', 'text'));
  /** 영업을 시작하면 맡긴 물건을 찾으러 오는 손님 */
  const comeBack = (id: string): ScriptLine[] => [...take('story', ['comeBack', id]), ...take('strings', ['choices', 'hand', id], '선택지', 'ui')];
  const returned = (...items: string[]): ScriptLine[] => [...items.flatMap((k) => take('story', ['morning', 'receipt', k], '', 'text')), ...items.flatMap((k) => take('kept', [k], '맡은 물건', 'ui'))];
  const chapters: ScriptChapter[] = [
    { key: 'opening', title: '오프닝', scenes: [{ key: 'opening', title: '이름 → 서윤의 문자 → 점장 로즈의 문자', lines: [...take('strings', ['title', 'message'], '타이틀 문자', 'text'), ...take('story', ['opening'], '오프닝', 'text')] }] },
    { key: 'day1', title: '1일차', scenes: day },
    { key: 'day2', title: '2일차', scenes: [
      { key: 'morning', title: '이튿날 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [
        ...morning('start', 'box', 'boxThought', 'firstReturn', 'handover', 'hanyeoreum'), ...comeBack('jin'), ...morning('jin'), ...returned('gloves', 'necklace'),
      ] },
      { key: 'texting2', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: take('people', ['kang', 'contact'], '', 'text') },
      later('kang', '문자를 받고 다시 온 날'), person('oh'), person('yoon'), person('park'),
      { key: 'dawn2', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: [...dusk(2), ...rulesOf(2)] },
      later('baek', '장갑을 숨겨 판 다음 밤'), later('marsh', '목걸이를 숨겨 판 다음 밤'),
      { ...person('heosu'), sub: '강도윤이 넥타이를 맡긴 밤에만 온다' },
      { key: 'empty', title: '아무도 오지 않는 밤', lines: [...take('story', ['emptyNight']), ...take('story', ['emptyThing'])] },
      { key: '0444-2', title: '04:44 문자', lines: take('story', ['at0444', 'message2'], '"나"의 문자', 'text') },
    ] },
    { key: 'day3', title: '3일차', scenes: [
      { key: 'morning3', title: '사흘째 아침', sub: '어젯밤에 고른 것에 따라 갈린다. 포장 장부는 늘 나온다', lines: [...morning('kang'), ...returned('tie'), ...take('story', ['packLedger'])] },
      { key: 'texting3', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: ['oh', 'yoon', 'park'].flatMap((id) => take('people', [id, 'contact'], '', 'text')) },
      later('oh', '문자를 받고 다시 온 날'), later('yoon', '문자를 받고 다시 온 날'), later('park', '반지를 찾으러 온 날 · 문자를 받고 다시 온 날'),
      person('cha'), person('song'), person('do'),
      { key: 'dawn3', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: [...dusk(3), ...rulesOf(3)] },
      later('heosu', '넥타이를 숨겨 판 다음 밤 · 문밖에서 만난 밤'),
      { ...person('sleeper'), sub: '오미란이 잠옷을 맡긴 밤에만 온다' }, { ...person('faceless'), sub: '윤재희가 코트를 맡긴 밤에만 온다' }, { ...person('corner'), sub: '박정호가 시계를 맡긴 밤에만 온다' },
      { key: '0444-3', title: '04:44 문자', lines: take('story', ['at0444', 'message3'], '"나"의 문자', 'text') },
      { key: 'excluded', title: '05:00 정산', sub: '반품 때문에 이틀 이어 목표를 못 채웠을 때', lines: [...take('story', ['excluded', 'report'], '정산서', 'note'), ...take('story', ['excluded', 'after'], '정산서', 'note')] },
    ] },
    { key: 'day4', title: '4일차', scenes: [
      { key: 'morning4', title: '나흘째 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...morning('yoon', 'park'), ...comeBack('oh'), ...morning('oh'), ...returned('pajama', 'coat', 'watch')] },
      { key: 'texting4', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: ['cha', 'song', 'do'].flatMap((id) => take('people', [id, 'contact'], '', 'text')) },
      later('cha', '문자를 받고 다시 온 날'), later('song', '문자를 받고 다시 온 날'), later('do', '지갑을 찾으러 온 날 · 문자를 받고 다시 온 날'),
      person('lee'), person('jamie'), person('ma'),
      { key: 'dawn4', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: [...dusk(4), ...rulesOf(4)] },
      later('sleeper', '잠옷을 숨겨 판 다음 밤'), later('faceless', '코트를 숨겨 판 다음 밤'), later('corner', '시계를 숨겨 판 다음 밤'),
      { ...person('colour'), sub: '차은호가 상자를 맡긴 밤에만 온다' }, { ...person('actor'), sub: '송하람이 망토를 맡긴 밤에만 온다' }, { ...person('rain'), sub: '도민혁이 우산을 맡긴 밤에만 온다' },
      { key: '0444-4', title: '04:44 문자', lines: take('story', ['at0444', 'message4'], '"나"의 문자', 'text') },
      { key: 'excluded4', title: '05:00 정산', sub: '반품 때문에 이틀 이어 목표를 못 채웠을 때', lines: take('story', ['excluded', 'after4'], '정산서', 'note') },
    ] },
    { key: 'day5', title: '5일차', scenes: [
      { key: 'morning5', title: '닷새째 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...morning('song', 'cha', 'do'), ...comeBack('do'), ...returned('cape', 'umbrella')] },
      { key: 'texting5', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: ['lee', 'jamie', 'ma'].flatMap((id) => take('people', [id, 'contact'], '', 'text')) },
      later('lee', '문자를 받고 다시 온 날'), later('jamie', '문자를 받고 다시 온 날'), later('ma', '문자를 받고 다시 온 날'),
      person('yeom'), person('bang'), person('noh'),
      { key: 'dawn5', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: [...dusk(5), ...rulesOf(5)] },
      later('actor', '망토를 숨겨 판 다음 밤'), later('rain', '우산을 숨겨 판 다음 밤'),
      { ...person('beyond'), sub: '이복순이 운동화를 맡긴 밤에만 온다' }, { ...person('cylinder'), sub: '제이미 리가 여행 가방을 맡긴 밤에만 온다' }, { ...person('cats'), sub: '마은재가 열쇠를 맡긴 밤에만 온다' },
      { key: '0444-5', title: '04:44 문자', lines: take('story', ['at0444', 'message5'], '"나"의 문자', 'text') },
      { key: 'excluded5', title: '05:00 정산', sub: '반품 때문에 이틀 이어 목표를 못 채웠을 때', lines: take('story', ['excluded', 'after5'], '정산서', 'note') },
    ] },
    { key: 'day6', title: '6일차', scenes: [
      { key: 'morning6', title: '엿새째 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...morning('lee'), ...comeBack('lee'), ...take('story', ['morning', 'ma', 'tell'], '', 'text'), ...returned('shoes', 'suitcase', 'key')] },
      { key: 'texting6', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: [...take('story', ['lastCall']), ...['yeom', 'bang', 'noh'].flatMap((id) => take('people', [id, 'contact'], '', 'text'))] },
      later('yeom', '문자를 받고 다시 온 날'), later('bang', '문자를 받고 다시 온 날'), later('noh', '문자를 받고 다시 온 날'),
      person('gitae'), person('jang'), person('shin'),
      { key: 'evening6', title: '20:00 저녁 문자', sub: '어젯밤에 여행 가방이나 열쇠가 어떻게 됐는지에 따라 온다. 열쇠를 돌려받은 마은재의 문자도 저녁에 온다', lines: [...morning('jamie', 'ma'), ...dusk(6)] },
      later('beyond', '운동화를 숨겨 판 다음 밤'), later('cylinder', '여행 가방을 숨겨 판 다음 밤'), later('cats', '열쇠를 숨겨 판 다음 밤'),
      { ...person('shades'), sub: '염가람이 안경 케이스를 맡긴 밤에만 온다' }, { ...person('sprout'), sub: '방미경이 토분을 맡긴 밤에만 온다' }, { ...person('echo'), sub: '노가영이 이어폰을 맡긴 밤에만 온다' },
      { key: '0444-6', title: '04:44 문자', lines: take('story', ['at0444', 'message6'], '"나"의 문자', 'text') },
      { key: 'excluded6', title: '05:00 정산', sub: '반품 때문에 이틀 이어 목표를 못 채웠을 때', lines: take('story', ['excluded', 'after6'], '정산서', 'note') },
    ] },
    { key: 'day7', title: '7일차', scenes: [
      { key: 'morning7', title: '이레째 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...morning('yeom', 'noh'), ...comeBack('bang'), ...morning('bang'), ...returned('glasses', 'pot', 'earphone'), ...take('story', ['power'])] },
      { key: 'texting7', title: '문자 영업', sub: '황보선과 한서진만 부를 수 있다', lines: ['hwangbo', 'seojin'].flatMap((id) => take('people', [id, 'contact'], '', 'text')) },
      person('hwangbo'), person('seojin'), person('jung'),
      { key: 'dawn7', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: [...dusk(7), ...rulesOf(6)] },
      later('shades', '안경 케이스를 숨겨 판 다음 밤'), later('sprout', '토분을 숨겨 판 다음 밤'), later('echo', '이어폰을 숨겨 판 다음 밤'),
      { ...person('tag'), sub: '황보선이 명찰을 맡긴 밤에만 온다' }, { ...person('mirror'), sub: '한서진이 충전기를 맡긴 밤에만 온다' },
      { key: 'mine', title: '04:20 이름이 붙은 서랍', sub: '충전기를 돌려보냈을 때만 열린다', lines: take('story', ['mine']) },
      { key: '0444-7', title: '04:44 문자', lines: take('story', ['at0444'], '"나"의 문자', 'text') },
      { key: 'excluded7', title: '05:00 정산', sub: '반품 때문에 이틀 이어 목표를 못 채웠을 때', lines: take('story', ['excluded'], '정산서', 'note') },
      { key: 'week', title: '주간 장부', lines: take('strings', ['week'], '화면', 'ui') },
    ] },
    { key: 'monday', title: '월요일 아침', scenes: [
      { key: 'monday', title: '08:50 출근길', sub: '정유나의 눈으로 본다. 명찰과 충전기가 어떻게 됐는지에 따라 갈린다', lines: ['caption', 'hall', 'list', 'row', 'done', 'still', 'submit', 'room', 'flower', 'bare', 'coat', 'name', 'from'].flatMap((k) => take('story', ['monday', k])) },
      { key: 'endA', title: '결말 A', sub: '충전기를 돌려보냈고 풀린 짝이 절반 이상일 때', lines: take('story', ['monday', 'A']) },
      { key: 'endB1', title: '결말 B1', sub: '충전기를 돌려보내지 않았을 때', lines: take('story', ['monday', 'B1']) },
      { key: 'endB2', title: '결말 B2', sub: '충전기는 돌려보냈지만 풀린 짝이 모자랄 때', lines: take('story', ['monday', 'B2']) },
      { key: 'endC', title: '결말 C', sub: '새벽 근무에서 빠졌을 때', lines: take('story', ['monday', 'C']) },
      { key: 'end', title: '마지막 화면', lines: [...take('strings', ['coda'], '화면', 'ui'), ...take('strings', ['ending'], '화면', 'ui')] },
    ] },
  ];
  return { chapters, rest: leaves.map((l) => leafId(l.file, l.path)).filter((id) => !used.has(id)) };
}
