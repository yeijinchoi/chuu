import { SEEKER, STORY, dawnNote, dawnPage, keptDef, personName } from '../core/data';
import { codaOf, reportOf, total } from '../core/results';
import type { KeptCard, KeptId, NotePage, State } from '../core/types';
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
  menu.append(o.corrupt ? el('div', 'title__warn', t('title.corrupt')) : el('div', 'title__save', t('title.save')));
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
  const paper = el('div', 'letter guide__paper');
  // 제목은 쓰지 않는다(사용자 지시). 읽어 주기용 이름과 업무폰 메모 목록에만 남는다
  // 한 문장이 한 줄이다. 길게 붙어 있으면 읽지 않고 넘기게 된다
  const list = el('ul', 'guide__list');
  list.append(...o.text.split(/(?<=[.?!]) /).map((x) => el('li', 'guide__line', x)));
  // 확인은 체크가 찍힌 봉랍 하나. 글자는 읽어 주기용 이름으로만 남긴다
  const ok = button('letter__seal guide__ok', '', o.onDone);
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
 * RulesNote: 로즈의 쪽지와 같은 덩굴장미 편지지. 제목 없이 글만 쓰고, 체크가 찍힌 봉랍으로 넘긴다.
 * 편지지는 스크롤하지 않는다: 줄을 채우다 넘치면 다음 장으로 넘긴다(장 수는 화면 크기에 맞춰 잰다).
 */
