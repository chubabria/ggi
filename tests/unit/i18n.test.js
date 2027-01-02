// ორენოვანი საიტის საფუძველი (src/i18n): ლექსიკონები, t(), თარიღი და რიცხვი, მისამართები.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ka from '../../src/i18n/ka.js';
import en from '../../src/i18n/en.js';
import { t, pick, locale, inlineJson, DICTS, LOCALES, LOCALE_META, TRANSLATED, localePath, linkTo, splitPath, hasVersion, formatDate, formatDay, formatNumber, dayParts } from '../../src/i18n/index.js';
import { translate, localized } from '../../src/i18n/core.js';
import { pageT, pageLang } from '../../src/i18n/client.js';
import { genreLabel, GENRE_EN, GENRE_LABELS } from '../../src/lib/genres.js';
import { kaNumber } from '../../src/lib/ka.js';
import { zone, untilLabel, leftLabel, donationView, goalWhen } from '../../src/lib/donation.js';
import { ratingLabel } from '../../src/lib/stats.js';
import { whenLabel, topicLabel } from '../../src/lib/news-view.js';
import { slideView } from '../../src/lib/slides.js';
import { badgeLabel } from '../../src/lib/notify-badge.js';

const GEO = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;
const vars = (v) => [...new Set(JSON.stringify(v).match(/\{\w+\}/g) || [])].sort();
const EN = locale('en');

describe('ლექსიკონები', () => {
  it('ყველა ენას ერთი და იგივე გასაღებები აქვს (აკლდება → ტესტი ვარდება)', () => {
    const keys = Object.keys(ka).sort();
    expect(keys.length).toBeGreaterThan(100);
    for (const lang of LOCALES) {
      expect(Object.keys(DICTS[lang]).sort(), lang).toEqual(keys);
      expect(LOCALE_META[lang], lang).toBeTruthy();
    }
  });
  it('ცვლადები ორივე ენაზე ერთნაირია: თარგმანში {name} არ იკარგება და ახალი არ ჩნდება', () => {
    const bad = Object.keys(ka).filter((k) => {
      const want = vars(ka[k]);
      // მრავლობითის ფორმა რიცხვს ({n}) შეიძლება სიტყვით ამბობდეს („1 game“ ↔ „game“) — ამიტომ {n} არ ითვლება
      const norm = (list) => list.filter((x) => x !== '{n}');
      return JSON.stringify(norm(vars(en[k]))) !== JSON.stringify(norm(want));
    });
    expect(bad).toEqual([]);
  });
  it('ცარიელი ან ქართული ასოებიანი ინგლისური ტექსტი არ არის; მრავლობითს one და other აქვს', () => {
    for (const [k, v] of Object.entries(en)) {
      const forms = typeof v === 'object' ? Object.values(v) : [v];
      if (typeof v === 'object') expect(Object.keys(v), k).toEqual(expect.arrayContaining(['one', 'other']));
      for (const f of forms) {
        expect(typeof f, k).toBe('string');
        expect(f.trim(), k).not.toBe('');
        expect(f, k).not.toMatch(GEO);
      }
    }
  });
  it('ქართულს მრავლობითის ფორმები არ სჭირდება: ყველა მნიშვნელობა ტექსტია', () => {
    for (const [k, v] of Object.entries(ka)) {
      expect(typeof v, k).toBe('string');
      expect(v.trim(), k).not.toBe('');
    }
  });
});

