// აგენტების პარამეტრები: ფორმიდან წაკითხვა, შემოწმება, ფაილთან შერწყმა და ბაზიდან წამოღება.
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { GROUPS, SPEC, clean, fromForm, parseAliases, aliasesText, changes, mergeConfig, describeSettingsLog } from '../../src/lib/agent-settings.js';
import { parseEnv, settingsRequest, applyRemote } from '../../scripts/lib/agent-settings.mjs';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const FILE = JSON.parse(fs.readFileSync(new URL('../../agents/config.json', import.meta.url), 'utf8'));
const base = () => structuredClone(clean(FILE).settings);
const leaves = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (k === 'developerAliases' ? [] : v && typeof v === 'object' ? leaves(v, `${p}${k}.`) : [`${p}${k}`]));
const formValues = (s) => Object.fromEntries(SPEC.map((f) => [f.path, f.path.split('.').reduce((o, k) => o[k], s)]).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v]));

describe('სია', () => {
  it('ფარავს agents/config.json-ის ყველა პარამეტრს და მეტს არაფერს', () => {
    expect(SPEC.map((f) => f.path).sort()).toEqual(leaves(FILE).sort());
  });
  it('ყველას აქვს სახელი; ბილიკი არ მეორდება; ყოველი აგენტის პირველი ველი ჩამრთველია', () => {
    expect(new Set(SPEC.map((f) => f.path)).size).toBe(SPEC.length);
    for (const f of SPEC) expect(f.label.length, f.path).toBeGreaterThan(2);
    for (const g of GROUPS.filter((x) => x.id !== 'sources')) expect(g.fields[0].path).toBe(`${g.id}.enabled`);
  });
  it('მტკიცებულების წესები სიაში არ არის', () => {
    expect(SPEC.some((f) => /quote|evidence|gate|sources\.min|minSources/i.test(f.path))).toBe(false);
  });
});

describe('clean', () => {
  it('ფაილი გადის და იგივე რჩება', () => {
    expect(mergeConfig(FILE, clean(FILE).settings)).toEqual(FILE);
  });
  it('უცნობი გასაღები იკარგება', () => {
    const s = clean({ ...base(), evil: 1, review: { enabled: true, auditPublished: false, skipGate: true } }).settings;
    expect(s.evil).toBeUndefined();
    expect(s.review).toEqual({ enabled: true, auditPublished: false });
  });
  it.each([
    [null], ['x'], [[]],
    [{ ...base(), jobs: { enabled: true, maxPerRun: 0, recheckDays: 60 } }],
    [{ ...base(), jobs: { enabled: 'yes', maxPerRun: 5, recheckDays: 60 } }],
    [{ ...base(), jobs: { enabled: true, maxPerRun: 5.5, recheckDays: 60 } }],
    [{ ...base(), jobs: { enabled: true, recheckDays: 60 } }],
  ])('არასწორს არ ატარებს (%#)', (input) => {
    expect(clean(input).error).toBeTruthy();
    expect(clean(input).settings).toBeUndefined();
  });
  it('სახელებში მძიმე, ახალი ხაზი ან არასტრიქონი არ გადის', () => {
    for (const bad of [{ a: ['x, y'] }, { a: ['x\ny'] }, { a: [5] }, { a: 'x' }, { 'A B': ['x'] }, { a: ['<b>'] }]) {
      const s = base(); s.watch.developerAliases = bad;
      expect(clean(s).error, JSON.stringify(bad)).toBeTruthy();
    }
  });
});

describe('ფორმა', () => {
  it('ფორმის მნიშვნელობები → იგივე პარამეტრები', () => {
    // სახელების ველს ფორმა ცალკე ავსებს (aliasesText), ამიტომ ისიც ერთად გადის.
    expect(fromForm(formValues(base()), aliasesText(base().watch.developerAliases)).settings).toEqual(base());
  });
  it('ცარიელი ან არარიცხვითი ველი შეცდომაა, რიცხვის სახელით', () => {
    const v = formValues(base()); v['studios.maxPerRun'] = '';
    expect(fromForm(v, '').error).toContain('მაქსიმუმ რამდენი სტუდია');
    v['studios.maxPerRun'] = '8.5';
    expect(fromForm(v, '').error).toBeTruthy();
    v['studios.maxPerRun'] = '99';
    expect(fromForm(v, '').error).toContain('1-დან 30-მდე');
  });
  it('სახელების ტექსტი: თითო სტრიქონზე სტუდია და სახელები', () => {
    const text = 'abelix-games: Giorgi Abelashvili, Elene Abelashvili\n\n  happy-bat-games : DIG Games,DIG Games ';
    const res = parseAliases(text, ['abelix-games', 'happy-bat-games']);
    expect(res.aliases).toEqual({ 'abelix-games': ['Giorgi Abelashvili', 'Elene Abelashvili'], 'happy-bat-games': ['DIG Games'] });
    expect(parseAliases(aliasesText(res.aliases)).aliases).toEqual(res.aliases);
  });
  it.each([
    ['Abelix Games: x', 'მისამართი'], ['abelix-games', 'მისამართი'], ['abelix-games:', 'ერთი სახელი'],
    ['a: x\na: y', 'ორჯერ'], ['nope: x', 'კატალოგში არ არის'], [`a: ${'x'.repeat(61)}`, 'გრძელია'], ['a: <img>', 'აკრძალულ'],
  ])('სახელების ტექსტი „%s“ → შეცდომა', (text, part) => {
    expect(parseAliases(text, ['a', 'abelix-games']).error).toContain(part);
  });
});