export function noteScreen(host: HTMLElement, o: { lines: string[]; action: string; /** 쪽지 아래에 한 번만 뜨는 안내 */ once?: string; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--note');
  const paper = el('div', 'letter note');
  const body = el('div', 'note__body');
  body.tabIndex = -1; // 초점은 글에 둔다. Enter는 화면이 받는다
  const rows = o.lines.map((l) => {
    const rule = /^(\d+\.) (.*)$/.exec(l);
    if (!rule) return el('p', l.startsWith('—') ? 'note__sign' : 'note__line', l);
    const row = el('p', 'note__rule');
    row.append(el('span', 'note__n', rule[1]), el('span', '', rule[2]));
    if (rule[1] === '6.') row.classList.add('torn');
    return row;
  });
  const done = button('letter__seal', '', () => next());
  done.title = t('title.keyEnter');
  const pageNo = el('span');
  const hint = el('div', 'note__hint');
  hint.append(el('span', '', `[R] ${t('note.rereadHint')}`), pageNo);
  paper.append(body, done);
  root.append(paper, ...(o.once ? [el('div', 'note__once', o.once)] : []), hint);
  const ov = mount(host, root);

  let pages: HTMLElement[][] = [rows];
  let page = 0;
  /** 넘치기 직전까지 한 장에 담는다. 서명은 바로 앞 줄과 붙여서 혼자 넘어가지 않게 한다 */
  const paginate = (): void => {
    const blocks: HTMLElement[][] = [];
    for (const r of rows) {
      const last = blocks[blocks.length - 1];
      if (r.classList.contains('note__sign') && last) last.push(r); else blocks.push([r]);
    }
    pages = [];
    let cur: HTMLElement[] = [];
    body.style.minHeight = '';
    body.replaceChildren();
    for (const block of blocks) {
      body.append(...block);
      if (cur.length > 0 && body.scrollHeight > body.clientHeight + 1) { pages.push(cur); cur = []; body.replaceChildren(...block); }
      cur.push(...block);
    }
    pages.push(cur);
    const first = rows.findIndex((r) => r.classList.contains('note__rule'));
    // 마지막 장에 한두 줄만 남으면 앞 장의 줄을 넘겨 세 줄을 채운다
    const [before, end] = pages.slice(-2);
    while (first === 1 && before && end && end.length < 3 && before.length > 3) end.unshift(before.pop() as HTMLElement);
    // 두 장으로 나뉠 때 번호 붙은 줄이 한 장에 다 들어가면 인사말과 나눠 놓는다. 인사말이 한 줄뿐이면 첫 장이 비어 보이므로 그대로 둔다
    if (pages.length === 2 && first > 1) {
      body.replaceChildren(...rows.slice(first));
      if (body.scrollHeight <= body.clientHeight + 1) pages = [rows.slice(0, first), rows.slice(first)];
    }
    // 장마다 편지지 크기가 같아야 봉랍이 제자리에 있다
    if (pages.length > 1) body.style.minHeight = `${Math.max(...pages.map((p) => { body.replaceChildren(...p); return body.offsetHeight; }))}px`;
    page = Math.min(page, pages.length - 1);
    show();
  };
  const show = (): void => {
    body.replaceChildren(...(pages[page] ?? []));
    done.setAttribute('aria-label', page === pages.length - 1 ? o.action : t('note.nextPage'));
    pageNo.textContent = pages.length > 1 ? ` · ${page + 1} / ${pages.length}` : '';
    body.focus({ preventScroll: true });
  };
  const next = (): void => {
    if (page < pages.length - 1) { page++; sfx.play('paper_turn'); show(); return; }
    o.onDone();
  };
  const prev = (): void => { if (page > 0) { page--; show(); } };
  paginate();
  // 글꼴이 늦게 오면 줄 높이가 바뀌므로 다시 잰다
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts && fonts.status !== 'loaded') void fonts.ready.then(() => { if (root.isConnected) paginate(); });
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
  const n = STORY.note, d = page === 'manner' ? null : dawnNote(dawnPage(page));
  const lines = !d ? [n.to, ...n.body, ...rules(n.rules), n.from] : [...d.body, ...rules(d.rules), ...(d.foot ? [d.foot] : [])];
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
  if (s.excludedOn === s.day) for (const x of STORY.excluded.notice) sheet.append(el('p', 'ledger__comment', x));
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
const RETURNED_ICON: Partial<Record<KeptId, string>> = { gloves: 'kept_gloves_frost', necklace: 'kept_necklace_wet', tie: 'kept_tie_crumpled', pajama: 'kept_pajama_marks', coat: 'kept_coat_ice', watch: 'kept_watch_peel', cape: 'kept_cape_patch', umbrella: 'kept_umbrella_open', shoes: 'kept_shoes_dirt', suitcase: 'kept_suitcase_cut', key: 'kept_key', glasses: 'kept_glasses_ink', pot: 'kept_pot_wet', earphone: 'kept_earphone', nametag: 'kept_nametag_back', charger: 'kept_charger' };
/** 떼는 동안 보이는 모습. 명찰은 뒷면을 긁는다 */
const ACT_ICON: Partial<Record<KeptId, string>> = { nametag: 'kept_nametag_back' };
/** 떼는 것이 아닌 물건은 안내 문장이 다르다 */
const ACT_HINT: Partial<Record<KeptId, string>> = { tie: 'act.hintTie', coat: 'act.hintCoat', watch: 'act.hintWatch', umbrella: 'act.hintUmbrella', shoes: 'act.hintShoes', suitcase: 'act.hintSuitcase', key: 'act.hintKey', glasses: 'act.hintGlasses', pot: 'act.hintPot', earphone: 'act.hintEarphone', nametag: 'act.hintNametag', charger: 'act.hintCharger' };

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
  const img = itemImg(ACT_ICON[o.item] ?? `kept_${o.item}`, 'act__img');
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
  root.addEventListener('contextmenu', (e) => e.preventDefault()); // 길게 눌러도 그림 저장 메뉴가 뜨지 않게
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

/** 낮손님과 밤손님 한 쌍. 밤손님이 찾아오지 않은 물건에는 낮손님 이름만 있다 */
function pairRow(s: Readonly<State>, c: KeptCard, cls: string): HTMLElement {
  const row = el('div', cls);
  const night = s.deals.some((d) => d.item === c.item) ? SEEKER[c.item] : undefined;
  const text = el('div', 'pair__text');
  text.append(el('span', 'pair__who', night ? t('coda.pair', { day: personName(c.who), night: personName(night) }) : personName(c.who)), el('span', 'pair__item', keptDef(c.item).name));
  row.append(itemImg(`kept_${c.item}`, 'pair__icon'), text, stampEl(c.stamp));
  return row;
}

/** 일요일 정산 뒤의 주간 장부 */
export function weekScreen(host: HTMLElement, s: Readonly<State>, onNext: () => void): Overlay {
  const root = el('div', 'screen screen--week');
  const sheet = el('div', 'panel ledger week');
  sheet.append(el('h2', 'ledger__title', t('week.title')), el('p', 'week__text', t('week.text')));
  const list = el('div', 'week__list');
  for (const c of s.cards) list.append(pairRow(s, c, 'pair'));
  if (s.cards.length === 0) list.append(el('div', 'empty', t('week.empty')));
  const next = keyBtn(t('title.keyEnter'), t('week.next'), onNext);
  const menu = el('div', 'screen-menu');
  menu.append(next);
  sheet.append(list, menu);
  root.append(sheet);
  const ov = mount(host, root);
  next.focus();
  onEnter(ov, onNext);
  return ov;
}

/** 누르면 넘어가는 검은 화면 */
function pressOn(ov: Overlay, run: () => void): Overlay {
  ov.root.addEventListener('click', run);
  ov.key = (e) => { if (e.key !== 'Enter' && e.key !== ' ') return false; e.preventDefault(); if (!e.repeat) run(); return true; };
  return ov;
}

/** 다음 날로 넘어가는 날짜 화면. 저절로 닫히고, 누르면 바로 닫힌다 */
export function dayScreen(host: HTMLElement, o: { title: string; sub: string; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--day');
  const card = el('div', 'day-card');
  card.setAttribute('role', 'status');
  card.append(el('p', 'day-card__title', o.title), el('p', 'day-card__sub', o.sub));
  root.append(card);
  let done = false;
  const finish = (): void => { if (done) return; done = true; window.clearTimeout(timer); o.onDone(); };
  const timer = window.setTimeout(finish, DAY_MS);
  const ov = pressOn(mount(host, root), finish);
  return { ...ov, close: () => { done = true; window.clearTimeout(timer); ov.close(); } };
}
const DAY_MS = 2200;

/** 검은 화면의 자막 한 줄 */
export function captionScreen(host: HTMLElement, o: { text: string; onDone: () => void }): Overlay {
  const root = el('div', 'screen screen--caption');
  const text = el('p', 'caption__text', o.text);
  text.setAttribute('role', 'status');
  root.append(text, el('div', 'caption__hint', t('caption.next')));
  return pressOn(mount(host, root), o.onDone);
}

/** 마지막 화면: 닫힌 짝이 한 줄씩 지나가고, 명단 줄이 한 번 더 비치고, 일요일에 숨겨 판 물건이 상자에 담겨 온다 */
export function codaScreen(host: HTMLElement, s: Readonly<State>, o: { reduced: boolean; onDone: () => void }): Overlay {
  const c = codaOf(s);
  const root = el('div', 'screen screen--coda');
  const page = el('div', 'coda');
  root.append(page, el('div', 'caption__hint', t('caption.next')));
  const cut = (id: string): HTMLElement => {
    const box = el('div', 'coda__cut');
    const img = el('img', 'coda__art');
    img.src = `art/cuts/${id}.png`;
    img.alt = '';
    box.append(img);
    return box;
  };
  const pages: (() => void)[] = [];
  if (c.rows.length > 0) pages.push(() => {
    const list = el('div', 'coda__list');
    list.dataset.many = String(c.rows.length > 7);
    c.rows.forEach((x, i) => { const r = pairRow(s, x, 'pair coda__row'); if (!o.reduced) r.style.animationDelay = `${i * 700}ms`; list.append(r); });
    page.replaceChildren(list);
  });
  pages.push(() => { const box = cut('mon_terminal'); box.append(terminalRow(c.roster)); page.replaceChildren(box); });
  for (const item of c.boxes) pages.push(() => page.replaceChildren(cut(`box_${item}`), el('p', 'coda__text', keptDef(item).returned)));
  let at = -1;
  let since = 0;
  const next = (): void => {
    const list = page.querySelector('.coda__list');
    // 줄이 다 지나가기 전에 누르면 남은 줄이 먼저 나온다
    if (list && !list.classList.contains('is-all') && !o.reduced && performance.now() - since < c.rows.length * 700) { list.classList.add('is-all'); return; }
    at++;
    since = performance.now();
    const p = pages[at];
    if (p) p(); else o.onDone();
  };
  const ov = pressOn(mount(host, root), next);
  next();
  return ov;
}

/** 단말기 화면의 맨 아래 줄 */
export function terminalRow(text: string): HTMLElement { return el('div', 'inset inset--terminal', text); }

/** 끝 화면: 날마다 남긴 것을 보여 준다 */
export function endScreen(host: HTMLElement, s: Readonly<State>, o: { onAgain: () => void; onTitle: () => void }): Overlay {
  const root = el('div', 'screen screen--ending screen--end');
  root.append(el('h2', 'ending__title', t('ending.title')), el('p', 'ending__text', t('ending.text')));
  const box = el('div', 'panel ledger end-sum');
  const days = el('div', 'ledger__col'), items = el('div', 'ledger__col');
  for (let day = 1; day <= s.day; day++) kvRow(days, t('ending.sum', { n: day }), won(total(s, day)), 'money');
  for (const c of s.cards) kvRow(items, keptDef(c.item).name, t(`card.stamp.${c.stamp}`));
  box.append(days, items);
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
