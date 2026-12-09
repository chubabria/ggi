// დეველოპერის კაბინეტის ლოგიკა: ფორმის შემოწმება, სიების დალაგება, წარწერები და შეთანხმება ბაზასთან.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { CLAIM_STATUS, NOTE, REASON, FAIL, claimArgs, claimAnswer, explain, ownedGames, claimable, testsOf, catalogMap, claimGroups, reasonArg } from '../../src/lib/dev.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const read = (rel) => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const SQL = read('supabase/migrations/014_developers.sql');
const NOW = Date.parse('2026-12-08T12:00:00Z');
const GOOD = 'დამფუძნებელი ვარ; მოგწერთ სტუდიის მეილიდან.';

describe('სტუდიის მოთხოვნის ფორმა', () => {
  it('სწორი ფორმა ბაზის არგუმენტებად იქცევა, ზედმეტი ჰარების გარეშე', () => {
    expect(claimArgs({ studio: ' anti-gaming ', note: `  ${GOOD}  ` })).toEqual({ args: { p_studio: 'anti-gaming', p_note: GOOD } });
  });

  it('სტუდია არჩეული უნდა იყოს და სახელი სწორი', () => {
    for (const studio of ['', ' ', undefined, null, 'Bad Slug', 'a'.repeat(81), '<b>']) expect(claimArgs({ studio, note: GOOD }).error, String(studio)).toBe('აირჩიე სტუდია.');
    for (const f of [null, undefined, {}]) expect(claimArgs(f).error).toBe('აირჩიე სტუდია.');
  });

  it('ახსნის სიგრძე ისე ითვლება, როგორც ბაზაში: სიმბოლოებით და არა ბაიტებით', () => {
    expect(claimArgs({ studio: 'abelix', note: 'ა'.repeat(NOTE[0] - 1) }).error).toContain(`მინიმუმ ${NOTE[0]}`);
    expect(claimArgs({ studio: 'abelix', note: 'ა'.repeat(NOTE[0]) }).args).toBeTruthy();
    expect(claimArgs({ studio: 'abelix', note: ` ${'ა'.repeat(NOTE[0] - 1)} ` }).error).toBeTruthy(); // ჰარები არ ითვლება
    expect(claimArgs({ studio: 'abelix', note: '🎮'.repeat(NOTE[1]) }).args).toBeTruthy(); // ემოჯი ერთი სიმბოლოა
    expect(claimArgs({ studio: 'abelix', note: 'ა'.repeat(NOTE[1] + 1) }).error).toContain(`მაქსიმუმ ${NOTE[1]}`);
    expect(claimArgs({ studio: 'abelix' }).error).toBeTruthy();
  });

  it('ბაზის პასუხი წევრის ენაზე', () => {
    expect(claimAnswer('ok')).toMatchObject({ ok: true });
    expect(claimAnswer('ok').text).toContain('ადმინი გადაამოწმებს');
    expect(claimAnswer('exists')).toEqual({ ok: false, text: 'ამ სტუდიაზე მოთხოვნა უკვე გაქვს.' });
    for (const odd of [null, undefined, '', 'toString', 'constructor', 5]) expect(claimAnswer(odd)).toEqual({ ok: false, text: FAIL });
  });
});

describe('უარის ან გაუქმების მიზეზი', () => {
  it('სავალდებულოა და ზღვრებშია', () => {
    expect(reasonArg('  სტუდიიდან წავიდა ')).toEqual({ reason: 'სტუდიიდან წავიდა' });
    for (const short of ['', '  ', 'აბ', null, undefined]) expect(reasonArg(short).error).toContain(`${REASON[0]} სიმბოლოდან`);
    expect(reasonArg('ა'.repeat(REASON[1])).reason).toHaveLength(REASON[1]);
    expect(reasonArg('ა'.repeat(REASON[1] + 1)).error).toContain(`მაქსიმუმ ${REASON[1]}`);
  });
});