describe('t()', () => {
  it('ტექსტი, ცვლადები და მრავლობითი', () => {
    expect(t('en', 'nav.news')).toBe('News');
    expect(t('ka', 'nav.news')).toBe('სიახლეები');
    expect(t('en', 'chrome.points', { n: 1 })).toBe('1 point');
    expect(t('en', 'chrome.points', { n: 0 })).toBe('0 points');
    expect(t('en', 'chrome.points', { n: 30 })).toBe('30 points');
    expect(t('ka', 'chrome.points', { n: 1 })).toBe('1 ქულა');
    expect(t('ka', 'chrome.points', { n: 30 })).toBe('30 ქულა');
    expect(t('en', 'home.stat.games', { n: 1 })).toBe('game');
    expect(t('en', 'home.stat.games', { n: 123 })).toBe('games');
    expect(t('en', 'site.home', { name: 'GGI' })).toBe('GGI home');
  });
  it('აკლია: გასაღები ჩანს; უცნობი ენა: ქართული; უცნობი ცვლადი ხელუხლებელია', () => {
    expect(t('en', 'no.such.key')).toBe('no.such.key');
    expect(t('xx', 'nav.news')).toBe('სიახლეები');
    expect(translate({ a: 'Hi {name} {x}' }, 'en', 'a', { name: 'Ana' })).toBe('Hi Ana {x}');
    expect(translate({ a: 'Hi' }, 'en', 'toString')).toBe('toString'); // პროტოტიპის სახელი გასაღებად არ ითვლება
  });
  it('pick: მხოლოდ საჭირო ნაწილი; inlineJson </script>-ს ვერ დახურავს', () => {
    const part = pick('en', ['slider.', 'chrome.team']);
    expect(Object.keys(part).every((k) => k.startsWith('slider.') || k === 'chrome.team')).toBe(true);
    expect(part['slider.next']).toBe('Next slide');
    expect(inlineJson({ a: '</script><!--' })).not.toMatch(/<|>/);
    expect(JSON.parse(inlineJson({ a: '</script>&' }))).toEqual({ a: '</script>&' });
  });
  it('ბრაუზერი: ტექსტი მხოლოდ გვერდში ჩადებული ბლოკიდან', () => {
    const blocks = [{ textContent: JSON.stringify({ 'slider.next': 'Next slide', 'chrome.points': { one: '{n} point', other: '{n} points' } }) }, { textContent: '{broken' }];
    const doc = { documentElement: { lang: 'en' }, querySelectorAll: () => blocks };
    const tr = pageT(doc);
    expect(pageLang(doc)).toBe('en');
    expect(tr('slider.next')).toBe('Next slide');
    expect(tr('chrome.points', { n: 2 })).toBe('2 points');
    expect(tr('slider.prev')).toBe('slider.prev'); // ბლოკში არ არის: ქართული „ჩანაცვლება“ არ ხდება
    expect(pageLang({ documentElement: { lang: 'fr' } })).toBe('ka');
  });
  it('localized: ინგლისური ველი, თუ არის; სხვაგან ორიგინალი', () => {
    const g = { summary: 'ქართული', summaryEn: 'English' };
    expect(localized(g, 'summary', 'en')).toBe('English');
    expect(localized(g, 'summary', 'ka')).toBe('ქართული');
    expect(localized({ summary: 'ქართული', summaryEn: ' ' }, 'summary', 'en')).toBe('ქართული');
    expect(localized(null, 'summary', 'en')).toBeUndefined();
  });
});

describe('თარიღი და რიცხვი', () => {
  it('ქართული: src/lib/ka.js-ის ფორმატი', () => {
    expect(formatDate(new Date(2026, 11, 9, 15, 4), 'ka')).toBe('9 დეკემბერი, 2026');
    expect(formatNumber(1234567.891, 'ka')).toBe(kaNumber(1234567.891));
    expect(formatNumber(1234567.891, 'ka')).toMatch(/^1\s234\s567,89$/);
    expect(formatDay('2026-12-09T20:40:00Z', 'ka')).toBe('10 დეკემბერი, 2026'); // საქართველოში უკვე 10-ია
  });
  it('ინგლისური: en-GB', () => {
    expect(formatDate(new Date(2026, 11, 9, 15, 4), 'en')).toBe('9 December 2026');
    expect(formatDate('2026-12-20T00:00:00Z', 'en', { utc: true })).toBe('20 December 2026');
    expect(formatDay('2026-12-09T20:40:00Z', 'en')).toBe('10 December 2026');
    expect(formatNumber(1234567.891, 'en')).toBe('1,234,567.89');
    expect(formatNumber(5, 'en')).toBe('5');
    for (const bad of ['', 'x', undefined, NaN]) expect(formatDate(bad, 'en')).toBe('');
    for (const bad of ['x', undefined, NaN]) expect(formatNumber(bad, 'en')).toBe('');
  });
  it('დღის ნაწილები: გასაღები და დრო იგივეა, დღის სახელი ენაზე', () => {
    const k = dayParts('2026-12-09T20:40:00Z', 'ka');
    const e = dayParts('2026-12-09T20:40:00Z', 'en');
    expect(k).toEqual({ key: '2026-12-10', day: '10 დეკემბერი', time: '00:40' });
    expect(e).toEqual({ key: '2026-12-10', day: '10 December', time: '00:40' });
    expect(dayParts('x', 'en')).toEqual({ key: '', day: '', time: '' });
  });
});

