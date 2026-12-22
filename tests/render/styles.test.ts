import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../../src/ui/styles/', import.meta.url);

/** 여는 괄호를 하나 빠뜨리면 브라우저는 그 뒤의 스타일을 모두 버린다. 배포본은 파일을 하나로 합치므로 뒤 파일까지 사라진다 */
describe('스타일 파일의 괄호', () => {
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
    it(f, () => {
      const css = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/"[^"\n]*"|'[^'\n]*'/g, '');
      const open: string[] = [];
      css.split('\n').forEach((line, i) => {
        for (const c of line) {
          if (c === '(' || c === '{') open.push(c);
          if (c === ')' || c === '}') expect(open.pop(), `${f}:${i + 1}`).toBe(c === ')' ? '(' : '{');
        }
      });
      expect(open).toEqual([]);
    });
  }
});
