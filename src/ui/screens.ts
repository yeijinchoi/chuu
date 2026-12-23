import { STORY, keptDef, personName } from '../core/data';
import { reportOf, total } from '../core/results';
import type { KeptId, NotePage, State } from '../core/types';
import { itemImg, stampEl } from './card';
import { button, el, t, won } from './dom';
import { sfx } from './sfx';

export interface Overlay {
  root: HTMLElement;
  /** 키를 소비했으면 true */
  key(e: KeyboardEvent): boolean;
  close(): void;
}

function mount(host: HTMLElement, root: HTMLElement): Overlay {
  host.appendChild(root);
  return { root, key: () => false, close: () => root.remove() };
}

/**
 * S00: 타이틀 (SCRIPT_V2_DAY1). 검은 화면 0.4초 → 필리그리 프레임 → 로고 → "•••" 입력 중(1.2초, phone_buzz)
 * → 「방문 일정을 말씀해 주세요.」 말풍선 → 메뉴. Space·Enter·클릭은 끝 상태로 건너뛴다.
 * 움직임을 줄이면 처음부터 끝 상태다.
 */
export function titleScreen(host: HTMLElement, o: { canResume: boolean; corrupt: boolean; onStart: () => void; onResume: () => void }): Overlay {
  const root = el('div', 'screen screen--title');
  const frame = el('div', 'title__frame');
  const art = el('div', 'title__art');
  const logo = el('img', 'title__logo');
  logo.src = 'art/brand/logo-full.png';
  logo.alt = '';
  logo.width = 200;
  logo.height = 205;
  art.append(logo, el('span', 'title__glint'));
  const h = el('h1', 'visually-hidden', t('title.message'));
  const typing = el('div', 'title__typing');
  const typingRow = el('div', 'bubble-row bubble-row--in');
  const dots = el('div', 'bubble bubble--in bubble--typing');
  dots.setAttribute('role', 'status');
  dots.setAttribute('aria-label', t('phone.typing'));
  for (let i = 0; i < 3; i++) dots.append(el('i'));
  typingRow.append(dots);
  typing.append(typingRow);
  const msg = el('div', 'title__msg');
  const from = el('div', 'title__from', t('title.from'));
  const msgRow = el('div', 'bubble-row bubble-row--in');
  msgRow.append(el('div', 'bubble bubble--in', t('title.message')));
  const line = el('div', 'title__line'); // 시각은 말풍선 옆에 붙는다
  line.append(msgRow, el('div', 'title__time', t('title.time')));
  msg.append(from, line);
  const menu = el('div', 'title__menu');
  const start = button('btn', '', o.onStart);
  start.append(el('span', 'btn__key', `[${t('title.keyEnter')}]`), document.createTextNode(` ${t('title.start')}`));
  menu.append(start);
  if (o.canResume) {
    const c = button('btn', '', o.onResume);
    c.append(el('span', 'btn__key', `[${t('title.keyC')}]`), document.createTextNode(` ${t('title.resume')}`));
    menu.append(c);
  }
  if (o.corrupt) menu.append(el('div', 'title__warn', t('title.corrupt')));
  frame.append(art, typing, msg, menu);
  root.append(h, frame);
  host.appendChild(root);

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  // 단계는 클래스를 더하기만 한다. is-msg가 붙으면 CSS가 입력 중 말풍선을 가린다.
  const add = (c: string): void => { root.classList.add(c); };
  const timers: number[] = [];
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    timers.forEach((id) => window.clearTimeout(id));
    add('is-frame'); add('is-logo'); add('is-typing'); add('is-msg'); add('is-menu');
    start.focus();
  };
  // 시간표: 0.4 프레임 · 1.0 로고 · 1.6 입력 중(1.2초, phone_buzz) · 2.8 제목 · 3.0 메뉴
  if (reduced) finish();
  else {
    timers.push(window.setTimeout(() => add('is-frame'), 400));
    timers.push(window.setTimeout(() => add('is-logo'), 1000));
    timers.push(window.setTimeout(() => { add('is-typing'); sfx.play('phone_buzz'); }, 1600));
    timers.push(window.setTimeout(() => add('is-msg'), 2800));
    timers.push(window.setTimeout(() => finish(), 3000));
  }

  const ov: Overlay = {
    root,
    key: (e) => {
      if (!done) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { finish(); return true; }
        return true;
      }
      if (e.key === 'Enter' && document.activeElement === document.body) { o.onStart(); return true; }
      if ((e.key === 'c' || e.key === 'C') && o.canResume) { o.onResume(); return true; }
      return false;
    },
    close: () => { timers.forEach((id) => window.clearTimeout(id)); root.remove(); },
  };
  root.addEventListener('click', (e) => {
    if (!done && !(e.target as HTMLElement).closest('button')) finish();
  });
  return ov;
}

