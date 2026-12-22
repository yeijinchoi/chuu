import { STORY } from '../core/data';
import { el, t } from './dom';
import type { Overlay } from './screens';
import { sfx } from './sfx';

/**
 * 오프닝: 이름을 적은 뒤, 서윤의 문자와 사흘 뒤 점장 로즈의 문자를 본다. 글은 story.json의 opening에 있다.
 *
 * 진행: 장면 자막은 Space/Enter/클릭을 기다리고, 문자는 "입력 중" 뒤에 저절로 온다.
 * 누르면 기다림을 건너뛴다. Esc는 끝까지 한 번에 건너뛴다.
 */
interface OpeningStep { kind: 'scene' | 'chat' | 'in' | 'out' | 'typing' | 'wait'; text: string; ms?: number }

/** "보낸 사람: 글" 줄을 문자 창의 단계로 바꾼다. "나"가 보낸 줄은 오른쪽 말풍선이다 */
function openingSteps(): OpeningStep[] {
  const o = STORY.opening;
  const chat = (lines: readonly string[]): OpeningStep[] => {
    const rows = lines.map((l) => { const i = l.indexOf(':'); return { who: l.slice(0, i), text: l.slice(i + 1).trim() }; });
    return [{ kind: 'chat', text: rows[0]?.who ?? '' }, ...rows.map((r): OpeningStep => ({ kind: r.who === '나' ? 'out' : 'in', text: r.text }))];
  };
  return [
    { kind: 'scene', text: o.caption1 }, ...chat(o.seoyun),
    { kind: 'typing', text: '', ms: 2400 }, // 쓰다가 멈춘 "입력 중": 다음 말풍선은 오지 않는다
    { kind: 'wait', text: '' },
    { kind: 'scene', text: o.caption2 }, ...chat(o.rose),
    { kind: 'wait', text: '' },
  ];
}

export function openingScreen(host: HTMLElement, o: { name: string; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--opening');
  const col = el('div', 'opening');
  const scene = el('div', 'opening__scene');
  const phone = el('div', 'opening__phone');
  const from = el('div', 'opening__from');
  const chat = el('div', 'opening__chat chat');
  chat.setAttribute('role', 'log');
  phone.append(from, chat);
  phone.hidden = true;
  const hint = el('div', 'opening__hint', `[Space] ${t('opening.next')} · [Esc] ${t('opening.skip')}`);
  col.append(scene, phone, hint);
  root.append(col);
  host.appendChild(root);

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let fast = false; // Esc: 끝까지 건너뛴다
  let closed = false;
  let poke: (() => void) | null = null; // 지금 기다리는 것을 끝낸다

  /** ms만큼 기다린다. 누르거나 건너뛰면 바로 끝난다 */
  const sleep = (ms: number): Promise<void> => new Promise((res) => {
    if (fast || closed) { res(); return; }
    const id = window.setTimeout(() => { poke = null; res(); }, reduced ? Math.min(ms, 200) : ms);
    poke = () => { window.clearTimeout(id); poke = null; res(); };
  });
  /** 누를 때까지 기다린다 */
  const waitInput = (): Promise<void> => new Promise((res) => {
    if (fast || closed) { res(); return; }
    root.classList.add('is-waiting');
    poke = () => { poke = null; root.classList.remove('is-waiting'); res(); };
  });
  const fill = (s: string): string => s.replace(/\{name\}/g, o.name);

  const bubble = (dir: 'in' | 'out', s: string): void => {
    const row = el('div', `bubble-row bubble-row--${dir}`);
    row.append(el('div', `bubble bubble--${dir}`, s));
    chat.append(row);
    chat.scrollTop = chat.scrollHeight;
  };
  const typingRow = (): HTMLElement => {
    const row = el('div', 'bubble-row bubble-row--in');
    const dots = el('div', 'bubble bubble--in bubble--typing');
    dots.setAttribute('aria-label', t('phone.typing'));
    for (let i = 0; i < 3; i++) dots.append(el('i'));
    row.append(dots);
    chat.append(row);
    chat.scrollTop = chat.scrollHeight;
    return row;
  };
  const run = async (): Promise<void> => {
    for (const st of openingSteps()) {
      if (closed) return;
      switch (st.kind) {
        case 'scene':
          scene.textContent = st.text;
          phone.hidden = true;
          await waitInput();
          break;
        case 'wait':
          await waitInput();
          break;
        case 'chat':
          // 새 대화: 화면을 비우고 보낸 사람을 바꾼다
          phone.hidden = false;
          from.textContent = st.text;
          chat.replaceChildren();
          break;
        case 'in': {
          const row = typingRow();
          await sleep(st.ms ?? 900);
          row.remove();
          bubble('in', fill(st.text));
          sfx.play('msg_recv');
          await sleep(700);
          break;
        }
        case 'out':
          await sleep(500);
          bubble('out', fill(st.text));
          sfx.play('msg_send');
          await sleep(600);
          break;
        case 'typing': {
          const row = typingRow();
          await sleep(st.ms ?? 2000);
          row.remove();
          break;
        }
      }
    }
    if (!closed) o.onDone();
  };
  void run();

  const advance = (): void => { poke?.(); };
  root.addEventListener('click', advance);
  return {
    root,
    key: (e) => {
      if (e.key === 'Escape') { fast = true; advance(); return true; }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); advance(); return true; }
      return true;
    },
    close: () => { closed = true; poke?.(); root.remove(); },
  };
}
