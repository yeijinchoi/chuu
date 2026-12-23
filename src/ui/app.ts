import { STORY, dawnNote, dawnPage, keptDef, personName } from '../core/data';
import { worn } from '../core/dawn';
import { rosterRow } from '../core/results';
import { Session, readSave, writeSave } from '../core/session';
import type { Ask, GameEvent, Line, Message, Step } from '../core/types';
import type { Mood } from '../render/palette';
import type { Renderer } from '../render/renderer';
import { Bgm } from './bgm';
import { Bridge, type EventSink, type Flow } from './bridge';
import { keptCardEl } from './card';
import { Cutscene } from './cutscene';
import { ChoicePanel, Dialogue, type ChoiceItem, type LineKind } from './dialogue';
import { DisplayPanel } from './display';
import { el, t } from './dom';
import { applyFrames } from './frames';
import { Notifier } from './notify';
import { openingScreen } from './opening';
import { ME, Phone } from './phone';
import { actScreen, captionScreen, codaScreen, dayScreen, endScreen, guideScreen, nameScreen, noteLines, noteScreen, resultsScreen, returnedScreen, terminalRow, titleScreen, weekScreen, type Overlay } from './screens';
import { SeenLines } from './seen';
import { sfx } from './sfx';
import type { SheetId } from './sheets';
import { Shutter } from './shutter';
import { connectSounds } from './sounds';
import type { Stage } from './stage';
import { phoneDark, phoneGone } from './status';

const STEPS: readonly Step[] = ['greet', 'probe', 'propose', 'close'];
const BREACH_MS = 1200;
const TOAST_MS = 2600;
const TIP_MS = 8000;
/** 본 대사를 넘길 때 한 줄이 머무는 시간 */
const SKIP_MS = 90;
/** 설명은 안 봐도 괜찮아요를 눌렀는지. 새 판을 시작하면 지운다 */
const GUIDE_KEY = 'lumiere.guide';
const KIND: Record<Line['kind'], LineKind> = { say: 'speech', narr: 'narration', think: 'thought' };

const storage = {
  getItem: (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string): void => localStorage.setItem(k, v),
};