/** S00 이름 입력: 최대 6자, 기본값 정연 (strings defaultPlayerName) */
export function nameScreen(host: HTMLElement, onDone: (name: string) => void): Overlay {
  const root = el('div', 'screen screen--name');
  const box = el('div', 'panel name');
  const lbl = el('label', 'name__label', STORY.opening.ask);
  const input = el('input', 'name__input');
  input.type = 'text';
  input.maxLength = 6;
  input.value = t('defaultPlayerName');
  input.id = 'name-input';
  lbl.htmlFor = input.id;
  const ok = button('btn', '', () => onDone(input.value.trim() || t('defaultPlayerName')));
  ok.append(el('span', 'btn__key', `[${t('title.keyEnter')}]`), document.createTextNode(` ${t('title.confirm')}`));
  box.append(lbl, input, ok);
  root.append(box);
  const ov = mount(host, root);
  input.focus();
  input.select();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onDone(input.value.trim() || t('defaultPlayerName')); }
  });
  return ov;
}

/**
 * 1일차 튜토리얼 쪽지: 로즈가 붙여 둔 설명. 넘겨야 다음으로 간다.
 * 장면을 가리지 않게 작은 종이 한 장만 뜨고, 설명하는 자리(target)에 테두리가 켜진다.
 */
export function guideScreen(host: HTMLElement, o: { title: string; text: string; targets: HTMLElement[]; onDone: () => void; onSkip: () => void }): Overlay {
  const root = el('div', 'guide');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', `${t('guide.from')} · ${o.title}`);
  const paper = el('div', 'guide__paper');
  // 제목은 쓰지 않는다(사용자 지시). 읽어 주기용 이름과 업무폰 메모 목록에만 남는다
  // 한 문장이 한 줄이다. 길게 붙어 있으면 읽지 않고 넘기게 된다
  const list = el('ul', 'guide__list');
  list.append(...o.text.split(/(?<=[.?!]) /).map((x) => el('li', 'guide__line', x)));
  // 확인은 체크가 찍힌 봉랍 하나. 글자는 읽어 주기용 이름으로만 남긴다
  const ok = button('guide__ok', '', o.onDone);
  ok.setAttribute('aria-label', t('guide.ok'));
  ok.title = t('title.keyEnter');
  const row = el('div', 'guide__row');
  const skip = button('guide__skip', t('guide.skip'), o.onSkip);
  row.append(skip, ok);
  paper.append(list, row);
  root.append(paper);
  const ov = mount(host, root);
  o.targets.forEach((x) => x.classList.add('is-guided'));
  const born = performance.now();
  // 대사를 넘기던 키가 이어져 쪽지까지 넘기지 않게 잠깐 기다린다
  ov.key = (e) => { if ((e.key !== 'Enter' && e.key !== ' ') || document.activeElement === skip) return false; e.preventDefault(); if (!e.repeat && performance.now() - born > 350) o.onDone(); return true; };
  ov.close = () => { o.targets.forEach((x) => x.classList.remove('is-guided')); root.remove(); };
  return ov;
}

