// გამომცემლების საჯარო გვერდების ლოგიკა: ფილტრები და მისამართი, ბარათი, დეველოპერის დამთხვევა,
// მეილის ბმულების გეგმა (არაფერი სრულდება თავისით), პაუზის თარიღი, ფორმის შეცდომის ველი.
import { describe, it, expect } from 'vitest';
import {
  EMPTY, parseFilters, filterSearch, filterChips, filterCount, anyActive, cardView, countNoun, demoNote, toneOf, TONES, isPubSlug,
  viewHref, safeSite, siteHost, gameFits, devMatches, matchText, pickLang, answerPlan, managePlan, pauseDateError, COUNTRY_CODES, errorField,
} from '../../src/lib/publisher-view.js';
import { applyArgs, countryName } from '../../src/lib/publishers.js';

const TODAY = '2026-12-11';
const PUB = (over = {}) => ({
  slug: 'realfox', name: 'Realfox Games', country: 'PL', city: '', delivery: 'email', accepting: true, paused_until: null,
  genres: ['Puzzle', 'Strategy'], platforms: ['pc'], stages: ['demo'], offers: ['marketing', 'qa'], budget: '', is_demo: false,
  games_published: 4, response_days: 7, ...over,
});

describe('ფილტრები და მისამართი', () => {
  it('მისამართიდან მხოლოდ ნაცნობი მნიშვნელობები', () => {
    expect(parseFilters('?tab=geo&genre=Puzzle&platform=pc&stage=demo&offer=qa&q=fox')).toEqual({ tab: 'geo', q: 'fox', genre: 'Puzzle', platform: 'pc', stage: 'demo', offer: 'qa' });
    expect(parseFilters('?tab=evil&genre=<b>&platform=PC&stage=x&offer=money')).toEqual(EMPTY);
    expect(parseFilters('')).toEqual(EMPTY);
    expect(parseFilters(`?q=${'a'.repeat(200)}`).q).toHaveLength(60);
  });
  it('პირიქით: ცარიელი ველები არ იწერება; ორივე მიმართულება ერთმანეთს ემთხვევა', () => {
    expect(filterSearch(EMPTY)).toBe('');
    const f = { ...EMPTY, tab: 'open', genre: 'RPG', offer: 'funding', q: ' x ' };
    expect(filterSearch(f)).toBe('?tab=open&q=x&genre=RPG&offer=funding');
    expect(parseFilters(filterSearch(f))).toEqual({ ...f, q: 'x' });
  });
  it('ჩიპები ქართული წარწერით, რიცხვი და „რამე ჩართულია“', () => {
    const f = { ...EMPTY, genre: 'Puzzle', stage: 'nearly_done', offer: 'funding' };
    expect(filterChips(f).map((c) => c.label)).toEqual(['თავსატეხი', 'თითქმის მზა', 'დაფინანსება']);
    expect(filterChips(f)[1].aria).toBe('სტადია: თითქმის მზა — მოხსნა');
    expect(filterCount({ ...f, q: 'a' })).toBe(4);
    expect(anyActive(EMPTY)).toBe(false);
    expect(anyActive({ ...EMPTY, tab: 'geo' })).toBe(true);
    expect(anyActive({ ...EMPTY, q: '  ' })).toBe(false);
  });
});

