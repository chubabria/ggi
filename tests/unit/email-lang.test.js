// ეტაპი 5A: მეილები წევრის ენაზე. სტუდიის სიახლეები (notify.mjs), დეველოპერის შეტყობინებები (publisher-digest.mjs),
// Supabase-ის შესვლის მეილების შაბლონები (supabase/templates) და წევრის ენის წესები (src/lib/member-lang.js).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { snapshot, diff, plan, sampleEmail, composeEmail, langUrl, unsubscribeUrl, mailLang } from '../../scripts/lib/notify.mjs';
import { planNotices, composeNotice, composeDigest } from '../../scripts/lib/publisher-digest.mjs';
import { signUpData, adoptLang, FRESH_MS, saveMemberLang, adoptPageLang } from '../../src/lib/member-lang.js';

const KA = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;
const T1 = '11111111-1111-4111-8111-111111111111';
const T2 = '22222222-2222-4222-8222-222222222222';

// ახალი თამაში, ვაკანსია და ვიდეო ერთ სტუდიაზე (ლათინური სახელებით, რომ ინგლისურ მეილში ქართული საერთოდ არ ჩანდეს).
function news(site) {
  const base = { studios: [{ slug: 'anti', name: 'Anti-Gaming Studio', videos: [] }], games: [], jobs: [] };
  const { next } = diff(null, snapshot(base, site));
  const more = {
    studios: [{ slug: 'anti', name: 'Anti-Gaming Studio', videos: [{ kind: 'review', title: 'Hellven review', url: 'https://youtu.be/r' }] }],
    games: [{ slug: 'they', name: 'They', studio: 'anti' }],
    jobs: [{ id: 'j1', studio: 'anti', title: 'Unity Developer', url: 'https://anti.example/jobs/1' }],
  };
  return diff(next, snapshot(more, site)).news;
}