/**
 * RulesNote: 크림색 종이 쪽지(−2°). 새벽 쪽지는 한 단계 어두운 종이.
 * 종이는 스크롤하지 않는다: 줄을 채우다 넘치면 다음 장으로 넘긴다(장 수는 화면 크기에 맞춰 잰다).
 */
export function noteScreen(host: HTMLElement, o: { lines: string[]; dawn: boolean; action: string; /** 쪽지 아래에 한 번만 뜨는 안내 */ once?: string; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--note');
  const paper = el('div', `note${o.dawn ? ' note--dawn' : ''}`);
  const [head, ...rest] = o.lines;
  // 받는 사람("신입 씨에게")처럼 짧은 첫 줄만 큰 머리말로. 긴 안내 문장은 본문 크기로 쓴다
  const heading = el('div', (head ?? '').length <= 14 ? 'note__head' : 'note__line note__lead', head ?? '');
  const rows = rest.map((l) => {
    const bold = /^메종 뤼미에르/.test(l);
    const row = el('p', bold ? 'note__title' : /^\d+\./.test(l) ? 'note__rule' : l.startsWith('—') ? 'note__sign' : 'note__line', l);
    if (/^6\./.test(l)) row.classList.add('torn');
    return row;
  });
  const btnLabel = el('span');
  const done = button('btn note__btn', '', () => next());
  done.append(el('span', 'btn__key', `[${t('title.keyEnter')}]`), btnLabel);
  const pageNo = el('span', 'note__page');
  const hint = el('div', 'note__hint');
  hint.append(el('span', '', `[R] ${t('note.rereadHint')}`), pageNo);
  root.append(paper, ...(o.once ? [el('div', 'note__once', o.once)] : []), hint, done);
  const ov = mount(host, root);

  let pages: HTMLElement[][] = [[heading, ...rows]];
  let page = 0;
  /** 넘치기 직전까지 한 장에 담는다. 첫 장만 머리말(받는 사람)이 있다. */
  const overflows = (): boolean => paper.scrollHeight > paper.clientHeight + 1;
  /** 줄 묶음: 수칙 제목은 그 아래 수칙·서명과 한 묶음, 나머지 줄은 한 줄씩 */
  const blocks: HTMLElement[][] = [];
  for (const r of rows) {
    const joins = r.classList.contains('note__rule') || r.classList.contains('note__sign');
    const last = blocks[blocks.length - 1];
    if (joins && last && last[0]?.classList.contains('note__title')) last.push(r);
    else blocks.push([r]);
  }
  /** 넘치기 직전까지 한 장에 담는다. 묶음이 안 들어가면 통째로 다음 장, 묶음이 한 장보다 길면 줄 단위로 나눈다. */
  const paginate = (): void => {
    const out: HTMLElement[][] = [];
    let cur: HTMLElement[] = [heading];
    const newPage = (): void => { out.push(cur); cur = []; paper.replaceChildren(); };
    paper.replaceChildren(heading);
    for (const block of blocks) {
      paper.append(...block);
      if (!overflows()) { cur.push(...block); continue; }
      block.forEach((r) => r.remove());
      const hasBody = cur.some((x) => x !== heading);
      if (hasBody) {
        newPage();
        paper.append(...block);
        if (!overflows()) { cur.push(...block); continue; }
        block.forEach((r) => r.remove());
      }
      // 한 장에도 안 들어가는 묶음: 줄 단위로. 서명은 바로 앞 줄과 붙여서 혼자 넘어가지 않게 한다
      const units: HTMLElement[][] = [];
      for (const r of block) {
        const prev = units[units.length - 1];
        if (r.classList.contains('note__sign') && prev) prev.push(r);
        else units.push([r]);
      }
      for (const u of units) {
        paper.append(...u);
        if (overflows() && cur.some((x) => x !== heading)) { u.forEach((r) => r.remove()); newPage(); paper.append(...u); }
        cur.push(...u);
      }
    }
    out.push(cur);
    pages = out.filter((pg) => pg.length > 0);
    page = Math.min(page, pages.length - 1);
    show();
  };
  const show = (): void => {
    paper.replaceChildren(...(pages[page] ?? []));
    paper.classList.toggle('note--cont', page > 0);
    const last = page === pages.length - 1;
    btnLabel.textContent = ` ${last ? o.action : t('note.nextPage')}`;
    pageNo.textContent = pages.length > 1 ? ` · ${page + 1} / ${pages.length}` : '';
    done.focus();
  };
  const next = (): void => {
    if (page < pages.length - 1) { page++; sfx.play('paper_turn'); show(); return; }
    o.onDone();
  };
  const prev = (): void => { if (page > 0) { page--; show(); } };
  paginate();
  // 손글씨 글꼴이 늦게 오면 줄 높이가 바뀌므로 다시 잰다
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts && !fonts.check('16px GameHand')) void fonts.load('16px GameHand').then(() => { if (root.isConnected) paginate(); });
  ov.key = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); return true; }
    if (e.key === 'ArrowLeft' || e.key === 'Backspace') { e.preventDefault(); prev(); return true; }
    if (e.key === 'ArrowRight') { e.preventDefault(); if (page < pages.length - 1) next(); return true; }
    return false;
  };
  return ov;
}