describe('რას მართავს დეველოპერი', () => {
  const claims = [
    { id: 1, studio_slug: 'anti-gaming', status: 'approved', games: ['hellven', 'sunrise'] },
    { id: 2, studio_slug: 'abelix', status: 'pending', games: [] },
    { id: 3, studio_slug: 'old-studio', status: 'revoked', games: ['leaked'] },
    { id: 4, studio_slug: 'partner', status: 'approved', games: ['sunrise', 'co-op', 'Bad Slug', 7] },
    { id: 5, studio_slug: 'broken', status: 'approved', games: null },
  ];

  it('თამაშები მხოლოდ დამტკიცებული სტუდიებიდან, გამეორებისა და ნაგვის გარეშე', () => {
    expect(ownedGames(claims)).toEqual([
      { game: 'hellven', studio: 'anti-gaming' }, { game: 'sunrise', studio: 'anti-gaming' }, { game: 'co-op', studio: 'partner' },
    ]);
    for (const odd of [null, undefined, 'x', {}, [null, 5, {}]]) expect(ownedGames(odd)).toEqual([]);
  });

  it('ახალი მოთხოვნა შეიძლება მხოლოდ იმ სტუდიაზე, რომელზეც ცოცხალი მოთხოვნა არ არის', () => {
    const studios = ['anti-gaming', 'abelix', 'old-studio', 'free'].map((slug) => ({ slug, name: slug }));
    expect(claimable(studios, claims).map((s) => s.slug)).toEqual(['old-studio', 'free']); // გაუქმებულზე თავიდან შეიძლება
    expect(claimable(studios, null)).toEqual(studios);
    expect(claimable(null, claims)).toEqual([]);
  });

  it('თამაშის ტესტები: ერთი ღია და დახურულები ახლიდან ძველისკენ; ვადაგასული დახურულად ითვლება', () => {
    const tests = [
      { id: 'a', game_slug: 'hellven', status: 'closed', closed_at: '2026-10-01T10:00:00Z', created_at: '2026-09-01T10:00:00Z' },
      { id: 'b', game_slug: 'hellven', status: 'open', closes_at: null, created_at: '2026-12-01T10:00:00Z' },
      { id: 'c', game_slug: 'hellven', status: 'closed', closed_at: '2026-11-20T10:00:00Z', created_at: '2026-11-01T10:00:00Z' },
      { id: 'd', game_slug: 'sunrise', status: 'open', closes_at: '2026-12-01T00:00:00Z', created_at: '2026-11-25T10:00:00Z' },
      null,
    ];
    const hellven = testsOf(tests, 'hellven', NOW);
    expect(hellven.open.id).toBe('b');
    expect(hellven.past.map((t) => t.id)).toEqual(['c', 'a']);
    const sunrise = testsOf(tests, 'sunrise', NOW);
    expect(sunrise.open).toBeNull();
    expect(sunrise.past.map((t) => t.id)).toEqual(['d']);
    expect(testsOf(tests, 'unknown', NOW)).toEqual({ open: null, past: [] });
    expect(testsOf(null, 'hellven', NOW)).toEqual({ open: null, past: [] });
  });
});

