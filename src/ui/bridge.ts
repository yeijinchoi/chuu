import type { Session } from '../core/session';
import type { GameEvent } from '../core/types';

/** 이벤트를 받은 UI의 응답: continue = 다음 이벤트로, wait = 사용자가 넘기거나 연출이 끝날 때까지 멈춤 */
export type Flow = 'continue' | 'wait';

export interface EventSink {
  onEvent(e: GameEvent): Flow;
  /** 다음 물음에 닿았다: 거기에 맞는 입력 UI를 보여 준다 */
  onIdle(): void;
  /** 답을 하나 받아들였다 (저장하는 때) */
  onAnswer(): void;
}

/** Session을 감싼다. 일을 하나씩 꺼내 UI에 전달하고, 대사는 사용자가 넘길 때까지 멈춘다. */
export class Bridge {
  private paused = false;
  private pumping = false;

  constructor(readonly game: Session, private readonly sink: EventSink) {}

  /** 대사나 연출이 흐르는 중이다 */
  get busy(): boolean { return this.paused || this.pumping || this.game.ask === null; }

  start(): void { this.pump(); }

  dispatch(answer: string): void {
    if (this.busy || !this.game.feed(answer)) return; // 대사가 진행되는 동안의 입력은 무시한다
    this.sink.onAnswer();
    this.pump();
  }

  /** 멈춘 이벤트(대사)를 사용자가 넘겼다 */
  release(): void {
    if (!this.paused) return;
    this.paused = false;
    this.pump();
  }

  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.paused) {
        const e = this.game.next();
        if (!e) break;
        if (this.sink.onEvent(e) === 'wait') this.paused = true;
      }
    } finally {
      this.pumping = false;
    }
    if (!this.paused && this.game.ask) this.sink.onIdle();
  }
}
