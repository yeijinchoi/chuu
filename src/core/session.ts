import { textable } from './afternoon';
import { CARD_ASK, HAND_ASK } from './rules';
import { newState, story } from './story';
import type { Ask, DayPerson, Flow, GameEvent, SaveV2, State } from './types';

/** 이 물음에 할 수 있는 답인가 */
export function valid(s: State, ask: Ask, a: string): boolean {
  switch (ask.kind) {
    case 'note': case 'report': case 'returned': case 'week': case 'caption': case 'coda': return a === 'ok';
    case 'end': return false;
    case 'texting': {
      if (a === 'finish') return true;
      const [id, tpl] = a.split(':');
      return textable(s).includes(id as DayPerson) && ['arrival', 'private', 'greeting'].includes(tpl ?? '');
    }
    case 'choice': return ask.options.some((o) => o.id === a && !o.why);
    case 'offer': return ask.products.includes(a);
    case 'drawer': return (ask.items as string[]).includes(a) || (a === 'none' && ask.items.length === 1);
    case 'act': return a === 'done' || a === 'cancel';
    case 'reply': return a === 'close' || a === 'send';
  }
}

/**
 * 진행 하나. 답을 넣으면 다음 물음까지 일어난 일을 돌려준다.
 * 저장은 이름·씨앗·답의 기록뿐이고, 이어하기는 기록을 처음부터 다시 흘려 같은 자리로 간다.
 * 그래서 대사를 고쳐도 저장이 깨지지 않는다.
 */
export class Session {
  readonly state: State;
  ask: Ask | null = null;
  readonly log: [string, string][] = [];
  private readonly gen: Flow;
  private input: string | undefined;

  constructor(name: string, seed: number, oldDays = 0) {
    this.state = newState(name, seed, oldDays);
    this.gen = story(this.state);
  }

  /** 답한다. 받아들였으면 true. 일어난 일은 next()로 하나씩 꺼낸다 */
  feed(a: string): boolean {
    if (!this.ask || !valid(this.state, this.ask, a)) return false;
    this.log.push([this.ask.id, a]);
    this.input = a;
    this.ask = null;
    return true;
  }

  /** 다음 일 하나. 물음에 닿으면 null. 꺼낼 때마다 그만큼만 상태가 나아가서, 화면은 늘 지금 상태를 그대로 읽으면 된다 */
  next(): GameEvent | null {
    if (this.ask) return null;
    const r = this.input === undefined ? this.gen.next() : this.gen.next(this.input);
    this.input = '';
    if (r.done) return null;
    if (r.value.type === 'ask') { this.ask = r.value.ask; this.state.cut = null; return null; }
    return r.value;
  }

  drain(): GameEvent[] {
    const out: GameEvent[] = [];
    for (let e = this.next(); e; e = this.next()) out.push(e);
    return out;
  }
  begin(): GameEvent[] { return this.drain(); }
  answer(a: string): GameEvent[] { return this.feed(a) ? this.drain() : []; }

  save(): SaveV2 {
    return { v: 2, name: this.state.name, seed: this.state.seed, log: this.log.map((x) => [...x]), oldDays: this.state.oldDays, day: this.state.day, clock: this.state.clock };
  }

  /**
   * 기록을 처음부터 다시 흘린다. 이제 할 수 없게 된 답(명부에서 빠진 손님에게 보낸 문자 등)은 건너뛰고,
   * 같은 물음에 맞는 답이 더 없으면 그 자리에서 이어 간다
   */
  static resume(save: SaveV2): Session {
    const g = new Session(save.name, save.seed, save.oldDays);
    g.begin();
    // 손님이 오는 순서가 바뀌어도 기록이 이어지게, 자리가 아니라 물음 id로 찾는다. 한 번 쓴 답은 다시 쓰지 않는다
    const used = new Set<number>();
    while (g.ask) {
      const ask = g.ask;
      const j = save.log.findIndex(([id, a], k) => !used.has(k) && id === ask.id && valid(g.state, ask, a));
      if (j < 0) {
        // 명함을 드리는 물음이 생기기 전의 저장: 그때는 저절로 VIP가 됐으므로 드린 것으로 잇는다
        // 물건을 꺼내 드리는 물음도 뒤에 생겼다. 답은 하나뿐이다
        const late = ask.id.endsWith(CARD_ASK) ? 'yes' : ask.kind === 'choice' && ask.id.endsWith(HAND_ASK) ? ask.options[0]?.id : undefined;
        if (late && save.log.length > Math.max(-1, ...used) + 1) { g.answer(late); continue; }
        break;
      }
      used.add(j);
      g.answer((save.log[j] as [string, string])[1]);
    }
    return g;
  }
}

/** 목표를 낮추기 전의 저장에는 oldDays가 없다. 정산서를 덮은 날까지는 그때의 목표로 되살려야 손님이 오간 기록이 그대로 이어진다 */
const settled = (log: readonly [string, string][]): number => log.filter(([id]) => /^(d\d\.)?report$/.test(id)).length;

export const SAVE_KEY = 'lumiere.save.v2';
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function writeSave(store: Store, s: SaveV2): boolean {
  try { store.setItem(SAVE_KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function readSave(store: Store): SaveV2 | null | 'corrupt' {
  let raw: string | null = null;
  try { raw = store.getItem(SAVE_KEY); } catch { return null; }
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw) as Partial<SaveV2> | null;
    const ok = !!s && s.v === 2 && typeof s.name === 'string' && s.name.length > 0 && typeof s.seed === 'number' && Array.isArray(s.log)
      && s.log.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string'));
    return ok ? { v: 2, name: s.name as string, seed: s.seed as number, log: s.log as [string, string][], oldDays: typeof s.oldDays === 'number' ? s.oldDays : settled(s.log as [string, string][]), day: Number(s.day) || 1, clock: String(s.clock ?? '') } : 'corrupt';
  } catch { return 'corrupt'; }
}