describe('მისამართები', () => {
  it('ქართულს წინსართი არ აქვს, ინგლისურს /en/', () => {
    expect(localePath('ka', '/news/')).toBe('/news/');
    expect(localePath('en', '/')).toBe('/en/');
    expect(localePath('en', '/news')).toBe('/en/news/');
  });
  it('ინგლისური ვერსიები: მთავარი და კატალოგი (2A); დანარჩენი ჯერ მხოლოდ ქართულადაა', () => {
    expect(TRANSLATED.en).toContain('/');
    expect(TRANSLATED.en).toEqual(expect.arrayContaining(['/games/', '/games/*', '/studios/', '/studios/*', '/news/', '/news/*', '/videos/', '/jobs/']));
    expect(hasVersion('en', '/')).toBe(true);
    expect(hasVersion('en', '/games/')).toBe(true);
    expect(hasVersion('en', '/games/some-game/')).toBe(true);
    expect(hasVersion('en', '/news/2026-01-01-x/')).toBe(true);
    expect(hasVersion('en', '/jobs/x/')).toBe(false);
    expect(hasVersion('en', '/admin/')).toBe(false);
    // ეტაპი 2B: საჯარო გვერდები (კალენდარი, ივენთები, ლიდერბორდი, გამომცემლები, წესები, ფინანსები, კონფიდენციალურობა)
    for (const p of ['/calendar/', '/events/', '/events/view/', '/leaderboard/', '/publishers/', '/publishers/view/', '/publishers/join/',
      '/publishers/answer/', '/publishers/manage/', '/how-we-work/', '/support/', '/finances/', '/privacy/']) expect(hasVersion('en', p)).toBe(true);
    // ეტაპი 3A: ანგარიში, ჯილდოები, შეტყობინებები, ტესტები და პოსტები
    for (const p of ['/login/', '/profile/', '/notifications/', '/unsubscribe/', '/subscribe/', '/rewards/', '/playtests/', '/posts/', '/posts/new/', '/posts/view/']) expect(hasVersion('en', p)).toBe(true);
    // გუნდის გვერდები ჯერ მხოლოდ ქართულადაა
    for (const p of ['/admin/', '/admin/analytics/']) expect(hasVersion('en', p)).toBe(false);
    // ეტაპი 3B: ფორმები და კაბინეტები
    for (const p of ['/events/new/', '/events/manage/', '/dev/', '/dev/pitch/', '/dev/replies/', '/publishers/cabinet/']) expect(hasVersion('en', p)).toBe(true);
    // ადმინის გვერდები მხოლოდ ქართულადაა (მფლობელის გადაწყვეტილება); /dev/cards.json მონაცემია და არა გვერდი
    for (const p of ['/admin/', '/admin/analytics/', '/dev/cards.json']) expect(hasVersion('en', p)).toBe(false);
    expect(hasVersion('ka', '/anything/')).toBe(true);
  });
  it('ბმული ინგლისური გვერდიდან: ვერსია თუ არ არის, ქართულზე მიდის და ეს ჩანს (fallback)', () => {
    expect(linkTo('en', '/')).toEqual({ href: '/en/', fallback: null });
    expect(linkTo('en', '/games/')).toEqual({ href: '/en/games/', fallback: null });
    expect(linkTo('en', '/games/x/?a=1#b')).toEqual({ href: '/en/games/x/?a=1#b', fallback: null });
    expect(linkTo('en', '/admin/')).toEqual({ href: '/admin/', fallback: 'ka' });
    expect(linkTo('en', '/admin/#rewards')).toEqual({ href: '/admin/#rewards', fallback: 'ka' });
    expect(linkTo('en', '/login/')).toEqual({ href: '/en/login/', fallback: null });
    expect(linkTo('en', '/profile/#badges')).toEqual({ href: '/en/profile/#badges', fallback: null });
    expect(linkTo('en', '/privacy/#analytics')).toEqual({ href: '/en/privacy/#analytics', fallback: null });
    expect(linkTo('ka', '/games/?genre=Puzzle')).toEqual({ href: '/games/?genre=Puzzle', fallback: null });
  });
  it('ბრაუზერის მისამართიდან ენა და გვერდი (base-ით და მის გარეშე)', () => {
    expect(splitPath('/en/', '')).toEqual({ lang: 'en', path: '/' });
    expect(splitPath('/ggi/en/news/', '/ggi')).toEqual({ lang: 'en', path: '/news/' });
    expect(splitPath('/ggi/news/x/', '/ggi')).toEqual({ lang: 'ka', path: '/news/x/' });
    expect(splitPath('/enemy/', '')).toEqual({ lang: 'ka', path: '/enemy/' });
  });
});