/** [키] 글자가 붙은 단추 */
function keyBtn(key: string, label: string, run: () => void): HTMLButtonElement {
  const b = button('btn', '', run);
  b.append(el('span', 'btn__key', `[${key}]`), document.createTextNode(` ${label}`));
  return b;
}
const onEnter = (ov: Overlay, run: () => void): void => {
  ov.key = (e) => { if (e.key !== 'Enter') return false; e.preventDefault(); run(); return true; };
};
function kvRow(box: HTMLElement, k: string, v: string, cls = ''): HTMLElement {
  const row = el('div', 'kv');
  row.append(el('span', 'kv__k', k), el('span', `kv__v num ${cls}`.trim(), v));
  box.append(row);
  return row;
}

/** 쪽지의 줄: 접객 매너, 새벽 근무 수칙, 다음 날 더해진 수칙 */
export function noteLines(page: NotePage, name: string): string[] {
  const rules = (list: readonly { n: number; text: string }[]): string[] => list.map((r) => `${r.n}. ${r.text}`);
  const n = STORY.note, d = STORY.dawnNote, e = page === 'dawn4' ? STORY.dawnNote4 : page === 'dawn3' ? STORY.dawnNote3 : STORY.dawnNote2;
  const lines = page === 'manner' ? [n.to, ...n.body, n.title, ...rules(n.rules), n.from]
    : page !== 'dawn' ? [e.title, ...e.body, ...rules(e.rules)] : [d.title, ...d.body, ...rules(d.rules), d.foot];
  return lines.map((l) => l.replace(/\{name\}/g, name));
}

