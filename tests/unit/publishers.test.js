// გამომცემლების ლოგიკა ბრაუზერში: სიტყვები (შეთანხმება ბაზასთან), დამთხვევა, დალაგება, ფილტრები, წარწერები, ფორმები.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  GENRE_CODES, PLATFORMS, STAGES, OFFERS, ANSWERS, DECLINE_REASONS, EMAIL_FREQ, RULES, QUEUE_KINDS, LIMITS, DECK_LIMITS, DECK_BUCKET,
  gameCodes, catalogSyncMap, isAccepting, fits, matchPublishers, sortPublishers, filterPublishers, tabCounts, labels, placeText,
  countryName, statusText, numsText, budgetText, initials, replyStatus, deliveryTab, noticeText, applyArgs, pitchArgs, answerArgs,
  explain, tokenText, deckCheck, isDeckPath, deckPath, publishersApi,
} from '../../src/lib/publishers.js';
import { GENRES as CARD_GENRES } from '../../src/lib/cards.js';
import { WAITING } from '../../src/lib/team.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/018_publishers.sql', import.meta.url), 'utf8');
const INVITES_SQL = fs.readFileSync(new URL('../../supabase/migrations/029_publisher_invites.sql', import.meta.url), 'utf8');
const sqlArray = (fn) => [...new RegExp(`function public\\.${fn}\\(\\)[^$]*\\$\\$([^$]*)\\$\\$`).exec(SQL)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const TODAY = '2026-12-11';

const PUB = (over = {}) => ({ name: 'Realfox', country: 'PL', city: '', status: 'approved', paused: false, paused_until: null,
  genres: ['Puzzle', 'Strategy'], platforms: ['pc'], stages: ['demo'], offers: ['marketing'], is_demo: false, ...over });

describe('სიტყვები იგივეა, რაც ბაზაში', () => {
  it('პლატფორმა, სტადია, შეთავაზება, უარის მიზეზი, ჟანრები', () => {
    expect(sqlArray('pub_platforms')).toEqual(Object.keys(PLATFORMS));
    expect(sqlArray('pub_stages')).toEqual(Object.keys(STAGES));
    expect(sqlArray('pub_offers')).toEqual(Object.keys(OFFERS));
    expect(sqlArray('pub_decline_reasons')).toEqual(Object.keys(DECLINE_REASONS));
    expect(GENRE_CODES).toEqual([...CARD_GENRES, ...sqlArray('pub_genres')]);
    expect(Object.keys(ANSWERS)).toEqual(['interested', 'more_info', 'declined']);
    for (const k of Object.keys(EMAIL_FREQ)) expect(SQL).toContain(`'${k}'`);
  });

  it('ყველა სიტყვას აქვს ქართული და ინგლისური წარწერა', () => {
    for (const vocab of [PLATFORMS, STAGES, OFFERS, ANSWERS, DECLINE_REASONS, EMAIL_FREQ]) {
      for (const [k, v] of Object.entries(vocab)) { expect(v.ka, k).toMatch(/\S/); expect(v.en, k).toMatch(/^[\x20-\x7e’“”&]+$/); }
    }
    expect(OFFERS.funding.ka).toBe('დაფინანსება');
    expect(STAGES.nearly_done.ka).toBe('თითქმის მზა');
  });

  it('ზღვრები ბაზის ზღვრებს ემთხვევა', () => {
    expect(SQL).toContain(`${DECK_LIMITS.bytes}, array['application/pdf']`);
    expect(SQL).toContain(`< ${DECK_LIMITS.perDay}`);
    expect(SQL).toContain(`'${DECK_BUCKET}'`);
    expect(SQL).toContain(`char_length(note) <= ${LIMITS.note}`);
    expect(SQL).toContain(`char_length(about) <= ${LIMITS.about}`);
    expect(SQL).toContain(`char_length(pitch_wants) <= ${LIMITS.pitchWants}`);
    expect(SQL).toContain(`char_length(budget) <= ${LIMITS.budget}`);
    expect(SQL).toContain(`response_days between ${LIMITS.responseDays[0]} and ${LIMITS.responseDays[1]}`);
  });

  it('წესების ტექსტები: უფასოა, დალაგება არ იყიდება, გუნდი ამოწმებს', () => {
    expect(RULES.free.ka).toContain('ფულს არ იღებს');
    expect(RULES.order.ka).toContain('ვერ იყიდება');
    expect(RULES.review.ka).toContain('GGI-ის გუნდი ამოწმებს');
    for (const k of ['free', 'order', 'review', 'once', 'contacts']) expect(RULES[k].en, k).toMatch(/\S/);
  });

  it('რიგის ახალი ტიპები team.js-ის ფორმისაა და WAITING-ში ერთხელ ჩანს', () => {
    for (const k of QUEUE_KINDS) {
      expect(Object.keys(k).sort()).toEqual(['color', 'id', 'min', 'name']);
      expect(WAITING.filter((w) => w.id === k.id), k.id).toEqual([k]);
      expect(k.min).toBe(2);
    }
  });

  it('ჟურნალის ყველა ახალ მოქმედებას აქვს სახელი და აღწერა', () => {
    const actions = new Set([...SQL.matchAll(/'((?:publisher|pitch)_[a-z]+)'/g)].map((m) => m[1]).filter((a) => !['pitch_sent', 'pitch_returned', 'pitch_answer', 'pitch_approved', 'pitch_wants', 'publisher_slug'].includes(a)));
    for (const v of ['approve', 'reject', 'suspend']) actions.add(`publisher_${v}`);
    expect([...actions].sort()).toEqual(['pitch_approve', 'pitch_return', 'pitch_withdraw', 'publisher_approve', 'publisher_edit', 'publisher_pause',
      'publisher_reject', 'publisher_resume', 'publisher_subscribe', 'publisher_suspend', 'publisher_unsubscribe']);
    for (const a of actions) expect(ACTION_NAMES[a], a).toMatch(/[ა-ჰ]/);
    expect(describeLog({ action: 'publisher_reject', detail: { name: 'Realfox', reason: 'სპამი' } })).toBe(' — Realfox — მიზეზი: სპამი');
    expect(describeLog({ action: 'publisher_edit', detail: { name: 'Realfox', fields: ['genres', 'about'], by: 'owner' } })).toBe(' — Realfox (genres, about) — თვითონ');
    expect(describeLog({ action: 'publisher_pause', detail: { name: 'Realfox', until: '2027-02-01', by: 'email' } })).toBe(' — Realfox — 2027-02-01-მდე — მეილის ბმულით');
    expect(describeLog({ action: 'pitch_approve', detail: { game: 'hellven', count: 3 } })).toBe(' — hellven, გაეგზავნა 3');
    expect(describeLog({ action: 'pitch_return', detail: { game: 'hellven', reason: 'ტრეილერი' } })).toBe(' — hellven — მიზეზი: ტრეილერი');
    for (const a of ['publisher_invite', 'publisher_invite_cancel', 'publisher_join', 'publisher_invite_mode']) expect(ACTION_NAMES[a], a).toMatch(/[ა-ჰ]/);
    expect(describeLog({ action: 'publisher_join', detail: { name: 'Realfox', status: 'pending' } })).toBe(' — Realfox — ელოდება დამტკიცებას');
    expect(describeLog({ action: 'publisher_invite_mode', detail: { auto: false } })).toContain('გუნდი ამტკიცებს');
    expect(logSubject({ action: 'publisher_unsubscribe', target_user: null, detail: { name: 'Realfox' } })).toBe('Realfox');
    expect(logSubject({ action: 'pitch_approve', target_user: 'u1', detail: { game: 'hellven' } })).toBeNull();
  });
});

describe('თამაში → გამომცემლის სიტყვები', () => {
  it('პლატფორმები ჯგუფდება, ჟანრს Visual Novel-ზე Narrative ემატება', () => {
    expect(gameCodes({ genre: 'Puzzle', platforms: ['Android', 'Windows', 'iOS'] })).toEqual({ genres: ['Puzzle'], platforms: ['pc', 'mobile'] });
    expect(gameCodes({ genre: 'Visual Novel', platforms: ['Web', 'VR', 'Switch', 'PlayStation'] })).toEqual({ genres: ['Visual Novel', 'Narrative'], platforms: ['pc', 'console'] });
    expect(gameCodes({ genre: '', platforms: ['Amiga'] })).toEqual({ genres: [], platforms: [] });
    expect(gameCodes(null)).toEqual({ genres: [], platforms: [] });
  });

  it('catalogSyncMap: სტუდიის გარეშე არ შედის; ცარიელი ჟანრი არ იგზავნება', () => {
    expect(catalogSyncMap([
      { slug: 'hellven', studio: 'anti-gaming', genre: 'Platformer', platforms: ['Windows'] },
      { slug: 'no-studio', genre: 'Puzzle' }, { slug: 'Bad', studio: 'x' }, { slug: 'bare', studio: 'abelix', genre: '', platforms: [5, 'iOS'] },
    ])).toEqual({ hellven: { studio: 'anti-gaming', genre: 'Platformer', platforms: ['Windows'] }, bare: { studio: 'abelix', platforms: ['iOS'] } });
    expect(catalogSyncMap(null)).toEqual({});
  });
});

describe('დამთხვევა და დალაგება', () => {
  const game = { genres: ['Puzzle'], platforms: ['pc', 'mobile'] };

  it('სამივე პირობა: ჟანრი, პლატფორმა, სტადია', () => {
    expect(fits(PUB(), game, 'demo')).toBe(true);
    expect(fits(PUB({ genres: ['RPG'] }), game, 'demo')).toBe(false);
    expect(fits(PUB({ platforms: ['console'] }), game, 'demo')).toBe(false);
    expect(fits(PUB(), game, 'prototype')).toBe(false);
    expect(fits({}, game, 'demo')).toBe(false);
  });

  it('იღებს თუ არა: სტატუსი და პაუზის თარიღი (თბილისის დროით)', () => {
    expect(isAccepting(PUB(), TODAY)).toBe(true);
    expect(isAccepting(PUB({ status: 'pending' }), TODAY)).toBe(false);
    // არხის გარეშე (მეილი 'never' და კაბინეტი არ აქვს) არ იღებს, როგორც pub_accepting ბაზაში.
    expect(isAccepting(PUB({ email_freq: 'never', delivery: 'email' }), TODAY)).toBe(false);
    expect(isAccepting(PUB({ email_freq: 'never', delivery: 'account', owner_id: null }), TODAY)).toBe(false);
    expect(isAccepting(PUB({ email_freq: 'never', delivery: 'account', owner_id: 'u1' }), TODAY)).toBe(true);
    expect(isAccepting(PUB({ email_freq: 'weekly', delivery: 'email' }), TODAY)).toBe(true);
    expect(isAccepting(PUB({ paused: true }), TODAY)).toBe(false);
    expect(isAccepting(PUB({ paused: true, paused_until: '2026-12-12' }), TODAY)).toBe(false);
    expect(isAccepting(PUB({ paused: true, paused_until: TODAY }), TODAY)).toBe(true);
    expect(isAccepting({ accepting: false, status: 'approved' }, TODAY)).toBe(false);
    expect(isAccepting(null)).toBe(false);
  });

  it('matchPublishers: მხოლოდ მიმღებები, ნამდვილი ჯერ, დემო ბოლოში და willReceive = false', () => {
    const list = [PUB({ name: 'Zeta' }), PUB({ name: 'Demo Alpha', is_demo: true }), PUB({ name: 'alpha' }), PUB({ name: 'Paused', paused: true }), PUB({ name: 'Rpg', genres: ['RPG'] })];
    const got = matchPublishers(list, game, 'demo', { needs: ['marketing', 'qa'], today: TODAY });
    expect(got.map((p) => [p.name, p.willReceive])).toEqual([['alpha', true], ['Zeta', true], ['Demo Alpha', false]]);
    expect(got[0]).toMatchObject({ genreHits: ['Puzzle'], platformHits: ['pc'], offerHits: ['marketing'] });
  });

  it('კატალოგი: ჯერ ვინც იღებს, მერე ანბანით (დიდი/პატარა ასო არ მოქმედებს)', () => {
    const list = [PUB({ name: 'beta' }), PUB({ name: 'Old', paused: true }), PUB({ name: 'Alpha' }), PUB({ name: 'aardvark', paused: true })];
    expect(sortPublishers(list, TODAY).map((p) => p.name)).toEqual(['Alpha', 'beta', 'aardvark', 'Old']);
    expect(sortPublishers(null)).toEqual([]);
  });

  it('ფილტრები და ფილების რიცხვები', () => {
    const list = [PUB({ name: 'Geo', country: 'GE', city: 'Tbilisi' }), PUB({ name: 'Intl', offers: ['funding'] }), PUB({ name: 'Paused', paused: true, stages: ['prototype'] })];
    expect(tabCounts(list, TODAY)).toEqual({ all: 3, geo: 1, intl: 2, open: 2 });
    expect(filterPublishers(list, { tab: 'geo' }, TODAY).map((p) => p.name)).toEqual(['Geo']);
    expect(filterPublishers(list, { tab: 'open', offer: 'funding' }, TODAY).map((p) => p.name)).toEqual(['Intl']);
    expect(filterPublishers(list, { stage: 'prototype' }, TODAY).map((p) => p.name)).toEqual(['Paused']);
    expect(filterPublishers(list, { q: 'tbil' }, TODAY).map((p) => p.name)).toEqual(['Geo']);
    expect(filterPublishers(list, { tab: 'nope', platform: 'mobile' }, TODAY)).toEqual([]);
  });
});

describe('წარწერები', () => {
  it('კოდები → წარწერები; ადგილი, ბიუჯეტი, სტატუსი, ციფრები, ინიციალები', () => {
    expect(labels(['funding', 'qa', 'weird'], OFFERS)).toEqual(['დაფინანსება', 'QA', 'weird']);
    expect(labels(['prototype'], STAGES, 'en')).toEqual(['Prototype']);
    expect(placeText({ country: 'GE', city: 'Tbilisi' })).toBe('საქართველო, თბილისი');
    expect(placeText({ country: 'GE', city: 'Tbilisi' }, 'en')).toBe('Georgia, Tbilisi');
    expect(placeText({ country: 'PL', city: '' })).toBe('პოლონეთი');
    expect(countryName('xx1')).toBe('');
    expect(budgetText({ budget: '' })).toBe('ბიუჯეტი არ არის მითითებული');
    expect(budgetText({ budget: '$20k–$150k' }, 'en')).toBe('$20k–$150k');
    expect(statusText(PUB(), 'ka', TODAY)).toBe('იღებს pitch-ებს');
    expect(statusText(PUB({ paused: true, paused_until: '2027-02-01' }), 'ka', TODAY)).toBe('დაპაუზებულია 2027-02-01-მდე');
    expect(statusText(PUB({ paused: true }), 'en', TODAY)).toBe('Paused');
    expect(numsText({ games_published: 24, response_days: 7 })).toBe('გამოცემული: 24 · პასუხი ~7 დღეში');
    expect(numsText({ games_published: null, response_days: 3 }, 'en')).toBe('replies in ~3 d');
    expect(initials('Demo Quietfox Publishing')).toBe('QP');
    expect(initials('Demo Pixelharbor')).toBe('P');
    expect(initials('ქართული გამომცემელი')).toBe('ქგ');
  });

  it('დეველოპერის „პასუხები“ და გამომცემლის ჩანართები', () => {
    expect(replyStatus({ status: 'pending' }, null)).toBe('ggi');
    expect(replyStatus({ status: 'live' }, { status: 'sent', seen: false })).toBe('sent');
    expect(replyStatus({ status: 'live' }, { status: 'sent', seen: true })).toBe('seen');
    expect(replyStatus({ status: 'paused' }, { status: 'more_info' })).toBe('more_info');
    expect(deliveryTab({ status: 'sent', seen_at: null })).toBe('new');
    expect(deliveryTab({ status: 'sent', seen_at: '2026-12-11' })).toBe('seen');
    expect(deliveryTab({ status: 'more_info' })).toBe('seen');
    expect(deliveryTab({ status: 'declined' })).toBe('declined');
  });

  it('შეტყობინებები: სახელი კატალოგიდან; უცნობი ტიპი არ ტყდება', () => {
    const games = { hellven: 'Hellven' };
    expect(noticeText({ kind: 'pitch_answer', data: { game: 'hellven', publisher: 'Demo Quietfox Publishing', answer: 'interested' } }, { games }))
      .toEqual({ title: 'Demo Quietfox Publishing დაინტერესდა „Hellven“-ით', text: 'საკონტაქტო ახლა ჩანს შენს კაბინეტში.', href: '/dev/' });
    expect(noticeText({ kind: 'pitch_answer', data: { game: 'x', publisher: 'P', answer: 'declined', reason: 'too_early' } }).text).toBe('„x“ — სტადია ადრეა');
    expect(noticeText({ kind: 'pitch_approved', data: { game: 'hellven', count: 0 } }, { games }).text).toContain('პირველივე დამთხვევაზე');
    expect(noticeText({ kind: 'pitch_returned', data: { game: 'hellven', note: 'ტრეილერი' } }, { games }).text).toBe('გუნდის შენიშვნა: ტრეილერი');
    expect(noticeText({ kind: 'mystery' }).title).toBe('შეტყობინება');
    expect(noticeText(null).title).toBe('შეტყობინება');
  });
});

describe('ფორმები', () => {
  const F = (over = {}) => ({ name: ' Realfox ', country: 'pl', email: 'Pitch@Realfox.example', site: 'https://realfox.example', genres: ['Strategy', 'Puzzle'],
    platforms: ['pc'], stages: ['demo'], offers: ['marketing'], consent: true, ...over });

  it('განაცხადი: სტუმარი მეილით, შესული ანგარიშით (თუ მეილი არ აირჩია)', () => {
    const { p } = applyArgs(F());
    expect(p).toMatchObject({ name: 'Realfox', country: 'PL', contact_email: 'pitch@realfox.example', genres: ['Puzzle', 'Strategy'], delivery: 'email', consent: true, response_days: null, lang: 'ka' });
    expect(applyArgs(F({ signedIn: true })).p.delivery).toBe('account');
    expect(applyArgs(F({ signedIn: true, mailOnly: true })).p.delivery).toBe('email');
    expect(applyArgs(F({ responseDays: '7', gamesPublished: 0, lang: 'en' })).p).toMatchObject({ response_days: 7, games_published: 0, lang: 'en' });
  });

  it('განაცხადი: შეცდომები ორ ენაზე', () => {
    expect(applyArgs(F({ name: '' })).error).toBe('ჩაწერე გამომცემლის სახელი.');
    expect(applyArgs(F({ name: '' }), 'en').error).toBe('Enter the publisher name.');
    expect(applyArgs(F({ email: 'nope' })).error).toBe('ჩაწერე სწორი მეილი.');
    expect(applyArgs(F({ consent: false })).error).toContain('თანხმობა');
    expect(applyArgs(F({ site: 'http://x.example' })).error).toContain('https');
    expect(applyArgs(F({ genres: [] })).error).toContain('ჟანრ');
    expect(applyArgs(F({ genres: ['Dating'] })).error).toContain('ჟანრ');
    expect(applyArgs(F({ platforms: ['PC'] })).error).toContain('პლატფორმა');
    expect(applyArgs(F({ stages: ['demo', 'demo'] })).error).toContain('სტადია');
    expect(applyArgs(F({ offers: null })).error).toBeTruthy();
    expect(applyArgs(F({ responseDays: 0 })).error).toBe('რიცხვი არასწორია.');
    expect(applyArgs(F({ country: 'Poland' })).error).toBe('აირჩიე ქვეყანა.');
    // მოკლე განაცხადი: ქვეყანა და შეთავაზება ცარიელი რჩება, საიტს https:// თვითონ ემატება
    expect(applyArgs(F({ country: '', offers: [], site: 'realfox.example' })).p).toMatchObject({ country: '', offers: [], site: 'https://realfox.example' });
    for (const site of ['http://realfox.example', 'javascript:alert(1)']) expect(applyArgs(F({ site })).error, site).toBeTruthy();
    expect(applyArgs(null).error).toBeTruthy();
  });

  it('pitch: ტრეილერი სავალდებულოა, deck ან ბილდი, ტექსტი 600-მდე (სიმბოლოებით)', () => {
    const P = (over = {}) => ({ game: 'hellven', stage: 'demo', needs: ['marketing', 'funding'], trailer: 'https://youtu.be/abc12345', build: 'https://x.itch.io/demo', note: '', ...over });
    expect(pitchArgs(P()).args).toEqual({ p_game: 'hellven', p_stage: 'demo', p_needs: ['funding', 'marketing'], p_deck: null, p_trailer: 'https://youtu.be/abc12345', p_build: 'https://x.itch.io/demo', p_note: '' });
    expect(pitchArgs(P({ trailer: '' })).error).toContain('ტრეილერი სავალდებულოა');
    expect(pitchArgs(P({ build: '' })).error).toContain('ერთი მაინც');
    const deck = `${'1'.repeat(8)}-1111-1111-1111-${'1'.repeat(12)}/${'2'.repeat(8)}-2222-2222-2222-${'2'.repeat(12)}.pdf`;
    expect(pitchArgs(P({ build: '', deck })).args.p_deck).toBe(deck);
    expect(pitchArgs(P({ deck: 'x.pdf' })).error).toBeTruthy();
    expect(pitchArgs(P({ note: '🎮'.repeat(600) })).args).toBeTruthy();
    expect(pitchArgs(P({ note: 'ა'.repeat(601) })).error).toContain('600');
    expect(pitchArgs(P({ stage: 'alpha' })).error).toBe('აირჩიე სტადია.');
    expect(pitchArgs(P({ needs: [] })).error).toBe('მონიშნე, რა გჭირდება.');
    expect(pitchArgs(P({ game: '' })).error).toBe('აირჩიე თამაში.');
  });

  it('პასუხი: მიზეზი მხოლოდ „არ მერგება“-ზე', () => {
    expect(answerArgs('declined', 'budget', ' x ').args).toEqual({ p_answer: 'declined', p_reason: 'budget', p_note: 'x' });
    expect(answerArgs('interested', 'budget').args.p_reason).toBe('');
    expect(answerArgs('declined', 'weird').args.p_reason).toBe('');
    expect(answerArgs('maybe').error).toBeTruthy();
    expect(answerArgs('more_info', '', 'ა'.repeat(501)).error).toBeTruthy();
  });

  it('pitch deck: მხოლოდ PDF, 10 MB-მდე; მისამართი წევრის საქაღალდეში', () => {
    expect(deckCheck({ type: 'application/pdf', name: 'd.pdf', size: 1000 })).toBeNull();
    expect(deckCheck({ type: '', name: 'd.PDF', size: 1000 })).toBeNull();
    expect(deckCheck({ type: 'image/png', name: 'd.png', size: 1000 })).toContain('PDF');
    expect(deckCheck({ type: 'application/pdf', name: 'd.pdf', size: DECK_LIMITS.bytes + 1 })).toContain('10 MB');
    expect(deckCheck({ type: 'application/pdf', name: 'd.pdf', size: 0 })).toBe('ფაილი ცარიელია.');
    expect(deckCheck(null)).toBe('აირჩიე ფაილი.');
    const uid = '11111111-1111-4111-8111-111111111111';
    expect(isDeckPath(deckPath(uid, '22222222-2222-4222-8222-222222222222'))).toBe(true);
    expect(isDeckPath(`${uid}/deck.pdf`)).toBe(false);
  });

  it('ბაზის შეცდომები და მეილის ბმულის პასუხები', () => {
    expect(explain({ message: 'too many applications' })).toContain('ხვალ');
    expect(explain({ message: 'consent required' }, 'en')).toBe('Public listing consent is required.');
    expect(explain({ message: 'pitch exists' })).toContain('pitch უკვე იგზავნება');
    expect(explain({ message: 'pitch exists' }, 'en')).toBe('A pitch for this game is already being sent. Pause or withdraw the old one.'); // ეტაპი 3B: დეველოპერის მხარეც ინგლისურად
    expect(explain(null)).toBe('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    expect(tokenText('already', 'ka')).toContain('უკვე');
    expect(tokenText('toString')).toBe(tokenText('invalid'));
  });
});

describe('გამოძახებები', () => {
  it('სწორი ფუნქცია და არგუმენტები; კლიენტის გარეშე offline', async () => {
    const calls = [];
    const client = { rpc: async (fn, args) => { calls.push([fn, args]); return { data: 'ok', error: null }; } };
    const api = publishersApi(client);
    await api.list();
    await api.acceptInvite('t', { name: 'x' });
    await api.matches('hellven', 'demo', ['qa']);
    await api.answerByToken('t', 'interested');
    await api.decidePitch('id', 'approved', '', ['p1']);
    await api.pause('2027-02-01');
    expect(calls).toEqual([
      ['publisher_list', undefined], ['accept_publisher_invite', { p_token: 't', p: { name: 'x' } }], ['pitch_matches', { p_game: 'hellven', p_stage: 'demo', p_needs: ['qa'] }],
      ['answer_by_token', { p_token: 't', p_answer: 'interested', p_reason: '', p_note: '' }],
      ['decide_pitch', { p_id: 'id', p_verdict: 'approved', p_note: '', p_exclude: ['p1'] }], ['set_my_pause', { p_paused: true, p_until: '2027-02-01' }],
    ]);
    // ყველა გამოძახება ბაზაში არსებულ ფუნქციას ეძახის.
    const src = fs.readFileSync(new URL('../../src/lib/publishers.js', import.meta.url), 'utf8');
    for (const [, fn] of src.matchAll(/rpc\('([a-z_]+)'/g)) expect(new RegExp(`function public\\.${fn}\\(`).test(SQL + INVITES_SQL), fn).toBe(true);
    expect(await publishersApi(null).list()).toEqual({ data: null, error: { message: 'offline' } });
  });
});
