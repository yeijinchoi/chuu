import type { Line } from './types';

/** 대화창 한 칸(3줄)에 들어가는 길이. 넘으면 문장 끝에서 다음 칸으로 넘긴다 */
const MAX = 74;

/** 데이터 한 줄 → 대사/지문/속마음.  "> 지문"  "(속마음) 속말"  "이름: 대사" */
export function parseLine(raw: string, player: string): Line {
  const s = raw.replace(/\{name\}/g, player);
  if (s.startsWith('> ')) return { kind: 'narr', who: null, text: s.slice(2) };
  if (s.startsWith('(속마음) ')) return { kind: 'think', who: null, text: s.slice(6) };
  const i = s.indexOf(': ');
  if (i < 0) return { kind: 'narr', who: null, text: s };
  const who = s.slice(0, i);
  return { kind: 'say', who: who === '주인공' ? player : who, text: s.slice(i + 2) };
}

/** 긴 줄은 문장 단위로 나눈다 */
export function splitLine(l: Line): Line[] {
  if (l.text.length <= MAX) return [l];
  const out: string[] = [];
  for (const part of l.text.split(/(?<=[.?!…])\s+/)) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + part.length + 1 <= MAX) out[out.length - 1] = `${last} ${part}`;
    else out.push(part);
  }
  return out.map((text) => ({ ...l, text }));
}

export const toLines = (raw: readonly string[], player: string): Line[] => raw.flatMap((r) => splitLine(parseLine(r, player)));