/** UI 전체를 조립하고 코어의 일을 하나씩 받아 구동한다. 상태는 늘 session.state에서 읽는다. */
export function startApp(stage: Stage, renderer: Renderer, opts: { debug: boolean; reduced: boolean }): void {
  const html = document.documentElement;
  let session: Session | null = null;
  let bridge: Bridge | null = null;

  const dialogue = new Dialogue(opts.reduced);
  const choices = new ChoicePanel();
  const hud = el('div', 'hud');
  hud.hidden = true;
  const stepper = el('div', 'stepper');
  const hearts = el('div', 'hearts');
  hearts.setAttribute('role', 'img');
  hud.append(stepper, hearts);
  const toasts = el('div', 'toasts');
  toasts.setAttribute('role', 'status');
  /** 카운터에 나와 있는 접수 카드 */
  const slip = el('div', 'counter-card');
  slip.hidden = true;
  stage.viewport.append(hud);
  const cutscene = new Cutscene(stage.viewport, opts.reduced);
  const serveNotif = new Notifier(stage.viewport, opts.reduced, 'notif--serve');
  // 대사창·선택지는 무대 바로 아래에 둔다: 데스크톱은 뷰포트 위에 겹치고, 모바일은 장면 아래로 흐른다(CSS)
  stage.stage.append(slip, choices.root, dialogue.root, toasts);

  const bgm = new Bgm();
  document.body.append(bgm.button);
  connectSounds(() => bgm.audible);
  const display = new DisplayPanel(stage.display);
  const shutter = new Shutter([stage.viewport, stage.frames.display]); // 교대 셔터: 장면·진열을 함께 가린다
  const sheets = stage.sheets;
  const mobile = (): boolean => stage.layout.mobile;
  let overlay: Overlay | null = null;
  let autoSheet: SheetId | null = null;
  let wantKey = '';
  let closingMode = false;
  let breachTimer = 0;
  let toastTimer = 0;

  // ------------------------------------------------------------ 본 대사 넘기기
  const seen = new SeenLines(storage);
  let skipping = false;
  let skipTimer = 0;
  dialogue.skip.textContent = t('skip.button');
  dialogue.skip.title = t('skip.title');
  const setSkipping = (on: boolean): void => {
    window.clearTimeout(skipTimer);
    skipping = on;
    dialogue.skip.setAttribute('aria-pressed', String(on));
    if (on) skipLine();
  };
  /** 처음 보는 대사나 물음이 나오면 멈춘다 */
  const skipLine = (): void => {
    if (!dialogue.waiting) return;
    if (dialogue.typing) dialogue.advance();
    skipTimer = window.setTimeout(() => { if (skipping) dialogue.advance(); }, SKIP_MS);
  };
  const toggleSkip = (): void => { if (!dialogue.skip.hidden) setSkipping(!skipping); };
  dialogue.skip.addEventListener('click', (ev) => { ev.stopPropagation(); dialogue.skip.blur(); toggleSkip(); });
  const showLine = (line: Line, done: () => void): void => {
    const name = session?.state.name ?? '';
    const old = seen.has(line.who, line.text, name);
    window.clearTimeout(skipTimer);
    dialogue.skip.hidden = !old;
    if (!old && skipping) setSkipping(false);
    dialogue.show(line.who, line.text, KIND[line.kind], () => { seen.add(line.who, line.text, name); done(); });
    if (skipping) skipLine();
  };

  // ------------------------------------------------------------ 분위기·교대
  /** 낮은 평온. 새벽은 불안에서 시작해 평정심이 떨어질수록 짙어진다 */
  const baseMood = (): Mood => {
    const s = session?.state;
    if (!s || s.shift === 'afternoon' || s.stage === 'monday') return 'calm';
    return s.calm >= 70 ? 'uneasy' : s.calm >= 40 ? 'dread' : 'collapse';
  };
  const setMood = (m: Mood): void => {
    renderer.setMood(m);
    html.dataset.mood = m;
    applyFrames(stage.root, m); // 무대와 "세로로 돌려 주세요" 안내가 함께 쓴다
  };
  const setShift = (s: 'afternoon' | 'dawn'): void => {
    renderer.setShift(s);
    html.dataset.shift = s;
    display.setShift(s);
    stage.displaySign.textContent = t(s === 'dawn' ? 'display.drawer' : 'mobile.displaySign');
    if (breachTimer === 0) setMood(baseMood());
  };
  /** 장면에 맞는 곡: 오후 · 새벽 · 04:44 · 타이틀 */
  const syncBgm = (): void => {
    const s = session?.state;
    bgm.set(!s || s.stage === 'monday' ? 'title' : closingMode ? 'finale' : s.shift === 'dawn' ? 'dawn' : 'afternoon');
  };
  const syncCounter = (): void => {
    const s = session?.state;
    if (!s) return;
    renderer.setCounter({ mark: s.mark, breath: s.breath ? (s.visitor?.whole ? 'full' : 'breath') : s.fog ? 'corner' : 'none' });
    renderer.setGray(s.gray);
    const card = s.cards.find((c) => c.item === s.slip);
    slip.hidden = !card;
    slip.replaceChildren(...(card ? [keptCardEl(card)] : []));
  };

  /** 물건을 건네는 순간: 장면 위로 컷씬 창이 뜬다. 떠 있는 동안 팁과 접수 카드는 비켜 준다 */
  const syncCut = (): void => {
    const id = session?.state.cut ?? null;
    if (id) serveNotif.hide();
    stage.stage.classList.toggle('has-cut', id !== null);
    cutscene.show(id, baseMood(), session?.state.gray.light ?? false, () => inset(id));
  };
  /** 월요일 컷에 글자로 얹는 것: 명단 맨 아래 줄, 비상 연락처 칸, 연락처의 이름 */
  const inset = (id: string | null): HTMLElement | null => {
    const s = session?.state;
    if (!s || s.stage !== 'monday') return null;
    if (id === 'mon_terminal') return terminalRow(rosterRow(s));
    if (id === 'mon_form') { const x = el('div', 'inset inset--form'); typeIn(x, STORY.monday.name, 700); return x; }
    if (id !== 'mon_phone') return null;
    const row = el('div', 'inset inset--contact');
    const face = el('span', 'avatar', STORY.monday.from), name = el('span', 'inset__name', STORY.monday.from);
    row.append(face, name);
    window.setTimeout(() => { face.textContent = ''; name.textContent = ''; }, opts.reduced ? 0 : 1300);
    typeIn(name, STORY.monday.name, 1900, () => { face.textContent = STORY.monday.name.charAt(0); });
    return row;
  };
  /** 한 자씩 적힌다 */
  const typeIn = (box: HTMLElement, text: string, wait: number, done?: () => void): void => {
    [...text].forEach((_, i) => window.setTimeout(() => { box.textContent = text.slice(0, i + 1); if (i === text.length - 1) done?.(); }, opts.reduced ? 1 : wait + i * 520));
  };
  /** 꺼지거나 돌려준 폰: 날짜와 매출은 장면 위 명판에 뜬다 */
  const syncPhone = (): void => {
    const s = session?.state;
    stage.stage.classList.toggle('is-phone-dark', !!s && phoneDark(s));
    stage.tabbar.phone.setAttribute('aria-disabled', String(!!s && phoneGone(s)));
    phone.refresh();
  };
  /** 월요일 아침: 매장과 폰이 사라지고 검은 화면에 컷과 대사만 남는다 */
  const goMonday = (): void => {
    setClosing(false);
    sheets.close();
    dialogue.hide();
    toasts.replaceChildren();
    renderer.setCustomer(null);
    hud.hidden = true;
    setShift('afternoon');
    shutter.set(false);
    stage.stage.classList.add('is-monday');
    syncBgm();
  };

  /** 토스트는 한 번에 하나: 새것이 옛것을 바꾼다 */
  const toast = (text: string, ms = TOAST_MS): void => {
    const n = el('div', 'toast', text);
    toasts.replaceChildren(n);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => n.remove(), ms);
  };
  /** 쪽지가 가리키는 자리. 모바일은 시트가 닫혀 있어 아래 탭을 가리킨다 */
  const guideTargets = (id: string): HTMLElement[] => {
    const frame = (x: SheetId): HTMLElement => (mobile() ? stage.tabbar[x] : stage.frames[x]);
    switch (id) {
      case 'texting': case 'goal': case 'night': return [frame('phone')];
      case 'greet': return [stepper, hearts];
      case 'probe': case 'close': case 'deal': return [stepper];
      case 'vip': return [hearts];
      case 'propose': case 'drawer': return [frame('display')];
      default: return [];
    }
  };
  /** 1일차: 로즈의 쪽지가 뜨고 넘길 때까지 기다린다. 다음 날부터는 짧은 알림으로 지나간다 */
  const guideOff = (): boolean => storage.getItem(GUIDE_KEY) === 'off';
  const showGuide = (id: string): Flow => {
    if (session?.state.day !== 1) { showTip(id); return 'continue'; }
    if (guideOff()) return 'continue';
    choices.clear();
    serveNotif.hide();
    sfx.play('paper_turn');
    if (mobile()) sheets.close(); else cutscene.show(null, baseMood()); // 쪽지와 컷씬 창이 겹치지 않게
    let done = false;
    const close = (): void => { if (done) return; done = true; closeOverlay(); release(); };
    showOverlay(guideScreen(mobile() ? stage.stage : stage.viewport, {
      title: t(`tipNames.${id}`), text: t(`tips.${id}`), targets: guideTargets(id), onDone: close,
      onSkip: () => { try { storage.setItem(GUIDE_KEY, 'off'); } catch { /* 저장이 막힌 브라우저: 이번 쪽지만 닫힌다 */ } toast(t('guide.skipped'), 3600); close(); },
    }));
    return 'wait';
  };
  /** 팁 알림: 폰이 보이면 폰 안에, 아니면 장면 구석에 같은 모양으로 */
  const showTip = (id: string): void => {
    const text = t(`tips.${id}`);
    if ((id === 'texting' || id === 'recall') && (!mobile() || sheets.open === 'phone')) phone.showTip(text);
    else serveNotif.show({ app: 'tips', title: t('notify.tipSender'), body: text, stay: TIP_MS });
  };
  const breach = (): void => {
    window.clearTimeout(breachTimer);
    setMood('breach');
    if (!opts.reduced) stage.stage.classList.add('shake');
    breachTimer = window.setTimeout(() => {
      breachTimer = 0;
      setMood(baseMood());
      stage.stage.classList.remove('shake');
    }, BREACH_MS);
  };

  // ------------------------------------------------------------ 모바일 시트
  const syncTabbar = (): void => {
    const open = sheets.open;
    for (const id of ['serve', 'display', 'phone'] as const) stage.tabbar[id].setAttribute('aria-pressed', String(id === 'serve' ? open === null : open === id));
  };
  const showSheet = (id: SheetId): void => { if (mobile()) sheets.show(id); };
  sheets.onChange((open) => {
    phone.setVisible(!mobile() || open === 'phone');
    syncTabbar();
  });
  stage.tabbar.serve.addEventListener('click', () => sheets.close());
  stage.tabbar.display.addEventListener('click', () => sheets.toggle('display'));
  stage.tabbar.phone.addEventListener('click', () => { if (stage.tabbar.phone.getAttribute('aria-disabled') !== 'true') sheets.toggle('phone'); });
  stage.layout.onChange(() => { phone.setVisible(!mobile() || sheets.open === 'phone'); wantKey = ''; if (bridge && !bridge.busy) onIdle(); });

  const phone = new Phone(stage.phone, {
    game: () => session,
    dispatch: (a) => bridge?.dispatch(a),
    busy: () => bridge?.busy ?? false,
  }, {
    reduced: opts.reduced,
    mirror: stage.mStatus,
    onExit: () => { if (mobile()) sheets.close(); },
    onBadge: (on) => stage.tabbar.phone.classList.toggle('has-dot', on),
    onClosing: (reply) => { if (!reply && session?.state.day !== 7) renderer.setSilhouette(0, 4); },
  });

  /** 04:44: 폰이 강제로 열리고 문 유리의 실루엣이 짙어진다. 폰은 반쯤만 올려 실루엣이 보이게 한다 */
  const setClosing = (on: boolean): void => {
    if (closingMode === on) return;
    closingMode = on;
    stage.phone.classList.toggle('is-half', on);
    stage.frames.phone.classList.toggle('is-half', on);
    phone.setClosing(on);
    if (on) { dialogue.hide(); choices.clear(); stage.stage.classList.remove('has-cut'); cutscene.show(null); showSheet('phone'); autoSheet = 'phone'; }
    const day = session?.state.day ?? 1;
    window.clearTimeout(awayTimer);
    renderer.setOtherFace(day === 7 ? 'mirrorFace' : day >= 6 ? 'bowFace' : day >= 4 ? 'mirrorFace' : null);
    renderer.setSilhouette(on ? 1 : 0, on ? (day >= 6 ? 2 : 4) : 0);
    syncBgm();
  };

  /** 7일차 04:44: 유리 가까이 있던 얼굴이 돌아서서 복도로 멀어지고, 유리에는 매장만 남는다 */
  let awayTimer = 0;
  const turnAway = (): void => {
    const steps: [number, () => void][] = [
      [900, () => renderer.setOtherFace('awayNear')],
      [2200, () => renderer.setOtherFace('awayFar')],
      [1800, () => renderer.setSilhouette(0, 1.6)],
    ];
    const run = (i: number): void => {
      const x = steps[i];
      if (x) awayTimer = window.setTimeout(() => { x[1](); run(i + 1); }, x[0]);
    };
    run(0);
  };

  // ------------------------------------------------------------ 코어가 보내는 일
  const release = (): void => bridge?.release();
  const sink: EventSink = {
    onEvent(e: GameEvent): Flow {
      switch (e.type) {
        case 'line':
          if (mobile()) sheets.close(); // 시트가 대사를 가리지 않게
          if (closingMode) phone.turnOff();
          showLine(e.line, release);
          return 'wait';
        case 'enter': showVisitor(); syncCounter(); return 'continue'; // 문밖에 선 손님이면 유리 전체에 김이 서린다
        case 'look': showVisitor(false); return 'continue';
        case 'leave': renderer.setCustomer(null); hud.hidden = true; syncDrawer(); return 'continue';
        case 'step': setStepper(e.step); return 'continue';
        case 'affinity': setHearts(e.value, e.delta); return 'continue';
        case 'calm': if (e.delta < 0) phone.hitBattery(e.delta); else phone.refresh(); return 'continue';
        case 'breach': return onBreach(e.rule);
        case 'manner': toast(t('toast.manner')); return 'continue';
        case 'clock':
          if (closingMode) setClosing(false);
          phone.refresh();
          if (session?.state.shift === 'dawn') syncDrawer(); // 나간 뒤의 장면에서 없어진 물건
          return 'continue';
        case 'sale': toast(t('toast.sale', { amount: e.amount.toLocaleString('en-US') })); phone.refresh(); return 'continue';
        case 'message': return onMessage(e.message, e.slow ?? false);
        case 'card':
          toast(e.byStaff ? t('toast.cardByStaff') : t('toast.card', { item: keptDef(e.item).name }));
          sfx.play('paper_turn');
          phone.pulse('card');
          syncCounter();
          return 'continue';
        case 'toast': toast(t(`toast.${e.key}`, e.vars), 3600); phone.refresh(); return 'continue';
        case 'tip': phone.refresh(); return showGuide(e.id);
        case 'scene': syncCounter(); return 'continue';
        case 'cut': syncCut(); return 'continue';
        case 'shutter':
          sfx.play(e.down ? 'shutter_down' : 'shutter_up');
          if (e.down) {
            // 셔터가 다 내려온 뒤, 셔터 뒤에서 매장을 새벽으로 바꾼다
            phone.openHome();
            dialogue.hide();
            shutter.move(true, () => { setShift('dawn'); syncDrawer(); syncBgm(); if (!e.quiet) phone.unlockDawnRules(); release(); });
          } else {
            phone.openBook();
            shutter.move(false, release);
          }
          return 'wait';
        case 'close':
          setClosing(false);
          sheets.close();
          dialogue.hide();
          phone.openTab('ledger');
          sfx.play('shutter_down');
          shutter.move(true, release);
          return 'wait';
        case 'day': {
          setClosing(false);
          sheets.close();
          dialogue.hide();
          toasts.replaceChildren();
          phone.reset();
          syncPhone();
          setShift('afternoon');
          display.showCatalog();
          syncCounter();
          syncBgm();
          const day = session?.state.day ?? 1;
          showOverlay(dayScreen(stage.stage, { title: t('dayCard.title', { n: String(day) }), sub: t(`dayCard.when.${day}`), onDone: () => { closeOverlay(); sfx.play('shutter_up'); shutter.move(false, release); } }));
          return 'wait';
        }
        case 'power': syncPhone(); return 'continue';
        case 'scroll':
          dialogue.hide();
          showSheet('phone');
          phone.scrollDates(release);
          return 'wait';
        case 'stage': goMonday(); return 'continue';
        case 'sfx':
          sfx.play(e.id);
          if (e.id === 'phone_buzz') phone.buzz();
          return 'continue';
      }
    },
    onIdle,
    onAnswer() {
      // 월요일 아침은 끊지 않고 보는 장면이라, 도중에 나가면 처음 자막부터 다시 본다
      if (session?.log.at(-1)?.[0].startsWith('mon.')) return;
      if (session && !writeSave(storage, session.save())) toast(t('toast.saveFail'), 5000);
    },
  };

  function onBreach(rule: number): Flow {
    if (rule !== 3) { breach(); return 'continue'; }
    // 04:44에 답장했다: 실루엣이 유리에 손바닥을 댄 다음 화면이 흔들린다
    if (session?.state.day !== 7) renderer.setSilhouette(1, 0, true); // 7일차에는 이미 돌아서서 갔다
    sfx.play('glass_tap');
    window.setTimeout(() => { breach(); window.setTimeout(release, opts.reduced ? 100 : BREACH_MS + 300); }, opts.reduced ? 100 : 900);
    return 'wait';
  }

  function onMessage(m: Message, slow: boolean): Flow {
    if (m.with === ME && m.dir === 'in') setClosing(true);
    if (m.dir === 'out') {
      if (m.with !== ME) { phone.sent(m); return 'continue'; }
      phone.sent(m, release);
      return 'wait';
    }
    // 답장은 보냄 칩 뒤 1.5~3초에 온다
    // 6일차 04:44에는 빛을 받은 얼굴이 다 떠오른 뒤에 문자가 온다
    const wait = m.with === ME && m.day >= 6 ? 3600 : slow ? 2100 + Math.random() * 1500 : 950;
    phone.receive(m, wait, () => {
      if (m.with === ME && closingMode) { if (m.day === 7) turnAway(); else renderer.dimOtherFace(); } // 문자가 도착하면 얼굴을 비추던 빛이 꺼진다
      release();
    });
    return 'wait';
  }

  function showVisitor(fresh = true): void {
    const v = session?.state.visitor;
    renderer.setCustomer(v && !v.outside ? { id: v.look, form: 'humanoid', sprite: {} } : null);
    hud.hidden = !v || v.passing || (!!v.outside && !v.whole); // 응대하지 않고 지나가는 손님, 문밖에서 짧게 만나는 손님
    if (!v || !fresh) return;
    setStepper(v.step);
    setHearts(v.affinity, 0);
    hearts.hidden = v.night; // 밤손님은 호감을 쌓지 않는다
    if (v.night) serveNotif.hide();
  }

  function setHearts(value: number, delta: number): void {
    const n = Math.round(value / 20);
    hearts.replaceChildren();
    hearts.setAttribute('aria-label', `${t('a11y.hearts')} ${n}/5`);
    for (let i = 0; i < 5; i++) {
      const h = el('span', i < n ? 'heart heart--on' : 'heart', '♥');
      if (delta !== 0 && i === (delta > 0 ? n - 1 : n)) h.classList.add('heart--flash');
      hearts.append(h);
    }
  }

  function setStepper(step: Step): void {
    const cur = STEPS.indexOf(step);
    stepper.replaceChildren();
    stepper.setAttribute('aria-label', t('stepper.label'));
    STEPS.forEach((k, i) => {
      const s = el('span', `step ${i === cur ? 'step--now' : i < cur ? 'step--past' : 'step--next'}`, t(`stage_labels.${k}`));
      if (i === cur) s.setAttribute('aria-current', 'step');
      stepper.append(s);
    });
  }

  const syncDrawer = (): void => { const s = session?.state; if (s) display.setDrawer(s.cards, s.drawer, worn(s)); };

  // ------------------------------------------------------------ 오버레이
  const showOverlay = (o: Overlay): void => { overlay?.close(); overlay = o; };
  const closeOverlay = (): void => { overlay?.close(); overlay = null; };
  /** 오버레이를 닫고 답한다. 두 번 눌러도 한 번만 */
  const answerOnce = (): ((a: string) => void) => {
    let done = false;
    return (a) => {
      if (done) return;
      done = true;
      closeOverlay();
      choices.clear();
      // 고른 뒤에는 진열·서랍을 바로 보기만 하는 상태로 돌리고, 시트를 내려 장면을 보여 준다
      if (display.proposing) { display.showCatalog(); if (sheets.open === 'display') sheets.close(); autoSheet = null; wantKey = ''; }
      bridge?.dispatch(a);
    };
  };

  function titleFlow(): void {
    const saved = readSave(storage);
    const save = saved !== null && saved !== 'corrupt' ? saved : null;
    const begin = (): void => showOverlay(nameScreen(stage.stage, (name) => {
      showOverlay(openingScreen(stage.stage, { name, onDone: () => { closeOverlay(); try { storage.setItem(GUIDE_KEY, 'on'); } catch { /* 저장이 막힌 브라우저 */ } play(new Session(name, Math.floor(Math.random() * 0x7fffffff))); } }));
    }));
    showOverlay(titleScreen(stage.stage, {
      canResume: save !== null, corrupt: saved === 'corrupt', onStart: begin,
      onResume: () => { if (!save) return; closeOverlay(); play(Session.resume(save)); },
    }));
  }

  /** 새 판과 이어하기 모두 여기서 시작한다. 이어하기면 화면을 저장된 상태에 맞춘다 */
  function play(g: Session): void {
    session = g;
    cutscene.preload();
    bridge = new Bridge(g, sink);
    const s = g.state;
    phone.reset();
    if (s.shift === 'dawn' && !s.bookOpen) shutter.set(true); // 새벽 쪽지를 읽던 중
    if (g.ask?.kind === 'report' || g.ask?.kind === 'week') shutter.set(true); // 매장을 닫고 정산하던 중
    setShift(s.shift);
    showVisitor();
    syncCounter();
    syncDrawer();
    syncBgm();
    syncPhone();
    if (s.stage === 'monday') goMonday();
    if (g.ask?.kind === 'reply') { setClosing(true); if (s.day === 7) turnAway(); }
    const last = s.lastLine;
    if (last && g.ask && s.stage !== 'monday') dialogue.show(last.who, last.text, KIND[last.kind], () => {});
    bridge.start();
  }

  // ------------------------------------------------------------ 입력 UI
  function pickChoices(items: ChoiceItem[]): void {
    choices.set(items.map((it) => ({ ...it, pick: () => { if (!it.keep) choices.clear(); it.pick(); } })));
  }

  /** 모바일: 문자·04:44에는 업무폰 시트가, 제안 단계에는 진열 시트가 자동으로 열리고 끝나면 닫힌다 */
  function syncSheets(a: Ask): void {
    if (!mobile()) return;
    const want: SheetId | null = a.kind === 'texting' || a.kind === 'reply' || (a.kind === 'choice' && a.menu === 'photo') ? 'phone'
      : a.kind === 'offer' || a.kind === 'drawer' ? 'display' : null;
    if (want === null) {
      if (autoSheet !== null && sheets.open === autoSheet) sheets.close();
      autoSheet = null;
      wantKey = '';
      return;
    }
    if (a.id === wantKey && sheets.open === want) return;
    if (a.id === wantKey && a.kind === 'texting') return; // 스스로 닫은 폰은 다시 열지 않는다
    wantKey = a.id;
    autoSheet = want;
    sheets.show(want);
  }

  let lastAsk = '';
  function onIdle(): void {
    const g = session;
    const a = g?.ask;
    if (!g || !a || overlay) return;
    const s = g.state;
    const entering = a.id !== lastAsk;
    seen.flush();
    setSkipping(false);
    dialogue.skip.hidden = true;
    lastAsk = a.id;
    choices.clear();
    syncCut(); // 물음이 나오면 컷씬 창을 닫고 손님을 보여 준다
    if (a.kind !== 'offer' && a.kind !== 'drawer') { if (display.proposing) display.showCatalog(); syncDrawer(); }
    if (a.kind !== 'texting') phone.hideTip();
    phone.endDates();
    phone.refresh();
    syncSheets(a);
    const answer = answerOnce();
    switch (a.kind) {
      case 'note':
        sfx.play('paper_turn');
        showOverlay(noteScreen(mobile() ? stage.stage : stage.viewport, {
          lines: noteLines(a.page, s.name), action: t(a.page === 'manner' ? 'note.afternoon' : 'note.dawn'),
          ...(dawnNote(dawnPage(a.page)).once ? { once: dawnNote(dawnPage(a.page)).once } : {}), onDone: () => answer('ok'),
        }));
        break;
      case 'texting':
        dialogue.hide();
        if (entering) phone.openHome();
        break;
      case 'choice':
        if (a.menu === 'photo') {
          dialogue.hide();
          const m = s.messages[s.messages.length - 1];
          if (m) phone.openThread(m.with);
          break;
        }
        if (a.prompt) dialogue.show(null, t(`choices.prompt.${a.prompt}`), 'narration', () => {});
        pickChoices(a.options.map((o) => ({
          label: t(`choices.${o.menu ?? a.menu}.${o.id}`), disabled: o.why !== undefined, reason: o.why && t(`choices.why.${o.why}`), pick: () => answer(o.id),
        })));
        break;
      case 'offer':
        display.showOffers(a.products, answer);
        reopen('choices.openDisplay');
        break;
      case 'drawer':
        display.showDrawer(s.cards, a.items, answer);
        reopen('choices.openDrawer');
        break;
      case 'act':
        showOverlay(actScreen(mobile() ? stage.stage : stage.viewport, { item: a.item, reduced: opts.reduced, onDone: (ok) => answer(ok ? 'done' : 'cancel') }));
        break;
      case 'reply':
        dialogue.hide(); // 선택지는 폰 안에 있다
        break;
      case 'report':
        setClosing(false);
        sheets.close();
        dialogue.hide();
        toasts.replaceChildren();
        sfx.play('stamp');
        showOverlay(resultsScreen(stage.stage, s, () => { sfx.play('msg_send'); answer('ok'); }));
        phone.openTab('ledger');
        break;
      case 'returned':
        dialogue.hide();
        showOverlay(returnedScreen(mobile() ? stage.stage : stage.viewport, { ...a, onDone: () => answer('ok') }));
        break;
      case 'week':
        dialogue.hide();
        showOverlay(weekScreen(stage.stage, s, () => answer('ok')));
        break;
      case 'caption':
        dialogue.hide();
        showOverlay(captionScreen(stage.stage, { text: a.text, onDone: () => answer('ok') }));
        break;
      case 'coda':
        dialogue.hide();
        showOverlay(codaScreen(stage.stage, s, { reduced: opts.reduced, onDone: () => answer('ok') }));
        break;
      case 'end':
        sheets.close();
        dialogue.hide();
        showOverlay(endScreen(stage.stage, s, { onAgain: () => restart(true), onTitle: () => restart(false) }));
        break;
    }
  }
  /** 모바일: 시트를 닫았을 때 다시 열 수 있는 버튼 */
  function reopen(label: string): void {
    if (mobile()) pickChoices([{ label: t(label), keep: true, pick: () => sheets.show('display') }]);
  }
  function restart(again: boolean): void {
    const u = new URL(location.href);
    if (again) u.searchParams.set('new', '1'); else u.searchParams.delete('new');
    location.href = u.href;
  }

  // ------------------------------------------------------------ 입력 처리
  stage.stage.addEventListener('click', (ev) => {
    if (!dialogue.waiting) return;
    if ((ev.target as HTMLElement).closest('.frame--serve, .dialogue')) dialogue.advance();
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (overlay) { overlay.key(ev); return; }
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if ((ev.key === ' ' || ev.key === 'Enter') && dialogue.waiting && bridge?.busy) { ev.preventDefault(); dialogue.advance(); return; }
    if (/^[1-6]$/.test(ev.key)) {
      const n = Number(ev.key);
      if (phone.closingKey(n) || (display.proposing ? display.pick(n) : choices.pick(n))) ev.preventDefault();
      return;
    }
    if (ev.key === 'm' || ev.key === 'M') { bgm.toggle(); return; }
    if (ev.key === 's' || ev.key === 'S') { toggleSkip(); return; }
    if (session?.state.stage === 'monday') return;
    if (ev.key === 'Backspace' || ev.key === 'Escape') { // 업무폰 한 단계 뒤로. 모바일은 홈에서 시트를 내린다
      if (mobile() && sheets.open !== 'phone') sheets.close(); else if (!phone.home || mobile()) phone.back();
      ev.preventDefault();
      return;
    }
    if (ev.key === 'p' || ev.key === 'P') {
      if (mobile()) sheets.toggle('phone'); else phone.openTab(phone.tab, true);
    } else if (ev.key === 'r' || ev.key === 'R') {
      showSheet('phone');
      phone.openTab('notes', true);
    }
  });

  bgm.set('title');
  setMood('calm');
  setShift('afternoon');
  renderer.setCustomer(null);
  if (opts.debug) {
    // 확인용(?test=1): 진행 상태와 장면을 콘솔에서 읽는다
    Object.assign(window, { __session: () => session, __bridge: () => bridge, __phone: phone, __renderer: renderer, __bgm: bgm, __personName: personName });
  }
  titleFlow();
  // "처음부터 다시 하기": 타이틀을 건너뛰고 이름부터
  if (new URLSearchParams(location.search).get('new') === '1') {
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&]new=1/, '').replace(/^&/, '?'));
    (overlay as Overlay | null)?.root.querySelector<HTMLButtonElement>('.title__menu .btn')?.click();
  }
}