describe('ადმინის მხარე', () => {
  it('კატალოგის სია: მხოლოდ თამაშები სწორი სახელითა და სტუდიით', () => {
    expect(catalogMap([
      { slug: 'hellven', name: 'Hellven', studio: 'anti-gaming' }, { slug: 'no-studio', name: 'X' }, { slug: 'bad', studio: 'Bad Studio' },
      { slug: 'Bad Game', studio: 'abelix' }, { slug: 'drift', studio: 'abelix' }, null,
    ])).toEqual({ hellven: 'anti-gaming', drift: 'abelix' });
    expect(catalogMap(null)).toEqual({});
  });

  it('ნამდვილი კატალოგიდან ყველა თამაში ხვდება სიაში: ყველას აქვს სტუდია, რომელიც არსებობს', () => {
    const dir = (name) => fs.readdirSync(new URL(`../../src/content/${name}/`, import.meta.url)).filter((f) => f.endsWith('.md'));
    const studios = new Set(dir('studios').map((f) => f.replace(/\.md$/, '')));
    const games = dir('games').map((f) => ({ slug: f.replace(/\.md$/, ''), studio: read(`src/content/games/${f}`).match(/^studio:\s*"?([^"\r\n]+)"?\s*$/m)?.[1] }));
    const map = catalogMap(games);
    expect(Object.keys(map).sort()).toEqual(games.map((g) => g.slug).sort());
    for (const [game, studio] of Object.entries(map)) expect(studios.has(studio), `${game} → ${studio}`).toBe(true);
  });

  it('მოთხოვნები სამ ჯგუფად', () => {
    const list = ['pending', 'approved', 'rejected', 'revoked', 'approved', 'odd'].map((status, id) => ({ id, status }));
    const g = claimGroups(list);
    expect(g.pending.map((c) => c.id)).toEqual([0]);
    expect(g.approved.map((c) => c.id)).toEqual([1, 4]);
    expect(g.closed.map((c) => c.id)).toEqual([2, 3]);
    expect(claimGroups(null)).toEqual({ pending: [], approved: [], closed: [] });
  });
});

describe('შეთანხმება ბაზასთან', () => {
  it('ზღვრები იგივეა, რაც მიგრაციაში', () => {
    expect(SQL).toContain(`char_length(btrim(note)) between ${NOTE[0]} and ${NOTE[1]}`);
    expect(SQL).toContain(`char_length(btrim(p_note)) not between ${NOTE[0]} and ${NOTE[1]}`);
    expect(SQL).toContain(`char_length(reason) <= ${REASON[1]}`);
    expect(SQL).toContain(`char_length(why) > ${REASON[1]}`);
    expect(SQL).toContain(`char_length(why) < ${REASON[0]}`);
  });

  it('მდგომარეობები იგივეა და ყველას აქვს სახელი', () => {
    const inSql = SQL.match(/check \(status in \(([^)]+)\)\)/)[1].replace(/'/g, '').split(', ');
    expect(Object.keys(CLAIM_STATUS).sort()).toEqual([...inSql].sort());
    for (const name of Object.values(CLAIM_STATUS)) expect(name).toMatch(/[ა-ჰ]/);
  });

  it('ბაზის ყველა უარს გასაგები ტექსტი აქვს: კაბინეტში და გუნდის გვერდზე', () => {
    const raised = [...new Set([...SQL.matchAll(/raise exception '([a-z ]+)'/g)].map((m) => m[1]))];
    expect(raised.length).toBeGreaterThan(10);
    const adminOnly = ['bad catalog', 'bad decision'];
    for (const code of raised.filter((c) => !adminOnly.includes(c))) expect(explain({ message: code }), code).not.toBe(FAIL);
    const admin = read('src/pages/admin.astro');
    for (const code of ['forbidden', 'not yourself', 'reason required', 'bad decision', 'already decided', 'bad catalog', 'not found']) {
      expect(admin.includes(`'${code}': '`) || admin.includes(`${code}: '`), code).toBe(true);
    }
    expect(explain({ message: 'new row violates something' })).toBe(FAIL);
    for (const odd of [null, undefined, {}, 'forbidden']) expect(explain(odd)).toBe(FAIL);
    expect(explain({ message: 'P0001: forbidden' })).toContain('უფლება არ გაქვს');
  });

  it('ბაზის ყველა ჩანაწერს ჟურნალში აქვს სახელი და აღწერა', () => {
    const logged = new Set([...SQL.matchAll(/'(catalog_sync|playtest_[a-z]+)'/g)].map((m) => m[1]));
    for (const verdict of ['approve', 'reject', 'revoke']) { expect(SQL).toContain(`'${verdict}'`); logged.add(`studio_${verdict}`); }
    expect([...logged].sort()).toEqual(['catalog_sync', 'playtest_close', 'playtest_edit', 'playtest_open', 'studio_approve', 'studio_reject', 'studio_revoke']);
    for (const a of logged) expect(ACTION_NAMES[a], a).toMatch(/[ა-ჰ]/);

    const studios = { 'anti-gaming': 'Anti-Gaming Studio' };
    for (const a of ['studio_approve', 'studio_reject', 'studio_revoke']) expect(logSubject({ action: a, detail: { studio: 'anti-gaming' } })).toBeNull(); // ჩანაწერი წევრზეა
    expect(describeLog({ action: 'studio_approve', detail: { studio: 'anti-gaming' } }, { studios })).toBe(' — Anti-Gaming Studio');
    expect(describeLog({ action: 'studio_reject', detail: { studio: 'anti-gaming', reason: 'ვერ დადასტურდა' } }, { studios })).toBe(' — Anti-Gaming Studio — მიზეზი: ვერ დადასტურდა');
    expect(describeLog({ action: 'studio_revoke', detail: { studio: 'gone', reason: 'წავიდა' } }, { studios })).toBe(' — gone — მიზეზი: წავიდა');
    expect(describeLog({ action: 'studio_revoke', detail: { studio: 'toString' } }, { studios })).toBe(' — toString');
    expect(describeLog({ action: 'studio_approve', detail: {} })).toBe('');
    expect(logSubject({ action: 'catalog_sync', detail: { changed: 3 } })).toBe('თამაშების სია');
    expect(describeLog({ action: 'catalog_sync', detail: { changed: 3, games: 111 } })).toBe(' — 3 ცვლილება');
    // ტესტი დეველოპერმა მართა თუ გუნდმა, ჟურნალში ჩანს.
    expect(describeLog({ action: 'playtest_open', detail: { game: 'hellven', by: 'dev' } })).toBe(' — თამაშის დეველოპერი');
    expect(describeLog({ action: 'playtest_close', detail: { game: 'hellven' } })).toBe('');
  });

  it('ფუნქციები, რომლებსაც გვერდები იძახებენ, მიგრაციაში არსებობს და სტუმრისთვის დაკეტილია', () => {
    const pages = read('src/pages/dev.astro') + read('src/pages/admin.astro');
    for (const fn of ['claim_studio', 'withdraw_studio_claim', 'my_studios', 'dev_playtests', 'dev_reports', 'sync_catalog', 'staff_studio_claims', 'decide_studio_claim']) {
      expect(pages, fn).toContain(`rpc('${fn}'`);
      expect(SQL, fn).toMatch(new RegExp(`create function public\\.${fn}\\(`));
      expect(SQL, fn).toMatch(new RegExp(`revoke execute on function public\\.${fn}\\([^)]*\\) from public, anon;`));
      expect(SQL, fn).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to authenticated;`));
    }
    expect(SQL).toContain('revoke execute on function public.owns_game(text) from public, anon, authenticated;');
    // არგუმენტების სახელები იგივეა, რასაც გვერდი აგზავნის.
    expect(SQL).toContain('create function public.claim_studio(p_studio text, p_note text)');
    expect(SQL).toContain('create function public.decide_studio_claim(cid uuid, verdict text, p_reason text');
    expect(SQL).toContain('create function public.sync_catalog(p_map jsonb)');
    expect(SQL).toContain('create function public.dev_reports(pid uuid)');
  });

  it('ტესტის ფუნქციების ხელმოწერა 007-დან არ შეცვლილა (create or replace უფლებებს ინარჩუნებს)', () => {
    const old = read('supabase/migrations/007_playtests.sql');
    for (const fn of ['open_playtest', 'edit_playtest', 'close_playtest']) {
      const sig = (sql, kw) => sql.match(new RegExp(`${kw} public\\.${fn}\\(([^)]*)\\)\\s*returns (\\w+)`)).slice(1).join(' → ');
      expect(sig(SQL, 'create or replace function'), fn).toBe(sig(old, 'create function'));
    }
  });
});