/** S14 정산서: 왼쪽 낮 판매, 오른쪽 밤 정산. 정가로 판 건은 줄이 빨갛게 칠해진다. 설명은 없다 */
export function resultsScreen(host: HTMLElement, s: Readonly<State>, onNext: () => void): Overlay {
  const r = reportOf(s);
  const root = el('div', 'screen screen--results');
  const sheet = el('div', 'panel ledger');
  sheet.dataset.many = String(r.night.length > 3); // 밤손님이 많은 날은 줄을 낮춰 한 화면에 담는다
  sheet.append(el('h2', 'ledger__title', t('results.title')));
  const cols = el('div', 'ledger__cols');
  const left = el('div', 'ledger__col');
  left.append(el('h3', 'ledger__h', t('results.day')));
  for (const x of r.sales) kvRow(left, x.name, won(x.amount), 'money');
  kvRow(left, t('results.daySum'), won(r.daySum), 'money').classList.add('kv--sum');
  for (const x of r.returns) kvRow(left, `${t('results.back')} · ${x.name}`, won(-x.amount), 'is-short');
  kvRow(left, t('results.target'), won(r.target));
  const right = el('div', 'ledger__col');
  right.append(el('h3', 'ledger__h', t('results.night')));
  for (const x of r.night) {
    const row = el('div', `night-row${x.kind === 'hide' ? ' night-row--list' : ''}`);
    const text = el('div', 'night-row__text');
    const top = el('div', 'night-row__line');
    top.append(el('span', '', x.name), el('span', 'num', won(x.amount)));
    text.append(top);
    if (x.comp > 0) {
      const line = el('div', 'night-row__line night-row__line--sub');
      line.append(el('span', '', t('results.comp', { name: personName(x.card.who) })), el('span', 'num', won(x.comp)));
      text.append(line);
    }
    row.append(itemImg(`kept_${x.card.item}`, 'night-row__icon'), text, stampEl(x.card.stamp));
    right.append(row);
  }
  if (r.night.length === 0) right.append(el('div', 'empty', t('results.none')));
  cols.append(left, el('div', 'ledger__rule'), right);
  const foot = el('div', 'ledger__foot');
  const sum = kvRow(foot, t('results.sum'), won(r.sum), r.missed ? 'is-short' : 'money');
  sum.classList.add('kv--sum');
  foot.append(el('div', 'ledger__line', `${t('results.manner')} ${r.manner} · ${t('results.violations')} ${r.violations} · ${t('results.calm')} ${r.calm}`));
  sheet.append(cols, foot);
  if (r.handover) sheet.append(el('p', 'ledger__comment', STORY.missed));
  if (s.excluded) for (const x of STORY.excluded.notice) sheet.append(el('p', 'ledger__comment', x));
  const next = keyBtn(t('title.keyEnter'), t('results.next'), onNext);
  const menu = el('div', 'screen-menu');
  menu.append(next);
  sheet.append(menu);
  root.append(sheet);
  const ov = mount(host, root);
  next.focus();
  onEnter(ov, onNext);
  return ov;
}

/** 돌아온 물건의 모습 */
const RETURNED_ICON: Partial<Record<KeptId, string>> = { gloves: 'kept_gloves_frost', necklace: 'kept_necklace_wet', tie: 'kept_tie_crumpled', pajama: 'kept_pajama_marks', coat: 'kept_coat_ice', watch: 'kept_watch_peel', cape: 'kept_cape_patch', umbrella: 'kept_umbrella_open' };
/** 떼는 것이 아닌 물건은 안내 문장이 다르다 */
const ACT_HINT: Partial<Record<KeptId, string>> = { tie: 'act.hintTie', coat: 'act.hintCoat', watch: 'act.hintWatch', umbrella: 'act.hintUmbrella' };