describe('სტუდიის სიახლეების მეილი წევრის ენაზე', () => {
  const SITE = 'https://ggi.ge';
  const subs = [
    { studio_slug: 'anti', email: 'ka@example.test', token: T1, lang: 'ka' },
    { studio_slug: 'anti', email: 'en@example.test', token: T2, lang: 'en' },
  ];

  it('ინგლისური: სათაური, ტექსტი, ბმულები /en/-ზე, გაუქმება /en/unsubscribe/-ზე, <html lang="en">, ქართული ასო არ არის', () => {
    const en = plan(news(SITE), subs, SITE).find((m) => m.to === 'en@example.test');
    expect(en.lang).toBe('en');
    expect(en.subject).toBe('Anti-Gaming Studio: 3 updates');
    expect(en.unsubscribeUrl).toBe(`https://ggi.ge/en/unsubscribe/?t=${T2}`);
    expect(en.html).toMatch(/^<!doctype html><html lang="en">/);
    for (const body of [en.text, en.html]) {
      expect(body).not.toMatch(KA);
      expect(body).toContain('https://ggi.ge/en/games/they/');
      expect(body).toContain('https://ggi.ge/en/studios/anti/');
      expect(body).toContain('https://anti.example/jobs/1'); // გარე ბმული უცვლელია
      expect(body).toContain('https://youtu.be/r');
      expect(body).toContain(en.unsubscribeUrl);
      expect(body).toContain('Unsubscribe');
      expect(body).toContain('subscribed to this studio’s news');
    }
    expect(en.text).toContain('• New game: They');
    expect(en.text).toContain('• New job: Unity Developer');
    expect(en.text).toContain('• New video review: Hellven review');
    expect(en.html).toContain('>Studio page</a>');
    expect(en.html).not.toContain('https://ggi.ge/games/');
  });

  it('ქართული: იგივე მეილი, რაც აქამდე (ბმულები წინსართის გარეშე)', () => {
    const ka = plan(news(SITE), subs, SITE).find((m) => m.to === 'ka@example.test');
    expect(ka.lang).toBe('ka');
    expect(ka.subject).toBe('Anti-Gaming Studio: 3 სიახლე');
    expect(ka.unsubscribeUrl).toBe(`https://ggi.ge/unsubscribe/?t=${T1}`);
    expect(ka.html).toMatch(/^<!doctype html><html lang="ka">/);
    expect(ka.text).toContain('Anti-Gaming Studio — სიახლეები GGI-ზე');
    expect(ka.text).toContain('• ახალი თამაში: They\n  https://ggi.ge/games/they/');
    expect(ka.html).toContain('გამოწერის გაუქმება');
    expect(ka.html).not.toContain('/en/');
  });

  it('ერთი სიახლე: სათაურში რა არის; ინგლისურში მრავლობითის ფორმა', () => {
    const studio = { name: 'Storm', url: 'https://ggi.ge/en/studios/storm/', items: [{ key: 'game:x', type: 'game', title: 'X', url: 'https://ggi.ge/en/games/x/' }] };
    expect(composeEmail(studio, 'u', 'en').subject).toBe('Storm: New game — X');
    expect(composeEmail(studio, 'u', 'ka').subject).toBe('Storm: ახალი თამაში — X');
    expect(composeEmail({ ...studio, items: [studio.items[0], { ...studio.items[0], key: 'game:y' }] }, 'u', 'en').subject).toBe('Storm: 2 updates');
  });

  it('ენა უცნობი ან არ მოდის (ბაზა 024-მდე): ქართული', () => {
    expect(mailLang(undefined)).toBe('ka');
    expect(mailLang('ru')).toBe('ka');
    const [m] = plan(news(SITE), [{ studio_slug: 'anti', email: 'a@example.test', token: T1 }], SITE);
    expect(m.lang).toBe('ka');
    expect(m.unsubscribeUrl).toBe(`https://ggi.ge/unsubscribe/?t=${T1}`);
  });

  it('საიტი ქვე-მისამართზე (/ggi): /en/ base-ის შემდეგ ჩაჯდება', () => {
    const site = 'https://chubabria.github.io/ggi';
    const [en] = plan(news(site), [subs[1]], site);
    expect(en.html).toContain('https://chubabria.github.io/ggi/en/games/they/');
    expect(en.unsubscribeUrl).toBe(`https://chubabria.github.io/ggi/en/unsubscribe/?t=${T2}`);
    expect(langUrl('https://elsewhere.example/ggi/games/x/', site, 'en')).toBe('https://elsewhere.example/ggi/games/x/');
    expect(unsubscribeUrl(`${site}/`, T1, 'ka')).toBe(`${site}/unsubscribe/?t=${T1}`);
  });

  it('საცდელი მეილი ინგლისურად: [test], /en/ ბმულები, ნულოვანი გასაღები', () => {
    const snap = snapshot({ studios: [{ slug: 'anti', name: 'Anti-Gaming Studio' }], games: [{ slug: 'they', name: 'They', studio: 'anti' }] }, SITE);
    const m = sampleEmail(snap, SITE, 'en');
    expect(m.subject).toBe('[test] Anti-Gaming Studio: New game — They');
    expect(m.unsubscribeUrl).toBe('https://ggi.ge/en/unsubscribe/?t=00000000-0000-4000-8000-000000000000');
    expect(m.html).toContain('https://ggi.ge/en/games/they/');
    expect(m.html).not.toMatch(KA);
    expect(sampleEmail(snap, SITE).subject.startsWith('[საცდელი] ')).toBe(true);
  });
});

