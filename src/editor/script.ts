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
const LATER: Record<string, string[]> = { kang: ['revisit', 'keep'], baek: ['again'], marsh: ['again'] };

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
    { key: 'closing', title: '18:00 영업 종료 · 새벽 근무 수칙', lines: [...take('story', ['closing']), ...take('story', ['dawnNote'], '쪽지(로즈)', 'note')] },
    ...NIGHT.map(person),
    { key: '0444', title: '04:44 문자', lines: ['message', 'reply', 'rule', 'after'].flatMap((k) => take('story', ['at0444', k], '"나"의 문자', 'text')) },
    { key: 'report', title: '05:00 정산', lines: [...take('story', ['missed'], '정산서', 'note'), ...take('story', ['ledger']), ...take('story', ['night'])] },
  ];
  const chapters: ScriptChapter[] = [
    { key: 'opening', title: '오프닝', scenes: [{ key: 'opening', title: '이름 → 서윤의 문자 → 점장 로즈의 문자', lines: [...take('strings', ['title', 'message'], '타이틀 문자', 'text'), ...take('story', ['opening'], '오프닝', 'text')] }] },
    { key: 'day1', title: '1일차', scenes: day },
    { key: 'day2', title: '2일차', scenes: [
      { key: 'morning', title: '이튿날 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [
        ...['box', 'boxThought', 'firstReturn', 'handover', 'hanyeoreum', 'jin'].flatMap((k) => take('story', ['morning', k], '', 'text')),
        ...['gloves', 'necklace'].flatMap((k) => take('story', ['morning', 'receipt', k], '', 'text')), ...['gloves', 'necklace'].flatMap((k) => take('kept', [k], '맡은 물건', 'ui')),
      ] },
      { key: 'texting2', title: '문자 영업', sub: 'VIP가 된 손님을 다시 부른다', lines: ['kang', 'oh', 'park'].flatMap((id) => take('people', [id, 'contact'], '', 'text')) },
      person('oh'), person('yoon'), later('kang', '문자를 받고 다시 온 날'), person('park'),
      { key: 'dawn2', title: '18:00 영업 종료 · 새벽 근무 수칙 (추가)', lines: take('story', ['dawnNote2'], '쪽지(로즈)', 'note') },
      later('baek', '장갑을 숨겨 판 다음 밤'), later('marsh', '목걸이를 숨겨 판 다음 밤'),
      { ...person('heosu'), sub: '강도윤이 넥타이를 맡긴 밤에만 온다' },
      { key: 'empty', title: '아무도 오지 않는 밤', lines: take('story', ['emptyNight']) },
      { key: '0444-2', title: '04:44 문자', lines: take('story', ['at0444'], '"나"의 문자', 'text') },
    ] },
    { key: 'day3', title: '3일차 아침', scenes: [
      { key: 'morning3', title: '사흘째 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...take('story', ['morning'], '', 'text'), ...take('kept', [], '맡은 물건', 'ui')] },
      { key: 'end', title: '여기까지 화면', lines: take('strings', ['ending'], '화면', 'ui') },
    ] },
  ];
  return { chapters, rest: leaves.map((l) => leafId(l.file, l.path)).filter((id) => !used.has(id)) };
}
