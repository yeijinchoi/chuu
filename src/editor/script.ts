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
const ORDER = Object.keys(PERSON_KEYS);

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
  const person = (id: string): ScriptScene => {
    const def = getAt(data.people, [id]) as { name: string; time: string };
    const lines = ORDER.filter((k) => k !== 'contact').flatMap((k) => take('people', [id, k], '', k === 'keep' ? 'text' : 'speech'));
    return { key: id, title: `${def.time} ${def.name}`, lines };
  };
  const day: ScriptScene[] = [
    { key: 'arrive', title: '12:30 출근', lines: [...take('story', ['arrive']), ...take('story', ['note'], '쪽지(로즈)', 'note'), ...take('story', ['phoneFound']), ...take('story', ['phoneLocked'])] },
    { key: 'texting', title: '문자 영업', lines: [...take('templates', [], '나(문자)', 'text'), ...DAY.flatMap((id) => take('people', [id, 'contact'], '', 'text'))] },
    ...DAY.map(person),
    { key: 'closing', title: '18:00 영업 종료 · 새벽 근무 수칙', lines: [...take('story', ['closing']), ...take('story', ['dawnNote'], '쪽지(로즈)', 'note')] },
    ...NIGHT.map(person),
    { key: '0444', title: '04:44 문자', lines: take('story', ['at0444'], '"나"의 문자', 'text') },
    { key: 'report', title: '05:00 정산', lines: [...take('story', ['missed'], '정산서', 'note'), ...take('story', ['ledger']), ...take('story', ['night'])] },
  ];
  const chapters: ScriptChapter[] = [
    { key: 'opening', title: '오프닝', scenes: [{ key: 'opening', title: '이름 → 서윤의 문자 → 점장 로즈의 문자', lines: [...take('strings', ['title', 'message'], '타이틀 문자', 'text'), ...take('story', ['opening'], '오프닝', 'text')] }] },
    { key: 'day1', title: '1일차', scenes: day },
    { key: 'day2', title: '2일차 아침', scenes: [
      { key: 'morning', title: '이튿날 아침', sub: '어젯밤에 고른 것에 따라 갈린다', lines: [...take('story', ['morning'], '', 'text'), ...take('kept', [], '맡은 물건', 'ui')] },
      { key: 'end', title: '여기까지 화면', lines: take('strings', ['ending'], '화면', 'ui') },
    ] },
  ];
  return { chapters, rest: leaves.map((l) => leafId(l.file, l.path)).filter((id) => !used.has(id)) };
}