describe('დეველოპერის შეტყობინება წევრის ენაზე', () => {
  const SITE = 'https://ggi.ge/';
  const N = (id, kind, data, lang, email = 'dev@studio.example') => ({ id, email, kind, data, lang, created_at: '2026-12-11T10:00:00Z' });
  const GAMES = { hellven: { name: 'Hellven' } };

  it('ინგლისური: სათაური ლექსიკონიდან, ბმული /en/dev/-ზე, <html lang="en">, ქართული ასო არ არის', () => {
    const [m] = planNotices([N(1, 'pitch_answer', { game: 'hellven', publisher: 'Quietfox', answer: 'interested' }, 'en')], { siteUrl: SITE, games: GAMES });
    expect(m.lang).toBe('en');
    expect(m.subject).toBe('GGI: Quietfox is interested in “Hellven”');
    expect(m.html).toMatch(/^<!doctype html><html lang="en">/);
    expect(m.html).toContain('href="https://ggi.ge/en/dev/"');
    expect(m.html).toContain('/// Good news');
    expect(m.html).toContain('See contact details');
    expect(m.text).toContain('Only you can see the publisher’s contact details.');
    for (const body of [m.subject, m.text, m.html]) expect(body).not.toMatch(KA);
  });

  it('ინგლისური, რამდენიმე ამბავი: მრავლობითი; გუნდის შენიშვნა (შიგთავსი) უცვლელია', () => {
    const [m] = planNotices([N(1, 'pitch_approved', { game: 'hellven', count: 1 }, 'en'), N(2, 'pitch_returned', { game: 'hellven', note: 'Add a trailer' }, 'en')], { siteUrl: SITE, games: GAMES });
    expect(m.subject).toBe('GGI: 2 updates on your pitch');
    expect(m.text).toContain('Sent to 1 publisher.');
    expect(m.text).toContain('Team note: Add a trailer');
    expect(m.html).toContain('Open your dashboard');
    expect(m.html).not.toMatch(KA);
  });

  it('ქართული და ენის გარეშე: ქართულად, ბმული /dev/-ზე', () => {
    const [m] = planNotices([N(1, 'pitch_sent', { game: 'hellven', count: 3 })], { siteUrl: SITE, games: GAMES });
    expect(m.lang).toBe('ka');
    expect(m.subject).toBe('GGI: „Hellven“ გაეგზავნა ახალ გამომცემელს');
    expect(m.html).toMatch(/^<!doctype html><html lang="ka">/);
    expect(m.html).toContain('href="https://ggi.ge/dev/"');
    expect(composeNotice([N(1, 'pitch_sent', { game: 'x' }, 'ka'), N(2, 'pitch_sent', { game: 'x' }, 'ka')], { siteUrl: SITE }).subject).toBe('GGI: 2 ახალი ამბავი შენს pitch-ზე');
  });

  it('გამომცემლის კაბინეტის ბმული ინგლისურ მეილში /en/-ზეა', () => {
    const TOK = 'a'.repeat(64);
    const pub = { lang: 'en', has_owner: true, manage_token: 'b'.repeat(64) };
    const m = composeDigest(pub, [{ game: 'hellven', genres: [], platforms: [], stage: 'demo', needs: [], token: TOK }], { siteUrl: SITE, games: GAMES });
    expect(m.html).toContain('https://ggi.ge/en/publishers/cabinet/');
    expect(m.html).not.toContain('https://ggi.ge/publishers/cabinet/');
  });
});

// Supabase-ის შაბლონი: {{/* … */}} კომენტარი, {{ $en := … }}, {{ if $en }}…{{ else }}…{{ end }} და ცვლადები. ამ ფაილებში
// მხოლოდ ეს ფორმებია, ამიტომ პატარა „რენდერი“ საკმარისია; .Data.lang-ის შემოწმებას თვითონ Supabase (Go) აკეთებს.
function render(tpl, en, vars) {
  let s = tpl.replace(/\{\{\/\*[\s\S]*?\*\/\}\}/g, '').replace(/\{\{ \$en := [^}]*\}\}/, '');
  s = s.replace(/\{\{ if \$en \}\}([\s\S]*?)\{\{ else \}\}([\s\S]*?)\{\{ end \}\}/g, (m, a, b) => (en ? a : b));
  s = s.replace(/\{\{ \.(\w+) \}\}/g, (m, k) => vars[k] ?? m);
  return s;
}