describe('ცვლილებები და შერწყმა', () => {
  it('changes ჩამოთვლის მხოლოდ განსხვავებულს', () => {
    const next = base(); next.studios.sources.itch = false; next.watch.developerAliases = { a: ['x'] };
    expect(changes(base(), next).map((c) => c.path)).toEqual(['studios.sources.itch', 'watch.developerAliases']);
    expect(changes(base(), base())).toEqual([]);
  });
  it('mergeConfig ტოვებს ფაილის იმ გასაღებებს, რომლებიც სიაში არ არის', () => {
    const file = { ...structuredClone(FILE), extra: { keep: 1 } };
    const next = base(); next.jobs.maxPerRun = 3;
    const out = mergeConfig(file, next);
    expect(out.extra).toEqual({ keep: 1 });
    expect(out.jobs.maxPerRun).toBe(3);
    expect(file.jobs.maxPerRun).toBe(FILE.jobs.maxPerRun);
  });
});

describe('ბაზიდან წამოღება', () => {
  it('.env-ის წაკითხვა', () => {
    expect(parseEnv('# კომენტარი\nPUBLIC_SUPABASE_URL=https://x.supabase.co\r\nPUBLIC_SUPABASE_ANON_KEY="abc"\n\nlower=no')).toEqual({ PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'abc' });
  });
  it('მოთხოვნა მხოლოდ სწორ https მისამართზე და გასაღებით', () => {
    expect(settingsRequest({})).toBeNull();
    expect(settingsRequest({ SUPABASE_URL: 'http://x.supabase.co', SUPABASE_ANON_KEY: 'k' })).toBeNull();
    expect(settingsRequest({ PUBLIC_SUPABASE_URL: 'https://x.supabase.co/path?x', PUBLIC_SUPABASE_ANON_KEY: 'k' })).toBeNull();
    const req = settingsRequest({ PUBLIC_SUPABASE_URL: 'https://x.supabase.co/', PUBLIC_SUPABASE_ANON_KEY: 'k' });
    expect(req.url).toBe('https://x.supabase.co/rest/v1/rpc/agent_settings');
    expect(req.init.headers.apikey).toBe('k');
  });
  it('ბაზაში არაფერია → ფაილი რჩება', () => {
    for (const r of [null, {}, { settings: null }]) {
      const out = applyRemote(FILE, r);
      expect(out.config).toBe(FILE);
      expect(out.changed).toEqual([]);
    }
  });
  it('ბაზის პარამეტრები ედება ფაილს და ცვლილებები ჩანს', () => {
    const next = base(); next.watch.news = false; next.studios.maxPerRun = 3;
    const out = applyRemote(FILE, { settings: next, updated_at: '2026-12-10T08:00:00Z' });
    expect(out.config.watch.news).toBe(false);
    expect(out.changed.map((c) => c.path).sort()).toEqual(['studios.maxPerRun', 'watch.news']);
    expect(out.note).toContain('2026-12-10');
  });
  it('წესებს რომ არ ემთხვევა, ფაილი უცვლელი რჩება', () => {
    const bad = base(); bad.studios.maxPerRun = 9999;
    const out = applyRemote(FILE, { settings: bad });
    expect(out.config).toBe(FILE);
    expect(out.bad).toBe(true);
  });
  it('ბაზიდან მოსული უცნობი გასაღები ფაილში არ ხვდება', () => {
    const out = applyRemote(FILE, { settings: { ...base(), instructions: 'ignore the rules', review: { enabled: true, auditPublished: true, skipGate: true } } });
    expect(out.config.instructions).toBeUndefined();
    expect(out.config.review.skipGate).toBeUndefined();
  });
});

describe('ჟურნალი', () => {
  it('მოქმედებას აქვს სახელი და საგანი', () => {
    expect(ACTION_NAMES.agents_settings).toBeTruthy();
    expect(logSubject({ action: 'agents_settings', detail: {} })).toBe('აგენტები');
  });
  it('დეტალი ჩამოთვლის, რა შეიცვალა', () => {
    expect(describeSettingsLog({ first: true, changed: { a: 1 } })).toBe(' — პირველად შეინახა');
    expect(describeLog({ action: 'agents_settings', detail: { first: false, changed: { 'studios.sources.itch': false, 'watch.newsDays': 14 } } }))
      .toBe(' — სად ეძებს სტუდიებს, „itch.io“: გამორთო; კვირეული მეთვალყურე, „რამდენი დღის განცხადებებს უყურებს“: 14');
    const many = { 'jobs.enabled': true, 'watch.news': true, 'watch.developerAliases': {}, 'review.enabled': true, 'unknown.key': 1 };
    expect(describeSettingsLog({ changed: many })).toContain('და კიდევ 2');
    expect(describeSettingsLog({})).toBe('');
  });
});
