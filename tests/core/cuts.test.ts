import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Session } from '../../src/core/session';
import { CUTS, type CutId } from '../../src/core/types';
import META from '../../src/render/cuts.json';
import { KEYS, cutKey, resolveKey, spriteKey } from '../../src/render/palette';
import { CUT_H, CUT_W, frameAt } from '../../src/ui/cutscene';
import { NEXT, play, type Until } from './helpers';

const meta = META as Record<string, { n: number; fps: number; loop?: string }>;

/** 어떤 컷씬이 어느 줄(그 사람 말 기준 순서)에서 뜨는지 따라간다 */
function cutsOf(pick: Record<string, string | string[]>, until: Until = 1): CutId[] {
  const got: CutId[] = [];
  const g = new Session('정연', 1);
  const see = (): void => { for (let e = g.next(); e; e = g.next()) if (e.type === 'cut' && g.state.cut) got.push(g.state.cut); expect(g.state.cut).toBeNull(); };
  see();
  const script = play(pick, until).g.log.map(([, a]) => a);
  for (const a of script) { expect(g.feed(a)).toBe(true); see(); }
  return got;
}

describe('컷씬', () => {
  it('컷씬마다 그림과 장 수가 있고 크기가 맞는다', () => {
    expect(Object.keys(meta).sort()).toEqual([...CUTS].sort());
    for (const id of CUTS) {
      const f = new URL(`../../public/art/cuts/${id}.png`, import.meta.url);
      expect(existsSync(f), id).toBe(true);
      const b = readFileSync(f);
      expect([b.readUInt32BE(16), b.readUInt32BE(20)], id).toEqual([CUT_W, CUT_H * (meta[id] as { n: number }).n]);
    }
  });
  it('고른 길에 맞는 컷씬이 차례로 뜨고, 물음 앞에서는 늘 닫혀 있다', () => {
    const day = ['note_phone', 'glove_show', 'glove_leave', 'jin_necklace', 'jin_nape'];
    expect(cutsOf({ 'baek.deal': 'tell', 'marsh.deal': 'tell' })).toEqual([...day, 'baek_tag', 'baek_wear', 'frost_vial', 'marsh_pearl', 'marsh_fit', 'bangle']);
    expect(cutsOf({ 'baek.fit': 'offer', 'baek.deal': 'hide', 'marsh.deal': 'hide' })).toEqual([...day, 'baek_tag', 'baek_frost', 'baek_pause', 'frost_vial', 'marsh_pearl', 'marsh_feel', 'bangle', 'box_gloves', 'box_necklace']);
    expect(cutsOf({ 'baek.deal': 'back', 'marsh.deal': 'back' }, NEXT[1])).toEqual([...day, 'baek_tag', 'baek_sweep', 'marsh_pearl', 'marsh_card', 'jin_pearl', 'jin_wrap']);
    expect(cutsOf({ 'baek.deal': 'back', 'marsh.deal': 'hide' }).slice(-1)).toEqual(['box_necklace']);
  });
  it('2일차: 다시 온 밤손님과 넥타이의 컷씬', () => {
    const TIE = { 'd2.texting': ['kang:arrival', 'finish'] };
    const HID = { 'baek.deal': 'hide', 'marsh.deal': 'hide' };
    const from = (pick: Record<string, string | string[]>, first: CutId): CutId[] => { const all = cutsOf(pick, 2); expect(all.at(-1)).toBe('pack_ledger'); return all.slice(all.lastIndexOf(first), -1); };
    expect(from({ ...HID, 'baek.again': 'tell', 'marsh.again': 'tell' }, 'box_necklace')).toEqual(['box_necklace', 'baek_melt', 'marsh_fit', 'bangle']);
    expect(from({ ...HID, 'baek.again': 'back', 'marsh.again': 'back' }, 'box_necklace')).toEqual(['box_necklace', 'baek_unglove', 'marsh_card']);
    expect(cutsOf({ ...HID, 'baek.again': 'back', 'marsh.again': 'back' }, NEXT[2]).slice(-4)).toEqual(['pack_ledger', 'jin_pearl', 'jin_wrap', 'ring_case']); // 목걸이를 찾으러 오는 것은 영업을 시작한 뒤다
    expect(from({ ...HID, 'baek.again': 'hold', 'marsh.again': 'hold' }, 'box_necklace')).toEqual(['box_necklace', 'baek_spread']);
    expect(from({ ...TIE, 'kang.keep': 'ask', 'heosu.deal': 'tell' }, 'tie_show')).toEqual(['tie_show', 'tie_watch', 'tie_touch', 'tie_wear', 'tie_new', 'tie_new', 'tie_new']);
    expect(from({ ...TIE, 'heosu.fit': 'hand', 'heosu.deal': 'hide' }, 'tie_show')).toEqual(['tie_show', 'tie_watch', 'tie_touch', 'tie_sleeve', 'tie_bare', 'box_tie']);
    expect(from({ ...TIE, 'heosu.deal': 'back' }, 'tie_show')).toEqual(['tie_show', 'tie_watch', 'tie_touch', 'tie_tilt']);
  });
  it('3일차: 접수와 새 밤손님의 컷씬', () => {
    const ALL = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'] };
    const from = (pick: Record<string, string | string[]>): CutId[] => { const all = cutsOf({ ...ALL, ...pick }, 3); return all.slice(all.indexOf('pack_ledger') + 1); };
    const day = ['pajama_show', 'oh_shoe', 'coat_show', 'yoon_album', 'ring_case', 'watch_show', 'park_wrist', 'sleeper_hug'];
    expect(from({ 'corner.deal': 'tell', 'sleeper.deal': 'tell', 'faceless.deal': 'tell' })).toEqual([...day, 'sleeper_hug', 'sugar_lump', 'faceless_list', 'faceless_box', 'gold_coins', 'corner_sniff', 'corner_take', 'hourglass']);
    expect(from({ 'corner.pack': 'red', 'corner.deal': 'hide', 'sleeper.deal': 'hide', 'faceless.pack': 'gold', 'faceless.deal': 'hide' }))
      .toEqual([...day, 'sleeper_feel', 'faceless_list', 'faceless_hair', 'faceless_air', 'faceless_box', 'corner_sniff', 'corner_fold', 'corner_take', 'box_pajama', 'box_coat']); // 상자는 두 개까지 열어 보이고 나머지는 영수증으로
    expect(from({ 'sleeper.deal': 'hold' })).toEqual([...day, 'sleeper_sit', 'faceless_list', 'faceless_paper', 'corner_sniff', 'corner_sit']);
  });
  it('4일차: 접수와 새 밤손님의 컷씬', () => {
    const ALL = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'] };
    const from = (pick: Record<string, string | string[]>): CutId[] => { const all = cutsOf({ ...ALL, ...pick }, 4); return all.slice(all.indexOf('box_show')); };
    const day = ['box_show', 'box_photo', 'cape_show', 'song_zip', 'do_bag', 'umbrella_show', 'do_shoulder', 'colour_rise', 'colour_sink'];
    expect(from({ 'colour.deal': 'tell', 'actor.deal': 'tell', 'rain.deal': 'tell' })).toEqual([...day, 'colour_take', 'actor_tape', 'actor_wear', 'cue_sheet', 'rain_enter', 'rain_fold', 'rain_open', 'rain_vial']);
    expect(from({ 'colour.deal': 'hold', 'actor.greet': 'bright', 'rain.tea': 'tea', 'rain.deal': 'hold' })).toEqual([...day, 'colour_floor', 'actor_stage', 'rain_enter', 'rain_tea', 'rain_fold', 'rain_hold']);
    expect(from({ 'colour.deal': 'back', 'actor.deal': 'hide', 'rain.deal': 'hide' })).toEqual([...day, 'colour_leave', 'actor_tape', 'actor_arm', 'rain_enter', 'rain_fold', 'rain_wipe', 'rain_vial', 'box_cape', 'box_umbrella']);
  });
  it('5일차: 접수와 새 밤손님의 컷씬', () => {
    const ALL = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'] };
    const from = (pick: Record<string, string | string[]>): CutId[] => { const all = cutsOf({ ...ALL, ...pick }, 5); return all.slice(all.indexOf('shoes_show')); };
    const day = ['shoes_show', 'suitcase_show', 'key_show'];
    expect(from({ 'beyond.deal': 'tell', 'cylinder.deal': 'tell', 'cats.deal': 'tell' })).toEqual([...day, 'beyond_enter', 'beyond_take', 'sea_stone', 'cylinder_land', 'cylinder_tag', 'cylinder_fit', 'cylinder_zip', 'star_map', 'cats_key', 'whiskers', 'wipe_fog', 'mop_line']);
    expect(from({ 'beyond.deal': 'hide', 'cylinder.probe1': 'use', 'cylinder.probe2': 'budget', 'cylinder.deal': 'hide', 'cats.pack': 'none', 'cats.deal': 'hide' })).toEqual([...day, 'beyond_enter', 'beyond_take', 'sea_stone', 'cylinder_land', 'star_map', 'cylinder_fit', 'cylinder_zip', 'star_map', 'cats_eyes', 'cats_scratch', 'cats_key', 'box_shoes', 'box_suitcase']);
    expect(from({})).toEqual([...day, 'beyond_enter', 'beyond_clear', 'cylinder_land', 'cylinder_tag', 'cylinder_fit', 'cylinder_walk', 'cats_down']);
    const again = (a: string): CutId[] => { const all = from({ 'actor.deal': 'hide', 'rain.deal': 'hide', 'actor.again': a, 'rain.again': a }); return all.slice(3, all.indexOf('beyond_enter')); };
    expect(again('tell')).toEqual(['actor_wear', 'cue_sheet', 'rain_fold', 'rain_vial']);
    expect(again('back')).toEqual(['actor_fold', 'rain_back']);
    expect(again('hold')).toEqual(['actor_wear', 'rain_hold']);
  });
  it('6일차: 접수와 새 밤손님, 다시 온 밤손님의 컷씬', () => {
    const ALL = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'], 'd6.texting': ['yeom:private', 'bang:greeting', 'noh:arrival', 'finish'] };
    const from = (pick: Record<string, string | string[]>): CutId[] => { const all = cutsOf({ ...ALL, ...pick }, 6); return all.slice(all.indexOf('glasses_show')); };
    const day = ['glasses_show', 'pot_show', 'earphone_show'];
    expect(from({})).toEqual([...day, 'shades_wipe', 'shades_case', 'shades_wipe', 'sprout_pot', 'sprout_leaf', 'echo_tap', 'echo_tap']);
    expect(cutsOf(ALL, NEXT[6]).slice(-2)).toEqual(['echo_tap', 'bang_phone']);
    expect(from({ 'shades.deal': 'tell', 'sprout.deal': 'tell', 'echo.deal': 'tell' })).toEqual([...day, 'shades_wipe', 'shades_case', 'shades_on', 'shades_lens', 'sprout_pot', 'sprout_take', 'dry_soil', 'echo_tap', 'echo_wear', 'echo_note']);
    expect(from({ 'shades.fit': 'offer', 'shades.deal': 'hide', 'sprout.pack': 'shake', 'sprout.deal': 'hide', 'echo.deal': 'hide' }))
      .toEqual([...day, 'shades_wipe', 'shades_look', 'shades_case', 'shades_lens', 'sprout_pot', 'sprout_root', 'sprout_label', 'dry_soil', 'echo_tap', 'echo_tip', 'echo_note', 'box_glasses', 'box_pot']);
    const again = (a: string): CutId[] => { const all = from({ 'beyond.deal': 'hide', 'cylinder.deal': 'hide', 'cats.deal': 'hide', 'beyond.again': a, 'cylinder.again': a, 'cats.again': a }); return all.slice(3, all.indexOf('shades_wipe')); };
    expect(again('tell')).toEqual(['beyond_again', 'beyond_take', 'sea_stone', 'cylinder_zip', 'star_map', 'cats_key', 'whiskers', 'wipe_fog']);
    expect(again('back')).toEqual(['beyond_again', 'beyond_clear', 'cylinder_walk', 'cats_down']);
    expect(again('hold')).toEqual(['beyond_again', 'beyond_again']);
    const flower = cutsOf({ ...ALL, 'd5.texting': ['lee:greeting', 'jamie:arrival', 'finish'], 'd6.texting': ['ma:private', 'finish'] }, 6);
    expect(flower).toContain('key_flower');
    expect(flower).not.toContain('key_show');
  });
  it('7일차와 월요일의 컷씬', () => {
    const ALL = { 'jin.addon': 'case', 'd2.texting': ['kang:arrival', 'finish'], 'kang.small': 'case', 'd3.texting': ['oh:arrival', 'yoon:private', 'park:greeting', 'finish'], 'd4.texting': ['cha:arrival', 'song:arrival', 'do:private', 'finish'], 'cha.small': 'case', 'd5.texting': ['lee:greeting', 'jamie:arrival', 'ma:private', 'finish'], 'lee.small': 'case', 'd6.texting': ['yeom:private', 'bang:greeting', 'noh:arrival', 'finish'] };
    const from = (pick: Record<string, string | string[]>, first: CutId): CutId[] => { const all = cutsOf({ ...ALL, ...pick }, 'end'); return all.slice(all.indexOf(first)); };
    const show = ['tag_show', 'coat_button', 'coat_ticket', 'charger_show', 'charger_plug'];
    const hall = ['mon_corridor', 'mon_terminal'];
    const stay = ['mon_coat', 'mon_keys', 'mon_mannequins', 'mon_night'];
    expect(from({}, 'tag_show')).toEqual([...show, 'tag_trace', 'tag_row', 'mirror_button', 'charger_bag', 'drawer_shut', 'drawer_watch', 'drawer_touch', ...hall, 'mon_flower', ...stay]);
    expect(from({ 'tag.deal': 'tell', 'mirror.deal': 'tell', 'tag.probe1': 'budget', 'mirror.probe1': 'budget' }, 'tag_show'))
      .toEqual([...show, 'tag_timecard', 'tag_trace', 'tag_exit', 'tag_punched', 'mirror_button', 'mirror_shard', 'mirror_take', 'mirror_shard', 'coat_rebutton', 'drawer_shut', ...hall, 'mon_photo', ...stay]);
    expect(from({ 'tag.deal': 'hide', 'mirror.deal': 'hide' }, 'tag_show')).toEqual([...show, 'tag_trace', 'tag_back', 'tag_timecard', 'mirror_button', 'mirror_take', 'mirror_shard', 'room_stand', 'drawer_shut', ...hall, 'mon_photo', ...stay]);
    // 숨겨 판 셋이 다시 온 밤: 첫 손님만 안에서, 나머지는 걸치고 온 모습 그대로 문밖에서
    expect(from({ 'shades.deal': 'hide', 'sprout.deal': 'hide', 'echo.deal': 'hide', 'shades.again': 'tell' }, 'charger_plug').slice(1, 5)).toEqual(['shades_on', 'shades_lens', 'door_sprout_again', 'door_echo_again']);
    const tell = ['gloves:baek', 'watch:corner', 'cape:actor', 'suitcase:cylinder', 'glasses:shades', 'earphone:echo'].map((x) => [`${x.split(':')[1]}.deal`, 'tell']);
    expect(from({ ...Object.fromEntries(tell), 'tag.deal': 'tell' }, 'mon_corridor')).toEqual([...hall, 'mon_flower', 'mon_coat', 'mon_watch', 'mon_form', 'mon_phone', 'mon_back']);
  });
  it('컷씬 속 사람은 그 순간의 스탠딩과 같은 단계로 어두워지고 물건 색은 남는다', () => {
    for (const k of ['paper', 'bone', 'ash', 'skin-c', 'skin-a'] as const) for (const m of ['calm', 'uneasy', 'dread'] as const) expect(cutKey(k, m), `${k} ${m}`).toBe(k === 'ash' && m === 'dread' ? 'stone' : resolveKey(k, m));
    expect(cutKey('brass', 'dread')).toBe('brass');
    expect(cutKey('oxm', 'dread')).toBe('oxm');
  });
  it('허수의 짚과 배우의 노란 옷은 새벽에도 색이 남고, 스탠딩과 컷씬이 같은 색이다', () => {
    for (const id of ['heosu', 'heosu_tie', 'actor', 'actor_cape']) for (const m of ['calm', 'uneasy', 'dread', 'collapse'] as const) for (const k of KEYS) expect(spriteKey(id, k, m), `${id} ${k} ${m}`).toBe(cutKey(k, m));
    expect(spriteKey('heosu', 'brass-light', 'dread')).toBe('brass-light');
    expect(spriteKey('baek', 'brass', 'uneasy')).toBe('mist');
    expect(spriteKey('heosu', 'brass', 'breach')).toBe('wine'); // 수칙을 어긴 순간에는 매장과 함께 두 색이 된다
  });
  it('되풀이하지 않는 컷씬은 끝 장에서 멈춘다', () => {
    expect([0, 3, 9].map((k) => frameAt({ n: 4, fps: 10 }, k))).toEqual([0, 3, 3]);
    expect([4, 5].map((k) => frameAt({ n: 4, fps: 10, loop: 'again' }, k))).toEqual([0, 1]);
    expect([3, 4, 5, 6, 7].map((k) => frameAt({ n: 4, fps: 10, loop: 'sway' }, k))).toEqual([3, 2, 1, 0, 1]);
  });
});
