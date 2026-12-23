import { textable, textedToday } from '../core/afternoon';
import { DAY_PEOPLE, STORY, TEMPLATES, dayDef, personName, productById } from '../core/data';
import { total } from '../core/results';
import type { Session } from '../core/session';
import type { DayPerson, Message, PersonId, Shift, TemplateId } from '../core/types';
import { keptCardEl } from './card';
import { button, el, t, won } from './dom';
import { Notifier } from './notify';
import { phoneGlyph, type PhoneGlyph } from './phoneIcons';
import { sfx } from './sfx';
import { batteryEl, charge, fillMobileStatus, isShort, man, phoneDark, phoneGone } from './status';

/** 업무폰의 앱 화면. card는 연락처 앱 안의 「접수 카드」 탭, ledger는 검은 아이콘의 「새벽 장부」다. */
export type PhoneTab = 'messages' | 'contacts' | 'card' | 'notes' | 'ledger';
type AppId = 'messages' | 'contacts' | 'notes' | 'black';
const APP_OF: Record<PhoneTab, AppId> = { messages: 'messages', contacts: 'contacts', card: 'contacts', notes: 'notes', ledger: 'black' };
export const ME = 'me'; // 04:44 문자의 발신자 "나"
type Folder = 'rules' | 'tips' | 'trash';
type ChipStage = 'sending' | 'sent' | 'replied';

export interface PhoneHost {
  game(): Session | null;
  dispatch(answer: string): void;
  /** 브리지가 이벤트를 흘려보내는 중이다(답장 대기 포함) */
  busy(): boolean;
}

export interface PhoneOpts {
  reduced: boolean;
  /** 모바일 상단 명판 (데스크톱에서는 숨겨진다) */
  mirror: HTMLElement;
  /** 알림 점이 켜지거나 꺼질 때 (모바일 탭 바의 점) */
  onBadge(on: boolean): void;
  /** 홈 화면에서 더 뒤로 갔을 때 (모바일: 시트를 내린다) */
  onExit(): void;
  /** 04:44 답장을 정했을 때 (장면의 실루엣을 옅게 하는 데 쓴다) */
  onClosing(reply: boolean): void;
}

