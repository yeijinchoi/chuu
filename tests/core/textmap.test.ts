import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIVE } from '../../src/editor/store';
import { buildScript } from '../../src/editor/script';
import { FILE_IDS, FILE_NAMES, applyPatch, collectAll, collectLeaves, getAt, labelOf, leafId, missingPlaceholders, setAt, splitId, type DataSet } from '../../src/editor/textmap';

const clone = (): DataSet => JSON.parse(JSON.stringify(LIVE)) as DataSet;

describe('문구 편집기 로직', () => {
  const data = clone();
  const leaves = collectAll(data);
  const ids = new Set(leaves.map((l) => leafId(l.file, l.path)));

  it('대사·지문·쪽지·접수 카드·문자·선택지가 모두 낱개로 잡힌다', () => {
    for (const id of [
      'people/hanyeoreum/enter/#0', 'people/hanyeoreum/probe/item/#0', 'people/hanyeoreum/keep/card/what', 'people/jin/addon/cloth/ask/#0', 'people/baek/tell/#0',
      'people/marsh/pay/label', 'story/note/rules/#0/text', 'story/at0444/message', 'story/morning/receipt/gloves/why', 'kept/gloves/name', 'products/luna_tote_beige/kind', 'templates/greeting/text', 'strings/choices/greet/bright',
    ]) expect(ids.has(id), id).toBe(true);
  });
  it('식별자·분류·시각·설정값은 편집 대상이 아니다', () => {
    for (const bad of ['people/hanyeoreum/time', 'people/hanyeoreum/sprite', 'people/hanyeoreum/greetMatch', 'people/hanyeoreum/offers/perfect', 'people/baek/wants', 'people/baek/pay/prop', 'products/luna_tote_beige/category', 'templates/arrival/id', 'kept/gloves/owner']) expect(ids.has(bad), bad).toBe(false);
  });
  it('모든 낱개 id는 서로 다르고, 다시 찾아지고, 이름표가 붙는다', () => {
    expect(ids.size).toBe(leaves.length);
    for (const l of leaves) {
      expect(getAt(data[l.file], l.path), leafId(l.file, l.path)).toBe(l.text);
      const lab = labelOf(l, data);
      expect(lab.group && lab.section && lab.name, leafId(l.file, l.path)).toBeTruthy();
    }
    expect(labelOf(leaves.find((l) => leafId(l.file, l.path) === 'people/hanyeoreum/probe/budget/#0')!, data)).toEqual({ group: '손님 · 한여름', section: '니즈 파악', name: '예산을 물었을 때 1' });
  });
  it('경로 id로 고친다. 문자열이 아닌 곳은 고치지 않는다', () => {
    const d = clone();
    const p = splitId('people/hanyeoreum/enter/#1')!;
    expect(setAt(d[p.file], p.path, '바뀐 첫 대사')).toBe(true);
    expect(getAt(d.people, ['hanyeoreum', 'enter', '#1'])).toBe('바뀐 첫 대사');
    expect(setAt(d.people, ['hanyeoreum', 'enter'], 'x')).toBe(false);
  });
  it('applyPatch: 적용한 개수와 못 찾은 id를 알려 준다', () => {
    const d = clone();
    const r = applyPatch(d, { 'strings/title/start': '출근 시작', 'people/nobody/enter/#0': 'x', 'strings/없는/경로': 'x' });
    expect(r).toEqual({ applied: 1, missing: ['people/nobody/enter/#0', 'strings/없는/경로'] });
  });
  it('자리표시자가 빠지면 알려 준다', () => {
    expect(missingPlaceholders('{name} 씨에게', '신입 씨에게')).toEqual(['{name}']);
    expect(missingPlaceholders('{name} 씨에게', '{name}님께')).toEqual([]);
  });
  it('빈 파일 하나만 넘겨도 동작한다', () => { expect(collectLeaves('products', [])).toEqual([]); });

  it('대본 보기: 손님 대사와 이야기 글이 빠짐없이, 한 번씩만 놓인다', () => {
    const { chapters, rest } = buildScript(data, leaves);
    const placed = chapters.flatMap((c) => c.scenes.flatMap((s) => s.lines.map((l) => l.id)));
    expect(new Set(placed).size).toBe(placed.length);
    expect(rest.filter((id) => id.startsWith('people/') || id.startsWith('story/'))).toEqual([]);
    expect(placed.length + rest.length).toBe(leaves.length);
  });
  it('데이터 파일은 편집기가 다시 쓰는 모양(두 칸 들여쓰기)이라, 게시해도 고친 줄만 바뀐다', () => {
    for (const f of FILE_IDS) {
      const raw = readFileSync(new URL(`../../src/data/${FILE_NAMES[f]}`, import.meta.url), 'utf8');
      expect(raw, f).toBe(`${JSON.stringify(JSON.parse(raw), null, 2)}\n`);
    }
  });
});