describe('Supabase-ის შესვლის მეილები (supabase/templates)', () => {
  const vars = { ConfirmationURL: 'https://db.example/auth/v1/verify?token=t&type=magiclink', Email: 'old@example.test', NewEmail: 'new@example.test' };
  const files = ['magic-link', 'confirm-signup', 'change-email'];

  it.each(files)('%s: ენა .Data.lang-იდან, ორივე ვერსიაში ბმული; ინგლისურში ქართული ასო არ არის', (name) => {
    const tpl = fs.readFileSync(new URL(`../../supabase/templates/${name}.html`, import.meta.url), 'utf8');
    // ენის პირობა უსაფრთხოა ძველ ანგარიშზეც (lang საერთოდ არ აქვს): eq მხოლოდ მაშინ, როცა lang არსებობს.
    expect(tpl).toContain('{{ $en := and .Data.lang (eq .Data.lang "en") }}');
    expect(tpl).toMatch(/Subject:\r?\n\s+\{\{ if and \.Data\.lang \(eq \.Data\.lang "en"\) \}\}[^{]+\{\{ else \}\}[^{]+\{\{ end \}\}/);
    const en = render(tpl, true, vars);
    const ka = render(tpl, false, vars);
    expect(en).not.toContain('{{');
    expect(ka).not.toContain('{{');
    expect(en).toMatch(/^<!doctype html>\r?\n<html lang="en">/);
    expect(ka).toMatch(/^<!doctype html>\r?\n<html lang="ka">/);
    expect(en).not.toMatch(KA);
    expect(ka).toMatch(KA);
    for (const body of [en, ka]) {
      expect(body).toContain(`href="${vars.ConfirmationURL}"`);
      expect(body).toContain('background:#0D0E12'); // საიტის მეილების მუქი სტილი
    }
    if (name === 'change-email') for (const body of [en, ka]) expect(body).toContain('new@example.test');
  });
});

describe('წევრის ენა (src/lib/member-lang.js)', () => {
  const NOW = Date.parse('2026-12-17T10:00:00Z');
  const user = (over = {}) => ({ id: 'u', created_at: new Date(NOW - 60 * 1000).toISOString(), user_metadata: {}, ...over });

  it('რეგისტრაციის მონაცემი: გვერდის ენა, უცნობზე ქართული', () => {
    expect(signUpData('en')).toEqual({ lang: 'en' });
    expect(signUpData('ka')).toEqual({ lang: 'ka' });
    expect(signUpData('xx')).toEqual({ lang: 'ka' });
  });

  it('ენას იღებს მხოლოდ ახალი ანგარიში ინგლისურ გვერდზე, რომელსაც ენა ჯერ არ აქვს', () => {
    expect(adoptLang(user(), 'en', NOW)).toBe('en');
    expect(adoptLang(user(), 'ka', NOW)).toBeNull();
    expect(adoptLang(user({ user_metadata: { lang: 'ka' } }), 'en', NOW)).toBeNull();
    expect(adoptLang(user({ created_at: new Date(NOW - FRESH_MS - 1000).toISOString() }), 'en', NOW)).toBeNull();
    expect(adoptLang(user({ created_at: 'nonsense' }), 'en', NOW)).toBeNull();
    expect(adoptLang(null, 'en', NOW)).toBeNull();
  });

  it('შენახვა: ჯერ ბაზა, მერე auth; ბაზის შეცდომაზე auth არ იცვლება', async () => {
    const log = [];
    const fake = (dbError = null) => ({
      rpc: async (fn, args) => { log.push([fn, args]); return { error: dbError }; },
      auth: { updateUser: async (a) => { log.push(['updateUser', a]); return { error: null }; } },
    });
    expect(await saveMemberLang(fake(), 'en')).toEqual({ error: null });
    expect(log).toEqual([['set_my_lang', { p_lang: 'en' }], ['updateUser', { data: { lang: 'en' } }]]);
    log.length = 0;
    expect((await saveMemberLang(fake({ message: 'x' }), 'en')).error).toBeTruthy();
    expect(log).toEqual([['set_my_lang', { p_lang: 'en' }]]);
    log.length = 0;
    expect((await saveMemberLang(fake(), 'ru')).error).toBeTruthy();
    expect(log).toEqual([]);
    expect(await adoptPageLang(fake(), user(), 'en', NOW)).toBe('en');
    expect(await adoptPageLang(fake(), user(), 'ka', NOW)).toBeNull();
  });
});