/** 게임 시각 "13:52" → "오후 01:52" */
const kTime = (clock: string): string => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${t(h >= 12 ? 'phone.time.pm' : 'phone.time.am')} ${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** 이니셜 아바타 */
const avatar = (name: string, cls = ''): HTMLElement => el('span', `avatar ${cls}`.trim(), name.trim().charAt(0) || '?');

/** 업무폰 화면: 기기 틀 안의 상태줄, 홈 화면(앱 4개와 독), 메시지·연락처·메모·새벽 장부 앱. */
export class Phone {
  tab: PhoneTab = 'contacts';
  /** 홈 화면이 떠 있다 */
  home = true;
  /** 열려 있는 대화방: 손님 id 또는 me */
  private view: string | null = null;
  /** 아직 말풍선으로 보이지 않는 답장(입력 중) */
  private hold: Message | null = null;
  private sending: Message | null = null;
  private chipStage = new Map<string, ChipStage>();
  private template: TemplateId | null = null;
  private lastSig = '';
  private lastCount = 0;
  private hit: { delta: number; until: number } | null = null;
  private closing = false;
  private closingPreview: string | null = null;
  private screenOff = false;
  /** 막 열린 검은 아이콘: 눌러 보기 전까지 점이 남는다 */
  private bookNew = false;
  private bookPulse = false;
  /** 문자 마치기를 한 번 눌렀다: 확인을 기다린다 (뒤로·홈 버튼 바로 위라 잘못 눌리기 쉬워서) */
  private confirmFinish = false;
  /** 연락처 명부에서 연 손님 */
  private contactKey: DayPerson | null = null;
  private cardAct: 'tier' | 'memo' | 'call' | null = null;
  private noteSel: string | null = null;
  private noteFolder: Folder | null = null;
  /** 새벽 수칙이 막 열렸다: 메모 목록에서 한 번 맥박친다 */
  private dawnNew = false;
  private notifier!: Notifier;
  private visible = true;
  /** 앱별 알림 점(메시지 배지는 unreadKeys로 센다) */
  private unread = new Set<AppId>();
  /** 읽지 않은 대화방 */
  private unreadKeys = new Set<string>();
  private pulseNow = new Set<AppId>();
  private lastBadge = false;
  /** 04:44 문자 목록이 거슬러 올라가는 중이거나 멈춰 있다 */
  private dates: HTMLElement | null = null;
  /** 입력줄을 눌러 템플릿 패널(키보드 자리)이 올라와 있다 */
  private panelOpen = false;
  private readonly root: HTMLElement;
  private readonly screen = el('div', 'phone__screen');
  private readonly island = el('div', 'phone__island');
  private readonly status = el('div', 'phone__status');
  private readonly money = el('div', 'phone__money');
  private readonly bar = el('div', 'phone__bar');
  private readonly body = el('div', 'phone__body');
  private readonly dock = el('div', 'phone__dock');
  private readonly foot = el('div', 'phone__foot');
  /** 폰 맨 아래의 뒤로·홈 버튼 줄. 어느 화면에서나 같은 자리에 있다 */
  private readonly nav = el('div', 'phone__nav');
  private readonly backBtn = button('phone__nav-btn phone__nav-btn--back', '', () => this.back());

  constructor(root: HTMLElement, private readonly host: PhoneHost, private readonly opts: PhoneOpts) {
    this.root = root;
    root.append(this.screen);
    this.screen.append(this.island, this.status, this.money, this.bar, this.body, this.dock, this.foot, this.nav);
    this.buildNav();
    this.notifier = new Notifier(this.screen, this.opts.reduced, 'notif--phone');
    this.island.setAttribute('aria-hidden', 'true');
    this.follow();
    this.refresh();
  }

  private get s() { return this.host.game()?.state ?? null; }
  private get asking(): string { return this.host.busy() ? '' : this.host.game()?.ask?.kind ?? ''; }
  private ms(n: number): number { return this.opts.reduced ? Math.min(n, 150) : n; }
  private later(fn: () => void, ms: number): void { window.setTimeout(fn, this.ms(ms)); }

  // ---------------------------------------------------------------- 바깥에서 쓰는 것

  /** 검은 아이콘이 「새벽 장부」로 열리고 맥박친다 */
  openBook(): void { this.bookNew = true; this.bookPulse = true; this.refresh(); }
  unlockDawnRules(): void { this.dawnNew = true; this.pulse('notes'); }
  get hasUnread(): boolean { return this.unread.size > 0 || this.unreadKeys.size > 0 || this.bookNew; }
  /** 폰 화면이 실제로 보이는지(모바일 시트가 열려 있는지). 보이는 앱의 알림은 바로 꺼진다. */
  setVisible(v: boolean): void {
    this.visible = v;
    if (v) { this.unread.delete(APP_OF[this.tab]); this.refresh(); }
  }

  openTab(tab: PhoneTab, focus = false): void {
    if (this.closing) return;
    if (tab === 'ledger' && !this.s?.bookOpen) { this.openHome(); return; }
    this.confirmFinish = false;
    this.tab = tab;
    this.home = false;
    this.view = null;
    this.panelOpen = false;
    this.contactKey = null;
    this.noteSel = null;
    this.noteFolder = null;
    this.unread.delete(APP_OF[tab]);
    if (tab === 'ledger') this.bookNew = false;
    this.refresh();
    if (focus) this.body.querySelector<HTMLElement>('button')?.focus();
  }

  /** 홈 화면으로 */
  openHome(): void {
    if (this.closing) return;
    this.confirmFinish = false; this.home = true; this.view = null; this.panelOpen = false; this.refresh();
  }

  /** 한 단계 뒤로: 입력판 → 대화방 → 목록 → 홈. 홈에서는 모바일 시트를 내린다. 갈 곳이 있었으면 true */
  back(): boolean {
    if (this.closing || !this.s) return false;
    if (this.confirmFinish) this.confirmFinish = false;
    else if (this.home) { this.opts.onExit(); return false; }
    else if (this.view !== null) { if (this.panelOpen) this.panelOpen = false; else { this.view = null; if (this.contactKey !== null) this.tab = 'contacts'; } }
    else if (this.contactKey !== null) { this.contactKey = null; this.cardAct = null; }
    else if (this.noteSel !== null) this.noteSel = null;
    else if (this.noteFolder !== null) this.noteFolder = null;
    else { this.openHome(); return true; }
    this.refresh();
    return true;
  }

  private buildNav(): void {
    this.nav.setAttribute('role', 'group');
    this.nav.setAttribute('aria-label', t('a11y.phoneNav'));
    this.backBtn.append(phoneGlyph('back', 'pico pico--back'), el('span', '', t('phone.back')));
    const home = button('phone__nav-btn phone__nav-btn--home', '', () => { sfx.play('sheet_open'); this.openHome(); });
    home.append(phoneGlyph('home', 'pico pico--home'), el('span', '', t('phone.goHome')));
    this.nav.append(this.backBtn, home);
  }

  pulse(tab: PhoneTab): void {
    const app = APP_OF[tab];
    if (APP_OF[this.tab] !== app || !this.visible || this.home) this.unread.add(app);
    this.pulseNow.add(app);
    this.refresh();
  }

  /** 팁은 화면을 가리는 박스가 아니라 알림으로 보낸다. 받은 팁은 메모의 「접객 팁」 폴더에 남는다 */
  showTip(text: string): void { this.notifier.show({ app: 'tips', title: t('notify.tipSender'), body: text, stay: 5000 }); }
  hideTip(): void { this.notifier.hide(); }

  /** 04:44: 폰이 강제로 열리고 "나"와의 대화방이 뜬다 */
  setClosing(on: boolean): void {
    if (this.closing === on) return;
    this.closing = on;
    this.closingPreview = null;
    this.screenOff = false;
    if (on) { this.tab = 'messages'; this.home = false; this.view = ME; this.unreadKeys.delete(ME); this.refresh(); } else this.openHome();
  }
  /** 충전기를 꽂은 순간: 04:44 문자 목록이 어제에서 5년 전까지 내려간다. 맨 아래에는 닿지 않는다 */
  scrollDates(done: () => void): void {
    const box = el('div', 'dates');
    const year = el('div', 'dates__year num', t('phone.yearNow'));
    const view = el('div', 'dates__view');
    const list = el('div', 'dates__list');
    view.append(list);
    box.append(year, view);
    const years = [t('phone.yearNow'), t('phone.yearLast'), ...[2, 3, 4, 5].map((n) => t('phone.yearAgo', { n }))];
    const rows: { y: number; node: HTMLElement }[] = [];
    const add = (y: number, when: string): void => {
      const row = el('div', 'dates__row');
      const text = el('span', 'dates__text');
      text.append(el('span', 'dates__name', t('phone.me')), el('span', 'dates__when num', `${when} · ${kTime('04:44')}`));
      row.append(avatar(t('phone.me')), text);
      list.append(row);
      rows.push({ y, node: row });
    };
    for (const k of ['day1', 'day2', 'week', 'month'] as const) add(0, t(`phone.ago.${k}`));
    for (let y = 1; y < years.length; y++) for (let i = 0; i < 9; i++) add(y, years[y] as string);
    for (let i = 0; i < 8; i++) add(5, years[5] as string); // 목록은 화면 아래로 더 이어진다
    this.dates = box;
    this.refresh();
    const stop = (rows.find((r) => r.y === 5) as { node: HTMLElement }).node.offsetTop + 60;
    const paint = (y: number): void => {
      list.style.transform = `translateY(${-Math.round(y)}px)`;
      const top = rows.filter((r) => r.node.offsetTop <= y + 8).at(-1);
      year.textContent = years[top?.y ?? 0] as string;
    };
    if (this.opts.reduced) { paint(stop); this.later(done, 150); return; }
    const MS = 6200;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - start - 700) / MS);
      if (k <= 0) return;
      paint(stop * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k)));
      if (k < 1) return;
      window.clearInterval(timer);
      this.later(done, 700);
    }, 50);
  }
  endDates(): void { if (this.dates) { this.dates = null; this.refresh(); } }

  /** 폰 화면이 꺼진다 */
  turnOff(): void { this.screenOff = true; this.refresh(); }

  /** 04:44 선택. 답장: 입력칸에 쓰고 보낸다 / 닫는다: 화면이 꺼진다 */
  closingChoice(reply: boolean): void {
    if (!this.closing || this.asking !== 'reply' || this.closingPreview !== null) return;
    this.opts.onClosing(reply);
    if (!reply) { this.turnOff(); this.host.dispatch('close'); return; }
    this.closingPreview = STORY.at0444.reply;
    this.refresh();
    this.later(() => { this.closingPreview = ''; this.host.dispatch('send'); }, 700);
  }

  /** 04:44 선택지 [1] [2] 키보드 */
  closingKey(n: number): boolean {
    if (!this.closing || (n !== 1 && n !== 2)) return false;
    this.closingChoice(n === 2);
    return true;
  }

  /** 새 날 아침·이어하기: 전송 상태를 비우고 홈 화면으로 돌아온다 */
  reset(): void {
    this.closing = false;
    this.screenOff = false;
    this.dates = null;
    this.chipStage.clear();
    this.hold = null;
    this.sending = null;
    this.contactKey = null;
    this.unread.clear();
    this.unreadKeys.clear();
    this.bookNew = false;
    this.dawnNew = false;
    this.openHome();
  }

  /** 평정심이 깎였다: 배터리가 깜빡이고 변화량이 뜬다 */
  hitBattery(delta: number): void {
    if (delta === 0) return;
    this.hit = { delta, until: performance.now() + 1500 };
    this.refresh();
    window.setTimeout(() => { if (this.hit && performance.now() >= this.hit.until) { this.hit = null; this.refresh(); } }, 1550);
  }

  /** 보낸 문자: "전송 중…" 0.6초 → "전송됨" */
  sent(m: Message, done?: () => void): void {
    this.sending = m;
    this.chipStage.set(m.with, 'sending');
    sfx.play('msg_send');
    this.later(() => {
      this.sending = null;
      if (this.chipStage.get(m.with) === 'sending') this.chipStage.set(m.with, 'sent');
      this.refresh();
      if (done) this.later(done, 1100);
    }, 600);
    this.refresh();
  }

  /** 들어온 문자. delay(ms) 동안 입력 중 말풍선이 떠 있다가 내용이 붙고 done이 불린다. */
  receive(m: Message, delay: number, done: () => void): void {
    this.hold = m;
    this.refresh();
    this.later(() => {
      this.hold = null;
      const seeing = this.visible && !this.home && this.view === m.with;
      if (!seeing) this.unreadKeys.add(m.with);
      if (!seeing || m.with === ME) this.notifier.show({ app: 'messages', title: this.titleOf(m.with), body: m.text || t('phone.photo'), onTap: () => { if (!this.closing) this.openThread(m.with); } });
      if (this.chipStage.has(m.with)) this.chipStage.set(m.with, 'replied');
      sfx.play('msg_recv');
      this.refresh();
      done();
    }, delay);
  }

  /** 도착 진동 (phone_buzz) */
  buzz(): void { if (!this.opts.reduced) this.vibrate(); }

  /** 검은 아이콘을 눌렀다: 앱이 열리는 움직임과 함께 새벽 장부로 */
  openLedger(): void {
    this.openTab('ledger');
    if (this.opts.reduced) return;
    this.root.classList.remove('phone--opening');
    void this.root.offsetWidth;
    this.root.classList.add('phone--opening');
  }

  private vibrate(): void {
    this.root.classList.remove('phone--buzz');
    void this.root.offsetWidth;
    this.root.classList.add('phone--buzz');
  }

  /** 사진이 늦게 뜨거나 시트 높이가 바뀌어도 대화는 맨 아래(새 문자)를 보인다 */
  private follow(): void {
    new ResizeObserver(() => { if (this.view !== null) this.body.scrollTop = this.body.scrollHeight; }).observe(this.body);
    this.body.addEventListener('load', () => { if (this.view !== null) this.body.scrollTop = this.body.scrollHeight; }, true);
  }

  /** 폰 전체 다시 그리기 (상태가 바뀔 때마다) */
  refresh(): void {
    if (!this.s) { this.screen.dataset.off = '1'; this.body.replaceChildren(); this.foot.replaceChildren(); this.dock.hidden = true; this.bar.hidden = true; this.money.hidden = true; return; }
    if (phoneDark(this.s)) { this.dark(this.s); return; }
    delete this.screen.dataset.off;
    this.root.classList.remove('phone--dark', 'phone--gone');
    const top = this.body.scrollTop;
    const stick = this.body.scrollHeight - this.body.clientHeight - top < 40;
    this.root.classList.toggle('phone--home', this.home && !this.dates);
    this.root.classList.toggle('phone--facedown', this.screenOff);
    this.root.classList.toggle('phone--closing', this.closing);
    this.renderStatus();
    this.renderBar();
    this.renderBody();
    this.renderDock();
    this.renderFoot();
    this.nav.hidden = this.closing || this.dates !== null; // 04:44에는 폰에서 나갈 수 없다
    const sig = `${this.home}|${this.tab}|${this.view}|${this.contactKey}|${this.noteFolder}|${this.noteSel}`;
    const n = this.s.messages.length + (this.hold ? 1 : 0);
    if (sig !== this.lastSig) this.body.scrollTop = this.view !== null ? this.body.scrollHeight : 0;
    else if (this.view !== null && stick && n !== this.lastCount) this.body.scrollTop = this.body.scrollHeight;
    else this.body.scrollTop = top;
    this.lastSig = sig;
    this.lastCount = n;
    this.pulseNow.clear();
    this.bookPulse = false;
    const badge = this.hasUnread;
    if (badge !== this.lastBadge) { this.lastBadge = badge; this.opts.onBadge(badge); }
  }

  /** 꺼진 화면: 전원 버튼을 눌러도 켜지지 않는다. 돌려준 뒤에는 폰이 없다 */
  private dark(s: NonNullable<Phone['s']>): void {
    this.screen.dataset.off = '1';
    this.root.classList.add('phone--dark');
    this.root.classList.toggle('phone--gone', phoneGone(s));
    this.root.classList.remove('phone--home', 'phone--closing', 'phone--facedown');
    for (const x of [this.bar, this.money, this.dock, this.nav]) x.hidden = true;
    this.status.replaceChildren();
    this.foot.replaceChildren();
    this.body.dataset.tab = 'off';
    const power = button('phone__power', t('phone.power'), () => {
      sfx.play('icon_shake');
      if (this.opts.reduced) return;
      power.classList.remove('is-shake');
      void power.offsetWidth;
      power.classList.add('is-shake');
    });
    this.body.replaceChildren(...(phoneGone(s) ? [] : [power]));
    fillMobileStatus(this.opts.mirror, s);
    if (this.lastBadge) { this.lastBadge = false; this.opts.onBadge(false); }
  }

  // ---------------------------------------------------------------- 상태줄과 대화방 머리

  private renderStatus(): void {
    const s = this.s;
    if (!s) return;
    const hit = this.hit && performance.now() < this.hit.until ? this.hit.delta : 0;
    const sys = el('span', 'phone__sys');
    // 배터리를 숫자로 보일 때는 신호 막대가 카메라 자리에 가려지지 않게 뺀다
    sys.append(...(s.power === null ? [phoneGlyph('signal', 'pico pico--signal')] : []), phoneGlyph('wifi', 'pico pico--wifi'), ...(s.power !== null ? [el('span', 'phone__charge num', `${s.power}%`)] : []), batteryEl(charge(s), hit));
    this.status.replaceChildren(el('span', 'phone__time num', s.clock), sys);
    this.money.replaceChildren(el('span', 'phone__day num', `${t('hud.day')} ${s.day}`), el('span', `num${isShort(s) ? ' is-short' : ''}`, won(total(s)).replace('₩', '₩ ')));
    if (s.target > 0) this.money.append(el('span', 'phone__sub', `${t('hud.target')} ${man(s.target)}`));
    this.money.hidden = this.home || this.view !== null || this.dates !== null;
    fillMobileStatus(this.opts.mirror, s, hit);
  }

  /** 대화방 머리: 아바타 + 이름 */
  private renderBar(): void {
    this.bar.replaceChildren();
    const key = this.view;
    this.bar.hidden = this.home || key === null || this.dates !== null;
    if (this.home || key === null || this.dates) return;
    const name = this.titleOf(key);
    const who = el('div', 'bar__who');
    who.append(avatar(name, 'avatar--sm'), el('span', 'bar__name', name));
    this.bar.append(who);
  }

  private renderBody(): void {
    this.body.replaceChildren();
    if (this.dates) { this.body.dataset.tab = 'dates'; this.body.dataset.view = 'list'; this.body.append(this.dates); return; }
    this.body.dataset.tab = this.home ? 'home' : this.tab;
    this.body.dataset.view = this.view !== null ? 'thread' : 'list';
    if (this.home) { this.homeScreen(); return; }
    if (this.view !== null) { this.thread(this.view); return; }
    ({ messages: () => this.chatList(), contacts: () => this.book(), card: () => this.cards(), notes: () => this.notes(), ledger: () => this.ledger() })[this.tab]();
  }

  /** 대화방의 아래쪽: 문자 수 줄, 입력줄, 템플릿 패널(키보드 자리) */
  private renderDock(): void {
    this.dock.replaceChildren();
    const key = this.view;
    this.dock.hidden = this.home || key === null || this.dates !== null;
    if (this.home || key === null || this.dates) return;
    if (key === ME) { if (this.closing) this.dock.append(this.closingInput()); return; }
    const id = key as DayPerson;
    if (this.asking === 'texting' || this.hold || this.sending) this.dock.append(this.counter());
    this.dock.append(this.inputBar(id));
    if (this.panelOpen) this.dock.append(this.panel(id));
  }

  private renderFoot(): void {
    this.foot.replaceChildren();
    const ask = this.host.game()?.ask?.kind;
    if (ask !== 'texting') this.confirmFinish = false;
    const now = this.host.game()?.ask;
    if (now?.kind === 'choice' && now.menu === 'photo' && !this.host.busy()) { // 이튿날 아침 사진 문자
      this.foot.append(button('phone-btn phone-btn--primary', t('choices.photo.close'), () => this.host.dispatch('close')));
      return;
    }
    if (this.home || (this.view !== null && !this.closing)) return; // 대화방에서는 뒤로 나와 목록에서 마친다
    if (this.closing) {
      const ready = this.asking === 'reply' && this.closingPreview === null;
      if (ask !== 'reply') return;
      const row = el('div', 'phone__choices');
      [t('phone.close0444'), t('phone.send0444')].forEach((label, i) => {
        const b = el('button', 'phone-btn phone-btn--choice');
        b.type = 'button';
        b.append(el('span', 'btn__key', `[${i + 1}]`), el('span', '', label));
        b.addEventListener('click', () => this.closingChoice(i === 1));
        if (!ready) b.setAttribute('aria-disabled', 'true');
        row.append(b);
      });
      this.foot.append(row);
      return;
    }
    if (ask !== 'texting' && !this.hold && !this.sending) return;
    const lock = this.asking !== 'texting';
    const label = t('phone.finishTexting');
    this.foot.append(this.counter());
    // 처음 누르면 확인 상자가 뜬다. 확인 버튼은 위에, 취소는 아래(뒤로 버튼 쪽)에 둬서 또 잘못 눌러도 취소가 눌린다
    if (this.confirmFinish && !lock) {
      const box = el('div', 'finish-confirm');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-label', label);
      box.append(el('div', 'finish-confirm__msg', t('phone.confirmFinish.finish')));
      const yes = button('phone-btn phone-btn--primary', label, () => { this.confirmFinish = false; this.host.dispatch('finish'); });
      const no = button('phone-btn', t('phone.confirmFinish.cancel'), () => { this.confirmFinish = false; this.refresh(); });
      box.append(yes, no);
      window.setTimeout(() => no.focus({ preventScroll: true }), 0);
      this.foot.append(box);
      return;
    }
    const b = button('phone-btn phone-btn--primary', label, () => {
      if (this.asking !== 'texting') return;
      if (!this.s || textable(this.s).length === 0) { this.host.dispatch('finish'); return; }
      this.confirmFinish = true;
      this.refresh();
    });
    if (lock) { b.setAttribute('aria-disabled', 'true'); b.title = t('phone.waitReply'); }
    this.foot.append(b);
  }

  private counter(): HTMLElement { return el('div', 'phone__counter', t('phone.textsLeft', { left: this.s?.textsLeft ?? 0 })); }

  // ---------------------------------------------------------------- 홈 화면

  private homeScreen(): void {
    const s = this.s;
    if (!s) return;
    // 배경화면: 그늘색 바탕에 옅은 퀼팅 마름모, 가운데 엠블럼(새벽에는 녹슨 회색)
    const wall = el('div', 'phone__wall');
    wall.setAttribute('aria-hidden', 'true');
    const emblem = el('img', 'wall__emblem');
    emblem.src = 'art/brand/emblem.png';
    emblem.alt = '';
    wall.append(emblem);
    const clock = el('div', 'home-clock');
    clock.append(el('span', 'home-clock__time num', s.clock), el('span', 'home-clock__date', `${t('hud.day')} ${s.day}`));
    const unread = this.unreadKeys.size;
    const grid = el('div', 'apps');
    grid.append(
      this.appIcon('messages', t('phone.apps.messages'), true, () => this.openTab('messages'), { badge: unread }),
      this.appIcon('contacts', t('phone.apps.contacts'), true, () => this.openTab('contacts')),
      this.appIcon('notes', t('phone.apps.notes'), true, () => this.openTab('notes')),
      // 영업이 끝나기 전에는 이름이 없다(흔들기만 된다). 새벽에 「새벽 장부」가 된다.
      this.appIcon('black', s.bookOpen ? t('phone.apps.black') : '', s.bookOpen, () => this.openLedger(), { dot: this.bookNew, pulse: this.bookPulse }),
    );
    // 독: 앞의 세 앱 (같은 앱의 되풀이라 보조 기술에서는 숨긴다)
    const dock = el('div', 'apps-dock');
    dock.append(
      this.appIcon('messages', '', true, () => this.openTab('messages'), { badge: unread, decorative: true }),
      this.appIcon('contacts', '', true, () => this.openTab('contacts'), { decorative: true }),
      this.appIcon('notes', '', true, () => this.openTab('notes'), { decorative: true }),
    );
    this.body.append(wall, clock, grid, dock);
  }

  /** active가 아니면 눌러도 아이콘이 0.2초 흔들릴 뿐이다 (S01: 휴게 시간 전까지 검은 아이콘은 잠김) */
  private appIcon(
    kind: PhoneGlyph & ('messages' | 'contacts' | 'notes' | 'black'), label: string, active: boolean, open: () => void,
    o: { badge?: number; decorative?: boolean; dot?: boolean; pulse?: boolean } = {},
  ): HTMLElement {
    const b = el('button', 'app');
    b.type = 'button';
    b.dataset.app = kind;
    if (o.decorative) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); } else b.setAttribute('aria-label', label || t('phone.apps.blackHidden'));
    if (!active) b.setAttribute('aria-disabled', 'true');
    const tile = el('span', 'app__tile');
    tile.append(phoneGlyph(kind, 'pico pico--app'));
    const app: AppId | null = kind === 'black' ? null : kind;
    if (o.badge && o.badge > 0) tile.append(el('span', 'app__badge num', String(o.badge)));
    else if ((app && this.unread.has(app)) || o.dot) tile.append(el('span', 'app__dot'));
    if ((app && this.pulseNow.has(app)) || o.pulse) tile.classList.add('is-pulse');
    b.append(tile, el('span', 'app__label', label));
    b.addEventListener('click', () => {
      if (active) { open(); return; }
      sfx.play('icon_shake');
      if (this.opts.reduced) return;
      tile.classList.remove('is-shake');
      void tile.offsetWidth;
      tile.classList.add('is-shake');
    });
    return b;
  }

  // ---------------------------------------------------------------- 메시지: 대화방 목록과 대화방

  private titleOf(key: string): string { return key === ME ? t('phone.me') : personName(key as PersonId); }
  /** 지금 보여도 되는 문자 (입력 중인 답장은 뺀다) */
  private get feed(): Message[] { return (this.s?.messages ?? []).filter((m) => m !== this.hold); }

  private header(title: string, extra?: HTMLElement): HTMLElement {
    const h = el('div', 'screen-title');
    h.append(el('div', 'screen-title__text', title));
    if (extra) h.append(extra);
    return h;
  }

  private chatList(): void {
    this.body.append(this.header(t('phone.apps.messages')));
    const search = el('div', 'search');
    search.append(phoneGlyph('search', 'pico pico--search'), el('span', 'search__text', t('phone.search')));
    this.body.append(search);
    const rev = [...this.feed].reverse();
    const keys = [...new Set(rev.map((m) => m.with))];
    if (keys.length === 0) { this.body.append(el('div', 'empty', t('phone.noChat'))); return; }
    const list = el('div', 'threads');
    for (const key of keys) {
      const last = rev.find((m) => m.with === key) as Message;
      const row = button('thread-row', '', () => this.openThread(key));
      if (this.unreadKeys.has(key)) row.classList.add('is-unread');
      const main = el('span', 'thread-row__main');
      const top = el('span', 'thread-row__top');
      top.append(el('span', 'thread-row__name', this.titleOf(key)), el('span', 'thread-row__time num', kTime(last.at)));
      main.append(top, el('span', 'thread-row__last', `${last.dir === 'out' ? `${t('phone.me')}: ` : ''}${last.text || t('phone.photo')}`));
      const chip = this.chip(key);
      if (chip) main.append(chip);
      row.append(el('span', 'thread-row__dot'), avatar(this.titleOf(key)), main);
      list.append(row);
    }
    this.body.append(list);
  }

  private chip(key: string): HTMLElement | null {
    const st = this.chipStage.get(key);
    return st ? el('span', `chip-state chip-state--${st}`, t(`phone.chip.${st}`)) : null;
  }

  /** fromContact: 연락처에서 열었으면 뒤로 눌렀을 때 그 연락처로 돌아간다 */
  openThread(key: string, fromContact = false): void {
    this.view = key;
    if (!fromContact) this.contactKey = null;
    this.tab = 'messages';
    this.home = false;
    this.panelOpen = false;
    this.template = null;
    this.unreadKeys.delete(key);
    this.refresh();
  }

  private thread(key: string): void {
    const s = this.s;
    if (!s) return;
    const log = el('div', 'chat');
    if (key === ME && s.shift === 'dawn') log.dataset.me = '1';
    const msgs = this.feed.filter((m) => m.with === key);
    // 날짜 줄: 날이 바뀔 때마다 (오늘 / 어제 + 그날 첫 문자의 시각)
    const dateLabel = (day: number, at: string): string => t(day === s.day ? 'phone.today' : day === s.day - 1 ? 'phone.yesterday' : 'phone.dayAt', { n: day, time: kTime(at) });
    const head = el('div', 'thread-date');
    const first = msgs[0];
    head.append(el('span', '', t('phone.threadKind')), el('span', '', first ? dateLabel(first.day, first.at) : t('phone.today', { time: kTime(s.clock) })));
    log.append(head);
    let shownDay = first?.day ?? s.day;
    if (msgs.length === 0 && key !== ME) log.append(el('div', 'empty', t('phone.noChat')));
    const lastOut = msgs.reduce((acc, m, i) => (m.dir === 'out' ? i : acc), -1);
    msgs.forEach((m, i) => {
      if (m.day !== shownDay) {
        shownDay = m.day;
        const div = el('div', 'thread-date');
        div.append(el('span', '', dateLabel(m.day, m.at)));
        log.append(div);
      }
      const row = el('div', `bubble-row bubble-row--${m.dir}`);
      if (m.text) row.append(el('div', `bubble bubble--${m.dir}`, m.text)); // 사진만 온 문자도 있다
      if (m.photo) {
        const img = el('img', 'bubble-photo');
        img.src = `art/photos/${m.photo}.png`;
        img.alt = m.alt ?? '';
        row.append(img);
      }
      if (m.dir === 'out' && i === lastOut) row.append(el('div', `bubble__status${m === this.sending ? ' is-sending' : ''}`, this.deliveryLabel(msgs, i)));
      log.append(row);
    });
    if (this.hold?.with === key) {
      const row = el('div', 'bubble-row bubble-row--in');
      const typing = el('div', 'bubble bubble--in bubble--typing');
      typing.setAttribute('role', 'status');
      typing.setAttribute('aria-label', t('phone.typing'));
      for (let i = 0; i < 3; i++) typing.append(el('i'));
      row.append(typing);
      log.append(row);
    }
    this.body.append(log);
  }

  /** 마지막 보낸 말풍선 아래 줄: 전송 중… → 전송됨 → 읽음 */
  private deliveryLabel(msgs: Message[], i: number): string {
    const m = msgs[i] as Message;
    if (m === this.sending) return t('phone.sendWait');
    const reply = msgs.slice(i + 1).find((x) => x.dir === 'in');
    return reply || m.read ? t('phone.read', { time: kTime(reply?.at ?? m.at) }) : t('phone.delivered');
  }

  /** 일요일에는 VIP를 부를 수 없다 */
  private locked(id: DayPerson): boolean { return this.s?.day === 7 && !DAY_PEOPLE[7].includes(id); }
  private canText(id: DayPerson): boolean { return !!this.s && this.asking === 'texting' && textable(this.s).includes(id); }

  /** 입력줄: + (템플릿 패널), 입력칸(누르면 패널), 보내기 화살표 */
  private inputBar(id: DayPerson): HTMLElement {
    const bar = el('div', 'inputbar');
    const can = this.canText(id);
    const plus = button('inputbar__plus', '', () => { this.panelOpen = !this.panelOpen; this.refresh(); });
    plus.setAttribute('aria-label', t('phone.attach'));
    plus.setAttribute('aria-expanded', String(this.panelOpen));
    plus.append(phoneGlyph('plus', 'pico pico--plus'));
    const field = button('inputbar__field', '', () => { if (!can) return; this.panelOpen = true; this.refresh(); });
    field.setAttribute('aria-label', t('phone.fieldPlaceholder'));
    if (!can) field.setAttribute('aria-disabled', 'true');
    const picked = can ? this.template : null;
    field.append(picked ? el('span', 'inputbar__text', this.textOf(picked)) : el('span', 'inputbar__hint', t('phone.fieldPlaceholder')));
    const send = button('inputbar__send', '', () => {
      if (!picked) return;
      this.panelOpen = false;
      this.template = null;
      this.host.dispatch(`${id}:${picked}`);
    });
    send.setAttribute('aria-label', t('phone.sendLabel'));
    if (!picked) send.setAttribute('aria-disabled', 'true');
    send.append(phoneGlyph('send', 'pico pico--send'));
    bar.append(plus, field, send);
    return bar;
  }

  private textOf(id: TemplateId): string { return (TEMPLATES.find((x) => x.id === id)?.text ?? '').replace(/\{name\}/g, this.s?.name ?? ''); }

  /** 04:44 답장 입력줄: 수칙 3이 그대로 보인다 */
  private closingInput(): HTMLElement {
    const box = el('div', 'closing-input');
    box.append(el('div', 'closing-input__label', STORY.at0444.rule));
    const bar = el('div', 'inputbar inputbar--closing');
    const field = el('div', 'inputbar__field');
    if (this.closingPreview) field.append(el('span', 'inputbar__text', this.closingPreview));
    else field.append(el('span', 'inputbar__hint', t('phone.replyField')));
    field.append(el('i', 'caret'));
    bar.append(field);
    box.append(bar);
    return box;
  }

  /** 템플릿 패널: 문구 목록(미리보기 포함) */
  private panel(id: DayPerson): HTMLElement {
    const box = el('div', 'tpl-panel');
    if (!this.canText(id)) {
      box.append(el('div', 'hint', t(this.locked(id) ? 'phone.locked' : this.s && textedToday(this.s, id) ? 'phone.block.sent' : this.s?.textsLeft === 0 ? 'phone.block.noneLeft' : 'phone.composeClosed')));
      return box;
    }
    box.append(el('div', 'compose__h', t('phone.composeSales')));
    const group = el('div', 'tpl-list');
    group.setAttribute('role', 'radiogroup');
    for (const tpl of TEMPLATES) {
      const r = el('button', 'tpl');
      r.type = 'button';
      r.setAttribute('role', 'radio');
      r.setAttribute('aria-checked', String(this.template === tpl.id));
      r.append(el('span', 'tpl__name', tpl.name), el('span', 'tpl__text', this.textOf(tpl.id)));
      r.addEventListener('click', () => { this.template = tpl.id; this.refresh(); });
      group.append(r);
    }
    box.append(group);
    if (!this.template) box.append(el('div', 'hint', t('phone.pickTemplate')));
    return box;
  }

  // ---------------------------------------------------------------- 연락처 (명부 · 접수 카드)

  private appSeg(): HTMLElement {
    const seg = el('div', 'seg seg--app');
    for (const [tab, label] of [['contacts', t('phone.tabs.book')], ['card', t('phone.tabs.cards')]] as const) {
      const b = button('seg__btn', label, () => this.openTab(tab));
      b.setAttribute('aria-pressed', String(this.tab === tab));
      seg.append(b);
    }
    return seg;
  }

  /** 연락처: 처음부터 있던 손님, 응대가 끝난 한여름, VIP가 된 다음 날부터 그 손님 */
  private get people(): DayPerson[] { const all = this.s?.contacts ?? []; return [...all.filter((x) => !this.locked(x)), ...all.filter((x) => this.locked(x))]; }

  private book(): void {
    if (this.contactKey !== null) { this.contactDetail(this.contactKey); return; }
    this.body.append(this.header(t('phone.apps.contacts'), this.appSeg()));
    const list = el('div', 'contacts');
    if (this.host.game()?.ask?.kind === 'texting') list.append(el('div', 'hint', t('phone.pickContact')));
    for (const id of this.people) {
      const row = el('div', 'contact');
      if (this.locked(id)) row.classList.add('is-locked');
      const head = button('contact__head', '', () => { this.contactKey = id; this.cardAct = null; this.refresh(); });
      const text = el('span', 'contact__text');
      text.append(el('span', 'contact__name', personName(id)), el('span', 'contact__memo', this.locked(id) ? t('phone.locked') : this.memoOf(id)));
      head.append(avatar(personName(id)), text);
      const chip = this.chip(id);
      if (chip) head.append(chip);
      row.append(head);
      list.append(row);
    }
    this.body.append(list);
  }

  private memoOf(id: DayPerson): string { return dayDef(id).contact?.memo ?? t('phone.tier.vip'); }
  private tierOf(id: DayPerson): string {
    return t(this.s?.regulars.includes(id) ? 'phone.tier.regular' : this.s?.vips.includes(id) ? 'phone.tier.vip' : 'phone.tier.fixed');
  }

  /** 연락처 상세: 큰 아바타, 이름, 버튼 4개(메시지·통화·구분·메모), 필드 목록 */
  private contactDetail(id: DayPerson): void {
    const s = this.s;
    if (!s) return;
    const name = personName(id);
    const wrap = el('div', 'cdet');
    const head = el('div', 'cdet__head');
    head.append(avatar(name, 'avatar--lg'), el('span', 'cdet__name', name), el('span', 'cdet__tier', this.tierOf(id)));
    wrap.append(head);
    const acts = el('div', 'cdet__acts');
    for (const a of ['message', 'call', 'tier', 'memo'] as const) {
      const b = button(`cdet-act cdet-act--${a}`, '', () => {
        if (a === 'message') { this.openThread(id, true); return; }
        this.cardAct = this.cardAct === a ? null : a;
        this.refresh();
      });
      b.append(el('span', 'cdet-act__label', t(`phone.act.${a}`)));
      if (a === 'call') b.setAttribute('aria-disabled', 'true');
      acts.append(b);
    }
    wrap.append(acts);
    if (this.cardAct) wrap.append(el('div', 'cdet__line', this.cardAct === 'call' ? t('phone.callBlocked') : this.cardAct === 'tier' ? this.tierOf(id) : this.memoOf(id)));
    const bought = s.sales.filter((x) => x.who === id).map((x) => `${saleName(x.label)} (${won(x.amount)})`).join(', ');
    const last = s.sent[id]?.tpl;
    const box = el('div', 'card-sheet');
    for (const [k, v] of [['memo', this.memoOf(id)], ['lastText', TEMPLATES.find((x) => x.id === last)?.name], ['bought', bought]] as const) {
      const r = el('div', 'kv');
      r.append(el('span', 'kv__k', t(`phone.fields.${k}`)), el('span', v ? 'kv__v' : 'kv__v kv__v--unknown', v || t('unknown')));
      box.append(r);
    }
    wrap.append(box);
    this.body.append(wrap);
  }

  /** 접수 카드: 오늘까지 맡은 물건 */
  private cards(): void {
    const wrap = el('div', 'cards');
    wrap.append(this.header(t('phone.tabs.cards'), this.appSeg()));
    const list = this.s?.cards ?? [];
    if (list.length === 0) wrap.append(el('div', 'empty', t('phone.cardEmpty')));
    for (const c of list) wrap.append(keptCardEl(c, { stamp: true, icon: true }));
    this.body.append(wrap);
  }

  /** 새벽 장부: 값을 받은 손님만 한 줄씩 */
  private ledger(): void {
    const s = this.s;
    if (!s) return;
    const wrap = el('div', 'book-ledger');
    wrap.append(this.header(t('phone.apps.black')), el('div', 'note-page', t('phone.ledgerHead')));
    if (s.ledger.length === 0) wrap.append(el('div', 'empty', t('phone.ledgerEmpty')));
    for (const l of s.ledger) {
      const row = el('div', 'sched__row');
      row.append(el('span', 'sched__name', personName(l.who)), el('span', 'sched__state', l.label));
      wrap.append(row);
    }
    this.body.append(wrap);
  }

  // ---------------------------------------------------------------- 메모 (폴더 → 목록 → 본문)

  private noteList(folder: Folder): NoteItem[] {
    const s = this.s;
    if (!s || folder === 'trash') return [];
    if (folder === 'rules') {
      const out: NoteItem[] = [];
      const fresh = this.dawnNew;
      for (const [day, note] of [[6, STORY.dawnNote6], [5, STORY.dawnNote5], [4, STORY.dawnNote4], [3, STORY.dawnNote3], [2, STORY.dawnNote2]] as const) {
        if (s.dawnRules >= day) out.push({ id: `dawn${day}`, title: t('phone.rulesDawn2'), lines: note.rules, day, shift: 'dawn', at: '18:00', fresh: fresh && s.dawnRules === day });
      }
      if (s.dawnRules) out.push({ id: 'dawn', title: t('phone.rulesDawn'), lines: STORY.dawnNote.rules, day: 1, shift: 'dawn', at: '18:00', fresh: fresh && s.dawnRules === 1 });
      out.push({ id: 'afternoon', title: t('phone.rulesAfternoon'), lines: STORY.note.rules, day: 1, shift: 'afternoon', at: '12:30' });
      return out;
    }
    return [...s.tips].reverse().map((n) => {
      const text = t(`tips.${n.id}`);
      return { id: n.id, title: t(`tipNames.${n.id}`), lines: text.split(/(?<=[.?!]) /).map((x) => ({ n: 0, text: x })), day: n.day, shift: ['night', 'drawer', 'deal', 'report', 'pack', 'hold', 'lastHold', 'door'].includes(n.id) ? 'dawn' : 'afternoon', at: n.at };
    });
  }

  private folderName(f: Folder): string { return t(`phone.notes.${{ rules: 'folderRules', tips: 'folderTips', trash: 'folderTrash' }[f]}`); }

  /** 메모 앱: 폴더 목록 */
  private notes(): void {
    const wrap = el('div', 'rules notes');
    this.body.append(wrap);
    const sel = this.noteFolder;
    if (sel !== null && this.noteSel !== null) { this.noteDoc(wrap, sel, this.noteSel); return; }
    if (sel !== null) { this.noteListView(wrap, sel); return; }
    wrap.append(el('div', 'notes__large', t('phone.notes.folders')));
    const group = el('div', 'folder-list');
    for (const id of ['rules', 'tips', 'trash'] as const) {
      const row = button(`folder-row${id === 'trash' ? ' folder-row--dim' : ''}`, '', () => { this.noteFolder = id; this.noteSel = null; this.refresh(); });
      const fresh = id === 'rules' && this.dawnNew;
      row.append(el('span', 'folder-row__icon', ''), el('span', 'folder-row__name', this.folderName(id)), fresh ? el('span', 'folder-row__dot', '') : el('span', ''), el('span', 'folder-row__n', String(this.noteList(id).length)), phoneGlyph('back', 'pico pico--chev'));
      group.append(row);
    }
    wrap.append(group);
  }

  /** 폴더 안 목록: 큰 제목, 검색 칸, 날짜 그룹 머리말, 행(굵은 제목 · 날짜 · 첫 줄) */
  private noteListView(wrap: HTMLElement, folder: Folder): void {
    const search = el('div', 'search');
    search.append(phoneGlyph('search', 'pico pico--search'), el('span', '', t('phone.notes.search')));
    wrap.append(el('div', 'notes__large', this.folderName(folder)), search);
    const items = this.noteList(folder);
    if (items.length === 0) { wrap.append(el('div', 'hint', t(folder === 'tips' ? 'phone.notes.emptyTips' : 'phone.notes.emptyTrash'))); return; }
    const list = el('div', 'note-list');
    let group = '';
    for (const n of items) {
      const g = t(n.day === this.s?.day ? 'phone.notes.today' : n.day + 1 === this.s?.day ? 'phone.notes.yesterday' : 'phone.notes.earlier');
      if (g !== group) { group = g; list.append(el('div', 'note-group', g)); }
      const row = button(`note-row${n.fresh ? ' is-new' : ''}`, '', () => { this.noteSel = n.id; this.refresh(); });
      const top = el('span', 'note-row__top');
      top.append(el('span', 'note-row__title', n.title), n.fresh ? el('span', 'note-row__dot', '') : el('span', ''));
      const meta = el('span', 'note-row__meta');
      meta.append(el('span', 'note-row__date', `${t('phone.dayN', { n: n.day })} ${t(`phone.cardBook.${n.shift}`)}`), el('span', 'note-row__line', n.lines[0]?.text ?? ''));
      row.append(top, meta);
      list.append(row);
    }
    wrap.append(list);
    if (folder === 'rules') this.dawnNew = false;
  }

  /** 메모 본문: 날짜 · 큰 제목 · 번호 목록. 6번은 찢겨 있다. 읽기 전용. */
  private noteDoc(wrap: HTMLElement, folder: Folder, id: string): void {
    const n = this.noteList(folder).find((x) => x.id === id);
    if (!n) return;
    wrap.append(el('div', 'note-doc__date', t('phone.notes.edited', { day: t('phone.dayN', { n: n.day }), shift: t(`phone.cardBook.${n.shift}`), time: n.at })), el('div', 'note-doc__title', n.title));
    const numbered = n.lines.some((l) => l.n > 0);
    const ol = el(numbered ? 'ol' : 'div', `rules__list${n.shift === 'dawn' ? ' rules__list--dawn' : ''}`);
    for (const l of n.lines) {
      const li = el(numbered ? 'li' : 'p', l.torn ? 'torn' : '', l.text);
      if (numbered && l.n) (li as HTMLLIElement).value = l.n;
      ol.append(li);
    }
    wrap.append(ol);
  }
}

/** 판 물건 이름: 상품이면 상품 이름, 덧붙인 물건이면 그 이름 */
export const saleName = (label: string): string => (label === 'cloth' || label === 'cloth_set' || label === 'case' ? t(`results.addon.${label}`) : productById(label).name);

interface NoteItem {
  id: string;
  title: string;
  lines: { n: number; text: string; torn?: boolean }[];
  day: number;
  shift: Shift;
  at: string;
  fresh?: boolean;
}