describe('ბიბლიოთეკები ენით', () => {
  it('ჟანრი: ინგლისურ ცხრილში მხოლოდ გამონაკლისები; მონაცემი უკვე ინგლისურია', () => {
    expect(GENRE_LABELS.en).toBe(GENRE_EN);
    expect(genreLabel('Puzzle', 'en')).toBe('Puzzle');
    expect(genreLabel('Puzzle', 'ka')).toBe('თავსატეხი');
  });
  it('მხარდაჭერის ზოლი ინგლისურად', () => {
    expect(zone(10, EN).status).toBe('Needs support');
    expect(untilLabel('2026-12-31', EN)).toBe('until 31 December');
    expect(leftLabel(1, EN)).toBe('1 day left');
    expect(leftLabel(5, EN)).toBe('5 days left');
    expect(leftLabel(0, EN)).toBe('last day');
    expect(goalWhen(null, false, EN)).toBe('No deadline set yet');
    const v = donationView({ type: 'recurring', title: 'საიტის შენახვა', titleEn: 'Site upkeep', target: 20, currency: 'USD' }, { raised: 9, pct: 45 }, '2026-12-09', EN);
    expect(v).toMatchObject({ title: 'Site upkeep', status: 'Fundraising in progress', until: 'until 31 December', left: '22 days left' });
    expect(v.aria).toBe('Support: Site upkeep, $9 of $20 raised (45%), until 31 December, 22 days left. Donate');
    expect(v.aria).not.toMatch(GEO);
  });
  it('შეფასება, სიახლის დრო, ზარი', () => {
    expect(ratingLabel({ store: 'steam', percent: 91, total: 1234 }, EN)).toBe('Steam: 91% positive · 1,234 reviews');
    expect(ratingLabel({ store: 'steam', percent: 100, total: 1 }, EN)).toBe('Steam: 100% positive · 1 review');
    expect(ratingLabel({ store: 'appstore', rating: 4.5, total: 2 }, EN)).toBe('App Store: 4.5 / 5 · 2 ratings');
    expect(whenLabel({ key: '2026-12-09', day: '9 December', time: '21:51' }, '2026-12-10', EN)).toBe('Yesterday, 21:51');
    expect(whenLabel({ key: '2026-12-09', day: '9 December', time: '' }, '2026-12-10', EN)).toBe('Yesterday');
    expect(whenLabel({ key: '2026-12-01', day: '1 December', time: '10:00' }, '2026-12-10', EN)).toBe('1 December, 10:00');
    expect(topicLabel('world', EN)).toBe('World');
    expect(topicLabel('nope', EN)).toBe('Georgia');
    expect(badgeLabel(3, EN)).toBe('Notifications, 3 unread');
    expect(badgeLabel(0, EN)).toBe('Notifications');
  });
  it('სლაიდი ინგლისურად: წარწერები, თარიღი, ჟანრი და თამაშის ინგლისური აღწერა', () => {
    const urls = { news: '/news/', games: '/games/', event: '/events/view/', post: '/posts/view/' };
    const catalog = { games: { hellven: { name: 'Hellven', genre: 'Puzzle', developer: 'Studio', summary: 'ქართული ტექსტი', summaryEn: 'English text', storeUrl: 'https://store.steampowered.com/app/1/', storeName: '' } } };
    const g = slideView({ kind: 'game', ref: 'hellven' }, { catalog, urls, loc: EN });
    expect(g).toMatchObject({ name: 'Game', meta: 'Puzzle · Studio', text: 'English text' });
    expect(g.buttons.map((b) => b.label)).toEqual(['Game page', 'Store ↗']);
    const e = slideView({ kind: 'event', ref: 'aaaaaaaa-0000-4000-8000-00000000e001', data: { title: 'Jam', starts_on: '2026-12-20', ends_on: '2026-12-21', ticket_url: 'https://tkt.ge/x', ticket_price: '25 GEL' } }, { urls, loc: EN, today: '2026-12-10' });
    expect(e.meta).toBe('20 December 2026 – 21 December 2026');
    expect(e.buttons.map((b) => b.label)).toEqual(['Event page', 'Tickets · 25 GEL ↗']);
    const p = slideView({ kind: 'post', ref: 'aaaaaaaa-0000-4000-8000-00000000b001', data: { title: 'T', kind: 'devlog', username: 'u' } }, { urls, loc: EN });
    expect(p.meta).toBe('Devlog · @u');
  });
});

describe('ბრაუზერის ფაილები ორივე ლექსიკონს არ ტვირთავს', () => {
  it('src/lib-ის ფაილები src/i18n/index.js-ს არ იმპორტავს (იქ ორივე ლექსიკონია); ტექსტი ენის კონტექსტით მოდის', () => {
    const dir = fileURLToPath(new URL('../../src/lib/', import.meta.url));
    const bad = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && /from ['"]\.\.\/i18n\/(index(\.js)?|en(\.js)?)['"]/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
    expect(bad).toEqual([]);
  });
  it('src/i18n/client.js, core.js, format.js, routes.js ლექსიკონს არ იმპორტავს', () => {
    for (const f of ['client.js', 'core.js', 'format.js', 'routes.js']) {
      const src = fs.readFileSync(fileURLToPath(new URL(`../../src/i18n/${f}`, import.meta.url)), 'utf8');
      expect(src, f).not.toMatch(/from ['"]\.\/(ka|en|index)(\.js)?['"]/);
    }
  });
});