describe('ბარათი', () => {
  it('ტექსტები publishers.js-ის წარწერებით', () => {
    const v = cardView(PUB({ country: 'GE', city: 'Batumi', delivery: 'account', budget: '₾5 000-მდე', is_demo: true, name: 'Demo Rkinis Kari' }), 'ka', TODAY);
    expect(v).toMatchObject({
      slug: 'realfox', name: 'Demo Rkinis Kari', initials: 'RK', demo: true, place: 'საქართველო, ბათუმი', geo: true, geoTag: 'ქართული',
      offers: ['მარკეტინგი', 'QA'], genres: 'თავსატეხი, Strategy', platforms: 'PC', stages: 'დემო', hasBudget: true, budget: '₾5 000-მდე',
      open: true, status: 'იღებს pitch-ებს', how: 'ანგარიშით', nums: 'გამოცემული: 4 · პასუხი ~7 დღეში',
    });
    expect(TONES).toContainEqual(v.tone);
  });
  it('პაუზაზე: სტატუსი თარიღით, ბიუჯეტის გარეშე — „არ არის მითითებული“', () => {
    const v = cardView(PUB({ accepting: false, paused_until: '2027-02-01' }), 'ka', TODAY);
    expect(v.open).toBe(false);
    expect(v.status).toBe('დაპაუზებულია 2027-02-01-მდე');
    expect(v.hasBudget).toBe(false);
    expect(v.budget).toBe('ბიუჯეტი არ არის მითითებული');
    expect(v.how).toBe('მეილით');
  });
  it('ფერი სტაბილურია, slug და ბმული უსაფრთხოა', () => {
    expect(toneOf('demo-pixelharbor')).toEqual(toneOf('demo-pixelharbor'));
    expect(isPubSlug('demo-quietfox-publishing')).toBe(true);
    for (const bad of ['', 'A', '-x', 'a/b', 'a b', '<x>', 'x'.repeat(81), null]) expect(isPubSlug(bad)).toBe(false);
    expect(viewHref('/publishers/view/', 'demo-x')).toBe('/publishers/view/?s=demo-x');
    expect(safeSite('https://quietfox.example/')).toBe('https://quietfox.example/');
    for (const bad of ['javascript:alert(1)', 'http://x.example', 'https://x" onmouseover="x', '']) expect(safeSite(bad)).toBe('');
    expect(siteHost('https://www.pixelharbor.example/games')).toBe('pixelharbor.example');
  });
  it('რიცხვის ხაზი და დემოს შენიშვნა', () => {
    expect(countNoun(6)).toBe('გამომცემელი 6-დან');
    expect(demoNote([PUB({ is_demo: true }), PUB({ is_demo: true })])).toMatch(/^ყველა ჩანაწერი დემოა/);
    expect(demoNote([PUB({ is_demo: true }), PUB()])).toMatch(/^„დემო“ ნიშნით/);
    expect(demoNote([PUB()])).toBe('დალაგება: ჯერ ვინც ახლა იღებს pitch-ებს, შემდეგ ანბანით.');
  });
});

describe('დეველოპერის თამაშები', () => {
  const pubs = [
    PUB({ slug: 'a', genres: ['Puzzle'], platforms: ['pc', 'mobile'] }),
    PUB({ slug: 'b', genres: ['Puzzle', 'Roguelike'], platforms: ['pc'] }),
    PUB({ slug: 'c', genres: ['Puzzle'], platforms: ['console'] }), // პლატფორმა არ ემთხვევა
    PUB({ slug: 'd', genres: ['Roguelike'], platforms: ['pc'], accepting: false }), // პაუზაზეა
  ];
  const games = [
    { game_slug: 'g1', genres: ['Puzzle'], platforms: ['pc'] },
    { game_slug: 'g2', genres: ['Roguelike'], platforms: ['pc'] },
    { game_slug: 'g3', genres: ['RPG'], platforms: ['mobile'] },
    { game_slug: 'g4', genres: [], platforms: [] }, // კატალოგში ჯერ არ ჩანს
  ];
  it('ჟანრი და პლატფორმა უნდა ემთხვეოდეს, მიმღები მხოლოდ ახლა მიმღები', () => {
    expect(gameFits(pubs[0], games[0], TODAY)).toBe(true);
    expect(gameFits(pubs[2], games[0], TODAY)).toBe(false);
    expect(gameFits(pubs[3], games[1], TODAY)).toBe(false);
    const m = devMatches(games, pubs, TODAY);
    expect(m).toEqual({ games: [{ slug: 'g1', count: 2 }, { slug: 'g2', count: 1 }], publishers: 2, total: 4 });
  });
  it('ბანერის ტექსტი სახელებით; თამაში არ აქვს → null', () => {
    const t = matchText(devMatches(games, pubs, TODAY), { g1: 'Hellven' });
    expect(t).toEqual({ lead: 'შენი 2 თამაში ემთხვევა 2 გამომცემელს.', detail: 'Hellven → 2, g2 → 1.' });
    expect(matchText(devMatches([], pubs, TODAY))).toBeNull();
    expect(matchText(devMatches([games[2]], pubs, TODAY)).lead).toMatch(/არცერთ/);
    expect(matchText(devMatches(null, null))).toBeNull();
  });
});

