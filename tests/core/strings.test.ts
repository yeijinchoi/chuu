import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import strings from '../../src/data/strings.ko.json';
import { NIGHT_PEOPLE, DAY_PEOPLE } from '../../src/core/data';
import { dayDef, nightDef } from '../../src/core/data';

const at = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (typeof o === 'object' && o !== null ? (o as Record<string, unknown>)[k] : undefined), strings);

describe('UI 문구', () => {
  it("화면 코드가 t('…')로 부르는 문구가 모두 있다", () => {
    const dir = new URL('../../src/ui/', import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\bt\('([\w.]+)'/g)) expect(typeof at(m[1] as string), `${f}: ${m[1]}`).toBe('string');
    }
  });
  it('이야기가 띄우는 선택지·알림·팁에 모두 문구가 있다', () => {
    const src = ['story', 'afternoon', 'dawn', 'parts'].map((f) => readFileSync(new URL(`../../src/core/${f}.ts`, import.meta.url), 'utf8')).join('\n');
    for (const id of ['texting', 'recall']) expect(typeof at(`tips.${id}`), id).toBe('string');
    for (const x of ['dealGloves', 'dealNecklace', 'dealTie', 'dealPajama', 'dealCoat', 'dealWatch', 'dealBox', 'dealCape', 'dealUmbrella', 'dealShoes', 'dealSuitcase', 'dealKey', 'dealGlasses', 'dealPot', 'dealEarphone', 'dealNametag', 'dealCharger']) for (const id of ['tell', 'hide', 'back', 'hold']) expect(typeof at(`choices.${x}.${id}`), `${x}.${id}`).toBe('string');
    expect(typeof at('choices.prompt.heosu')).toBe('string');
    for (const p of NIGHT_PEOPLE.map(nightDef)) {
      if (p.fitMenu) for (const id of ['offer', 'hand']) expect(typeof at(`choices.${p.fitMenu}.${id}`), `${p.fitMenu}.${id}`).toBe('string');
      for (const id of p.packMenu?.options ?? []) expect(typeof at(`choices.${p.packMenu?.menu}.${id}`), id).toBe('string');
      if (p.mimic) expect(typeof at('choices.talk.mimic')).toBe('string');
    }
    for (const id of ['jin', 'oh', 'do', 'lee']) expect(typeof at(`choices.hand.${id}`), id).toBe('string');
    for (const id of ['noBox', 'refused']) expect(typeof at(`choices.why.${id}`), id).toBe('string');
    for (const x of ['tie', 'glasses', 'pot', 'earphone', 'nametag', 'charger']) for (const k of [x, `hint${x[0]?.toUpperCase()}${x.slice(1)}`]) expect(typeof at(`act.${k}`), k).toBe('string');
    for (const m of src.matchAll(/(?:tip|guide)\(s, '(\w+)'\)/g)) for (const k of ['tips', 'tipNames']) expect(typeof at(`${k}.${m[1]}`), `${k}.${m[1]}`).toBe('string');
    for (const m of src.matchAll(/type: 'toast', key: '(\w+)'/g)) expect(typeof at(`toast.${m[1]}`), m[1]).toBe('string');
    for (const m of src.matchAll(/'(\w+)', opts\(('[^)]*)\)/g)) for (const id of (m[2] as string).match(/\w+/g) ?? []) expect(typeof at(`choices.${m[1]}.${id}`), `${m[1]}.${id}`).toBe('string');
    for (const m of src.matchAll(/why: '(\w+)'/g)) expect(typeof at(`choices.why.${m[1]}`), m[1]).toBe('string');
  });
  it('손님 그림과 물건 그림이 모두 있다', () => {
    const art = new URL('../../public/art/', import.meta.url);
    const sprites = JSON.parse(readFileSync(new URL('customers/manifest.json', art), 'utf8')) as Record<string, unknown>;
    for (const id of [...Object.values(DAY_PEOPLE).flat().map((x) => dayDef(x).sprite), ...NIGHT_PEOPLE.map((x) => nightDef(x).sprite), 'jin_bare', 'jin_black', 'heosu', 'heosu_tie', 'sleeper', 'faceless_dress', 'corner', 'baek_gloves', 'marsh_necklace', 'sleeper_pajama', 'corner_watch', 'actor_cape', 'rain_umbrella', 'cylinder', 'cats', 'cylinder_case', 'cats_key', 'ma_flower', 'jung', 'hwangbo_bag', 'seojin', 'seojin_white', 'nametag_blank', 'mirror_coat', 'mirror_crack', 'shades_again', 'sprout_again', 'echo_again']) expect(sprites, id).toHaveProperty(id);
    const files = new Set(readdirSync(new URL('items/', art)));
    for (const id of ['kept_gloves', 'kept_gloves_bare', 'kept_gloves_frost', 'kept_necklace', 'kept_necklace_bare', 'kept_necklace_wet', 'kept_tie', 'kept_tie_bare', 'kept_tie_crumpled', 'kept_watch', 'kept_pajama', 'kept_pajama_bare', 'kept_pajama_marks', 'kept_coat', 'kept_coat_bare', 'kept_coat_ice', 'kept_watch_bare', 'kept_watch_peel', 'kept_umbrella', 'kept_umbrella_bare', 'kept_umbrella_open', 'kept_box', 'kept_cape', 'kept_cape_bare', 'kept_cape_patch', 'kept_key', 'kept_key_bare', 'kept_shoes', 'kept_shoes_bare', 'kept_shoes_dirt', 'kept_suitcase', 'kept_suitcase_bare', 'kept_suitcase_cut', 'kept_earphone', 'kept_earphone_bare', 'kept_glasses', 'kept_glasses_bare', 'kept_glasses_ink', 'kept_pot', 'kept_pot_bare', 'kept_pot_wet', 'kept_nametag', 'kept_nametag_bare', 'kept_nametag_back', 'kept_charger', 'kept_charger_bare', ...Object.values(DAY_PEOPLE).flat().flatMap((x) => Object.values(dayDef(x).offers).filter((id): id is string => !!id))]) expect(files.has(`${id}.png`), id).toBe(true);
  });
});
