// აგენტების პარამეტრები ბაზაში: ვინ კითხულობს, ვინ ცვლის, რა გადის შემოწმებას და რა იწერება ჟურნალში.
import fs from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';
import { SPEC, clean } from '../../src/lib/agent-settings.js';

let t, alice, mod, admin;
const call = async (user, fn, params = []) => (await t.as(user, `select public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params)).rows[0].r;
const save = (settings, by = admin) => call(by, 'set_agent_settings', [JSON.stringify(settings)]);
const log = async () => (await t.admin(`select actor_id, detail from public.mod_log where action = 'agents_settings' order by id`)).rows;
const FILE = JSON.parse(fs.readFileSync(new URL('../../agents/config.json', import.meta.url), 'utf8'));
const good = (over = () => {}) => { const s = structuredClone(clean(FILE).settings); over(s); return s; };

beforeEach(async () => {
  t = await createDb();
  [alice, mod, admin] = await Promise.all([t.signUp(), t.signUp(), t.signUp()]);
  await t.admin(`update public.profiles set username = 'admin_one', display_name = 'ადმინი ერთი' where id = $1`, [admin]);
  await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  await t.admin(`update public.profiles set role = 'admin' where id = $1`, [admin]);
});

describe('სია იგივეა კოდში და ბაზაში', () => {
  it('ბილიკები, ტიპები და ზღვრები ემთხვევა src/lib/agent-settings.js-ს', async () => {
    const { rows } = await t.admin('select array_to_string(path, \'.\') as path, kind, lo, hi from public.agent_settings_spec()');
    const fromDb = rows.map((r) => (r.kind === 'b' ? `${r.path} b` : `${r.path} i ${r.lo} ${r.hi}`)).sort();
    const fromJs = SPEC.map((f) => (f.kind === 'b' ? `${f.path} b` : `${f.path} i ${f.lo} ${f.hi}`)).sort();
    expect(fromDb).toEqual(fromJs);
  });

  it('რეპოს agents/config.json ორივე შემოწმებას გადის', async () => {
    expect(clean(FILE).error).toBeUndefined();
    expect(await save(good())).toEqual(clean(FILE).settings);
  });
});

describe('უფლებები', () => {
  it('ცხრილს პირდაპირ ვერავინ კითხულობს და ვერ წერს', async () => {
    await save(good());
    for (const who of [null, alice, mod, admin]) {
      await expect(t.as(who, 'select * from public.agent_settings')).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `update public.agent_settings set settings = '{}'`)).rejects.toThrow(/permission denied/);
    }
  });

  it('ინახავს მხოლოდ ადმინი: სტუმარი, წევრი და მოდერატორი ვერა', async () => {
    await expect(save(good(), null)).rejects.toThrow(/permission denied|forbidden/);
    await expect(save(good(), alice)).rejects.toThrow(/forbidden/);
    await expect(save(good(), mod)).rejects.toThrow(/forbidden/);
    expect(await call(null, 'agent_settings')).toBeNull();
    await save(good());
    expect((await call(null, 'agent_settings')).settings.studios.enabled).toBe(true);
  });

  it('აგენტი საჯარო გასაღებით კითხულობს; ვინ შეცვალა, ხედავს მხოლოდ ადმინი', async () => {
    await save(good((s) => { s.jobs.enabled = false; }));
    const pub = await call(null, 'agent_settings');
    expect(pub.settings.jobs.enabled).toBe(false);
    expect(Object.keys(pub).sort()).toEqual(['settings', 'updated_at']);
    expect((await call(admin, 'agent_settings_info')).updated_by).toBe('ადმინი ერთი');
    await expect(call(mod, 'agent_settings_info')).rejects.toThrow(/forbidden/);
    await expect(call(null, 'agent_settings_info')).rejects.toThrow(/permission denied|forbidden/);
  });

  it('შემოწმების შიდა ფუნქციებს გვერდიდან ვერავინ იძახებს', async () => {
    await expect(call(admin, 'agent_settings_clean', ['{}'])).rejects.toThrow(/permission denied/);
    await expect(t.as(admin, 'select * from public.agent_settings_spec()')).rejects.toThrow(/permission denied/);
  });
});

describe('შემოწმება', () => {
  it.each([
    ['ობიექტი არ არის', () => []],
    ['პარამეტრი აკლია', (s) => { delete s.jobs.maxPerRun; return s; }],
    ['ჩამრთველი ტექსტია', (s) => { s.studios.enabled = 'true'; return s; }],
    ['რიცხვი ტექსტია', (s) => { s.studios.maxPerRun = '8'; return s; }],
    ['რიცხვი წილადია', (s) => { s.studios.maxPerRun = 2.5; return s; }],
    ['რიცხვი ზღვარს ქვემოთაა', (s) => { s.jobs.recheckDays = 1; return s; }],
    ['რიცხვი ზღვარს ზემოთაა', (s) => { s.studios.maxPerRun = 500; return s; }],
    ['სახელების სია ობიექტი არ არის', (s) => { s.watch.developerAliases = ['x']; return s; }],
    ['სტუდიის მისამართი არასწორია', (s) => { s.watch.developerAliases = { 'Abelix Games': ['A'] }; return s; }],
    ['სახელები მასივი არ არის', (s) => { s.watch.developerAliases = { abelix: 'A' }; return s; }],
    ['სახელების სია ცარიელია', (s) => { s.watch.developerAliases = { abelix: [] }; return s; }],
    ['სახელი ძალიან გრძელია', (s) => { s.watch.developerAliases = { abelix: ['x'.repeat(61)] }; return s; }],
    ['სახელში კოდია', (s) => { s.watch.developerAliases = { abelix: ['<script>'] }; return s; }],
    ['ძალიან ბევრი სახელი', (s) => { s.watch.developerAliases = { abelix: Array.from({ length: 11 }, (_, n) => `n${n}`) }; return s; }],
  ])('არ ინახავს: %s', async (_, make) => {
    await expect(save(make(good()))).rejects.toThrow(/bad settings/);
    expect(await call(null, 'agent_settings')).toBeNull();
  });

  it('უცნობი გასაღები იკარგება: მტკიცებულების წესებს აქედან ვერ შეცვლი', async () => {
    const res = await save(good((s) => { s.review.skipGate = true; s.studios.minSources = 1; s.evil = { a: 1 }; }));
    expect(res.review).toEqual({ enabled: true, auditPublished: true });
    expect(res.studios.minSources).toBeUndefined();
    expect(res.evil).toBeUndefined();
    expect((await call(null, 'agent_settings')).settings).toEqual(res);
  });

  it('სახელებს აშორებს ზედმეტ ჰარებს', async () => {
    const res = await save(good((s) => { s.watch.developerAliases = { 'abelix-games': ['  Giorgi Abelashvili ', 'Elene Abelashvili'] }; }));
    expect(res.watch.developerAliases).toEqual({ 'abelix-games': ['Giorgi Abelashvili', 'Elene Abelashvili'] });
  });
});

describe('ჟურნალი', () => {
  it('პირველი შენახვა და ყოველი ცვლილება იწერება; უცვლელი შენახვა არა', async () => {
    await save(good());
    await save(good());
    await save(good((s) => { s.studios.sources.itch = false; s.watch.newsDays = 14; }));
    const rows = await log();
    expect(rows).toHaveLength(2);
    expect(rows[0].actor_id).toBe(admin);
    expect(rows[0].detail.first).toBe(true);
    expect(rows[1].detail).toEqual({ first: false, changed: { 'studios.sources.itch': false, 'watch.newsDays': 14 } });
  });

  it('სახელების ცვლილებაც იწერება', async () => {
    await save(good());
    await save(good((s) => { s.watch.developerAliases = { 'happy-bat-games': ['DIG Games'] }; }));
    expect((await log())[1].detail.changed).toEqual({ 'watch.developerAliases': { 'happy-bat-games': ['DIG Games'] } });
  });
});