/** 이튿날 아침의 반품 영수증: 크림색 종이. 비고 칸에는 접수 카드에 적힌 만큼만 있다 */
export function returnedScreen(host: HTMLElement, o: { item: KeptId; amount: number; remark: string; first: boolean; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--note screen--returned');
  const paper = el('div', 'receipt');
  paper.append(el('div', 'receipt__title', t('returned.title')), itemImg(RETURNED_ICON[o.item] ?? `kept_${o.item}`, 'receipt__icon'));
  kvRow(paper, t('returned.item'), keptDef(o.item).name);
  kvRow(paper, t('returned.amount'), `−${won(o.amount)}`);
  kvRow(paper, t('returned.remark'), o.remark);
  paper.append(el('p', 'receipt__note', keptDef(o.item).returned));
  if (o.first) paper.append(el('p', 'receipt__note', STORY.morning.firstReturn));
  const ok = keyBtn(t('title.keyEnter'), t('returned.approve'), o.onDone);
  root.append(paper, ok);
  const ov = mount(host, root);
  ok.focus();
  onEnter(ov, o.onDone);
  return ov;
}

/** 태그를 떼거나 매듭을 푼다: 물건을 누르고 있으면 된다. 손을 떼면 처음으로 돌아가고, 떼기 전에는 그만둘 수 있다 */
export function actScreen(host: HTMLElement, o: { item: KeptId; reduced: boolean; onDone: (done: boolean) => void }): Overlay {
  const HOLD_MS = 1500;
  const root = el('div', 'screen screen--act');
  const box = el('div', 'panel act');
  const grip = el('button', 'act__item');
  grip.type = 'button';
  grip.setAttribute('aria-label', keptDef(o.item).name);
  const img = itemImg(`kept_${o.item}`, 'act__img');
  grip.append(img);
  const bar = el('div', 'act__bar');
  bar.setAttribute('role', 'progressbar');
  const cells = Array.from({ length: 12 }, () => el('i', 'act__cell'));
  bar.append(...cells);
  const cancel = button('btn', '', () => finish(false));
  cancel.append(el('span', 'btn__key', '[Esc]'), document.createTextNode(` ${t('act.cancel')}`));
  box.append(el('div', 'act__title', t(`act.${o.item}`)), grip, bar, el('div', 'hint', t(ACT_HINT[o.item] ?? 'act.hint')), cancel);
  root.append(box);
  const ov = mount(host, root);
  let since = 0;
  let timer = 0;
  let over = false;
  const paint = (k: number): void => {
    cells.forEach((c, i) => c.classList.toggle('is-on', i < Math.round(k * cells.length)));
    bar.setAttribute('aria-valuenow', String(Math.round(k * 100)));
  };
  const finish = (done: boolean): void => { if (over && !done) return; over = true; window.clearInterval(timer); o.onDone(done); };
  const release = (): void => { if (over) return; window.clearInterval(timer); timer = 0; grip.classList.remove('is-held'); paint(0); };
  const hold = (): void => {
    if (over || timer) return;
    since = performance.now();
    if (!o.reduced) grip.classList.add('is-held');
    timer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - since) / HOLD_MS);
      paint(k);
      if (k < 1) return;
      over = true;
      window.clearInterval(timer);
      grip.classList.remove('is-held');
      grip.classList.add('is-off');
      img.src = `art/items/kept_${o.item}_bare.png`;
      cancel.setAttribute('aria-disabled', 'true');
      sfx.play('paper_turn');
      window.setTimeout(() => finish(true), 900);
    }, 40);
  };
  grip.addEventListener('pointerdown', (e) => { e.preventDefault(); grip.focus(); hold(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) grip.addEventListener(ev, release);
  grip.addEventListener('contextmenu', (e) => e.preventDefault());
  grip.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
  grip.focus();
  ov.key = (e) => {
    if (e.key === 'Escape') { finish(false); return true; }
    if ((e.key === ' ' || e.key === 'Enter') && document.activeElement !== cancel) { e.preventDefault(); hold(); return true; }
    return false;
  };
  ov.close = () => { window.clearInterval(timer); root.remove(); };
  return ov;
}

/** 여기까지: 만든 데까지 왔다는 것과 날마다 남긴 것을 보여 준다 */
export function endScreen(host: HTMLElement, s: Readonly<State>, o: { onAgain: () => void; onTitle: () => void }): Overlay {
  const root = el('div', 'screen screen--ending screen--end');
  root.append(el('h2', 'ending__title', t(s.excluded ? 'ending.excludedTitle' : 'ending.title')), el('p', 'ending__text', t(s.excluded ? 'ending.excludedText' : 'ending.text')));
  const box = el('div', 'panel ledger end-sum');
  for (let day = 1; day < s.day; day++) kvRow(box, t('ending.sum', { n: day }), won(total(s, day)), 'money');
  for (const c of s.cards) kvRow(box, keptDef(c.item).name, t(`card.stamp.${c.stamp}`));
  root.append(box);
  const menu = el('div', 'screen-menu');
  const again = keyBtn(t('title.keyEnter'), t('ending.again'), o.onAgain);
  menu.append(again, button('btn', t('ending.toTitle'), o.onTitle));
  root.append(menu);
  const ov = mount(host, root);
  again.focus();
  ov.key = (e) => { if (e.key !== 'Enter' || document.activeElement !== again) return false; e.preventDefault(); o.onAgain(); return true; };
  return ov;
}
