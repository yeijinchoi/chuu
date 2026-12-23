/**
 * 한 번 읽은 대사를 기억한다. 다시 하는 판이나 되풀이되는 날에 이미 본 대사만 빨리 넘기는 데 쓴다.
 * 진행 저장과는 따로 둔다: 새 판을 시작해도 남고, 지워져도 게임에는 지장이 없다.
 */
interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
const KEY = 'lumiere.seen';

const hash = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

export class SeenLines {
  private readonly ids: Set<string>;
  private dirty = false;

  constructor(private readonly store: Store) {
    const raw = store.getItem(KEY);
    this.ids = new Set(raw ? raw.split(' ') : []);
  }
  /** 이름을 바꿔 다시 해도 같은 대사로 친다 */
  private id(who: string | null, text: string, player: string): string {
    return hash(`${who ?? ''}|${player ? text.split(player).join('{name}') : text}`);
  }
  has(who: string | null, text: string, player: string): boolean { return this.ids.has(this.id(who, text, player)); }
  add(who: string | null, text: string, player: string): void {
    const n = this.ids.size;
    this.ids.add(this.id(who, text, player));
    if (this.ids.size !== n) this.dirty = true;
  }
  /** 물음에 닿을 때마다 한꺼번에 적는다 */
  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    try { this.store.setItem(KEY, [...this.ids].join(' ')); } catch { /* 저장이 막힌 브라우저: 이번 판에서만 기억한다 */ }
  }
}