describe('მეილის ბმულები', () => {
  it('ენა: შენახული არჩევანი, მერე ბრაუზერის ენა', () => {
    expect(pickLang('en', 'ka-GE')).toBe('en');
    expect(pickLang('', 'ka-GE')).toBe('ka');
    expect(pickLang('', 'pl-PL')).toBe('en');
    expect(pickLang('xx', '', 'ka')).toBe('ka');
  });
  it('პასუხი: თავისით არაფერი; მხოლოდ დასადასტურებელი გეგმა', () => {
    expect(answerPlan({ state: 'invalid' }, 'interested')).toEqual({ mode: 'invalid' });
    expect(answerPlan({ state: 'expired' }, 'interested')).toEqual({ mode: 'expired' });
    expect(answerPlan(null, 'interested')).toEqual({ mode: 'invalid' });
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'sent' }, 'interested')).toEqual({ mode: 'confirm', game: 'hellven', status: 'sent', answer: 'interested' });
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'sent' }, 'evil').mode).toBe('choose');
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'sent' }, null).mode).toBe('choose');
    // საბოლოო პასუხი უკვე არის
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'declined' }, 'interested').mode).toBe('already');
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'interested' }, 'declined').mode).toBe('already');
    // „მეტი ინფორმაცია“ საბოლოო არ არის, მაგრამ მეორედ იგივე არ იგზავნება
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'more_info' }, 'more_info').mode).toBe('already');
    expect(answerPlan({ state: 'ok', game: 'hellven', status: 'more_info' }, 'declined').mode).toBe('confirm');
  });
  it('მართვა: მოქმედებები მდგომარეობის მიხედვით; ბმულის მოქმედება წინ, მაგრამ არ სრულდება', () => {
    const ok = { state: 'ok', name: 'Demo X', paused: false, paused_until: null, email_freq: 'weekly' };
    expect(managePlan(ok)).toMatchObject({ mode: 'ok', name: 'Demo X', paused: false, subscribed: true, actions: ['pause', 'unsubscribe'], focus: '' });
    expect(managePlan(ok, 'unsubscribe').actions).toEqual(['unsubscribe', 'pause']);
    expect(managePlan(ok, 'resume')).toMatchObject({ actions: ['pause', 'unsubscribe'], focus: '' }); // ახლა შეუძლებელი მოქმედება
    const off = managePlan({ ...ok, paused: true, paused_until: '2027-01-10', email_freq: 'never' }, 'pause');
    expect(off).toMatchObject({ paused: true, until: '2027-01-10', subscribed: false, actions: ['resume', 'subscribe'], focus: '' });
    expect(managePlan({ state: 'expired' })).toEqual({ mode: 'expired', actions: [] });
    expect(managePlan({ state: 'weird' })).toEqual({ mode: 'invalid', actions: [] });
  });
  it('პაუზის თარიღი: ცარიელი ან ხვალიდან ერთ წლამდე', () => {
    expect(pauseDateError('', TODAY)).toBeNull();
    expect(pauseDateError('2026-12-12', TODAY)).toBeNull();
    expect(pauseDateError('2027-12-12', TODAY)).toBeNull();
    for (const bad of ['2026-12-11', '2026-01-01', '2027-12-13', '12/12/2026', '2026-13-45']) expect(pauseDateError(bad, TODAY), bad).toMatch(/მომავალში/);
    expect(pauseDateError('2020-01-01', TODAY, 'en')).toMatch(/future/);
  });
});

describe('განაცხადის ფორმა', () => {
  it('ქვეყნები: საქართველო პირველი, ყველას აქვს სახელი, არ მეორდება', () => {
    expect(COUNTRY_CODES[0]).toBe('GE');
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    for (const c of COUNTRY_CODES) expect(countryName(c), c).not.toBe('');
  });
  it('applyArgs-ის ყოველი შეცდომა თავის ველზე მიდის (ორივე ენაზე)', () => {
    const good = { name: 'Realfox', country: 'PL', email: 'a@realfox.example', genres: ['Puzzle'], platforms: ['pc'], stages: ['demo'], offers: ['qa'], consent: true };
    const cases = {
      name: { name: '' }, country: { country: '' }, email: { email: 'x' }, site: { site: 'http://x.example' }, genres: { genres: [] },
      platforms: { platforms: [] }, stages: { stages: [] }, offers: { offers: [] }, about: { about: 'x'.repeat(1001) }, phone: { phone: 'abc' },
      responseDays: { responseDays: '0' }, consent: { consent: false },
    };
    for (const lang of ['ka', 'en']) {
      expect(applyArgs(good, lang).p).toBeTruthy();
      for (const [field, over] of Object.entries(cases)) {
        const { error } = applyArgs({ ...good, ...over }, lang);
        expect(error, `${lang} ${field}`).toBeTruthy();
        expect(errorField(error), `${lang} ${field}: ${error}`).toBe(field);
      }
    }
    expect(errorField('')).toBe('');
  });
});
