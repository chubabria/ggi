// მთავარი გვერდის სლაიდების ლოგიკა: ბაზის სტრიქონი → სლაიდი (სათაური, ტექსტი, სურათი, ღილაკები),
// ადმინის ფორმის შემოწმება და შეცდომების ტექსტი. რიცხვები იგივე უნდა იყოს, რაც ბაზაში (017_home_slides.sql).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { SLIDE_KINDS, SLIDE_LIMIT, isSlideKind, isSlideRef, clip, slideView, slideArgs, explain } from '../../src/lib/slides.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/017_home_slides.sql', import.meta.url), 'utf8');
const ID = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const urls = { news: '/news/', games: '/games/', event: '/events/view/', post: '/posts/view/' };
const SB = 'https://abc.supabase.co';
const catalog = {
  news: { '2026-12-08-ggi-mzaddeba': { title: 'ggi.ge მზადდება', summary: 'რა იქნება აქ.', date: '2026-12-08' } },
  games: { hellven: { name: 'Hellven', developer: 'Anti-Gaming Studio', genre: 'Platformer', summary: 'გადაერთე სამოთხესა და ჯოჯოხეთს შორის.', image: '/img/games/hellven.webp', storeName: 'itch.io', storeUrl: 'https://anti-gaming.itch.io/hellven' } },
};
const view = (row, over = {}) => slideView(row, { catalog, urls, supabaseUrl: SB, today: '2026-12-09', ...over });
const eventRow = (data = {}) => ({ kind: 'event', ref: ID, data: { title: 'GGI Winter Jam', text: '48 საათი, ერთი თემა.', kind: 'jam', starts_on: '2026-12-20', ends_on: '2026-12-21', place: 'თბილისი', cover: `${ID}/${ID}.webp`, ticket_url: 'https://tkt.ge/event/12345', ticket_price: '25 ₾-დან', ...data } });
const postRow = (data = {}) => ({ kind: 'post', ref: ID, data: { title: 'პირველი თამაშის გაკვეთილები', text: 'ხუთი რამ.', kind: 'devlog', username: 'gamer_one', display_name: 'გეიმერი', ...data } });

describe('იგივეა, რაც ბაზაში', () => {
  it('ტიპები და სლაიდების ზღვარი', () => {
    expect(SQL).toContain(`check (kind in (${Object.keys(SLIDE_KINDS).map((k) => `'${k}'`).join(', ')}))`);
    expect(SQL).toContain(`>= ${SLIDE_LIMIT} then raise exception 'too many slides'`);
  });

  it('ბაზის ყველა შეცდომას აქვს გასაგები ტექსტი', () => {
    const raised = new Set([...SQL.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(['already added', 'bad slide', 'forbidden', 'not found', 'too many slides']);
    const generic = explain({ message: 'something else' });
    for (const code of raised) expect(explain({ message: code }), code).not.toBe(generic);
    expect(explain({ message: 'too many slides' })).toContain(String(SLIDE_LIMIT));
    for (const odd of [null, undefined, {}, 'x']) expect(explain(odd)).toBe(generic);
  });

  it('ჟურნალის ჩანაწერებს აქვს სახელი და იკითხება', () => {
    const logged = new Set([...SQL.matchAll(/'(slide_[a-z]+)'/g)].map((m) => m[1]));
    expect([...logged].sort()).toEqual(['slide_add', 'slide_remove']);
    for (const action of logged) expect(ACTION_NAMES[action], action).toBeTruthy();
    expect(logSubject({ action: 'slide_add', detail: { label: 'Hellven', kind: 'game' } })).toBe('Hellven');
    expect(logSubject({ action: 'slide_remove', detail: {} })).toBe('სლაიდი');
    expect(describeLog({ action: 'slide_add', detail: { kind: 'game' } })).toBe(' — თამაში');
    expect(describeLog({ action: 'slide_remove', detail: { kind: 'event' } })).toBe(' — ივენთი');
  });
});

describe('ტიპი და მისამართი', () => {
  it('სიახლე და თამაში მისამართით, პოსტი და ივენთი ნომრით', () => {
    expect(isSlideRef('game', 'hellven')).toBe(true);
    expect(isSlideRef('news', '2026-12-08-ggi-mzaddeba')).toBe(true);
    expect(isSlideRef('event', ID)).toBe(true);
    expect(isSlideRef('post', ID)).toBe(true);
    for (const [kind, ref] of [['game', ID.toUpperCase()], ['game', '../admin'], ['game', 'a/b'], ['game', ''], ['game', '-abc'], ['news', null], ['event', 'hellven'], ['post', `${ID}x`], ['video', 'hellven'], ['toString', 'x']]) {
      expect(isSlideRef(kind, ref), `${kind}:${ref}`).toBe(false);
    }
    expect(isSlideKind('game')).toBe(true);
    expect(isSlideKind('toString')).toBe(false);
  });
});

describe('ტექსტის შემოკლება', () => {
  it('მოკლე ტექსტი უცვლელია; ხაზები ერთ აბზაცად იკვრება', () => {
    expect(clip('  ერთი\n\nორი   სამი ')).toBe('ერთი ორი სამი');
    for (const odd of [null, undefined, '']) expect(clip(odd)).toBe('');
  });

  it('გრძელი ტექსტი სიტყვის ბოლოზე იჭრება და „…“ ემატება', () => {
    const long = Array.from({ length: 60 }, (_, i) => `სიტყვა${i}`).join(' ');
    const cut = clip(long, 100);
    expect([...cut].length).toBeLessThanOrEqual(101);
    expect(cut.endsWith('…')).toBe(true);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    expect(/სიტყვა\d+…$/.test(cut)).toBe(true); // სიტყვა შუაში არ წყდება
    expect(clip('ა'.repeat(300), 100)).toBe(`${'ა'.repeat(100)}…`);
    expect(clip('ერთი, ორი, სამი, ოთხი', 11)).toBe('ერთი, ორი…');
  });
});

describe('სტრიქონი → სლაიდი', () => {
  it('თამაში: ყდა, ჟანრი და დეველოპერი, გვერდი და მაღაზია', () => {
    expect(view({ kind: 'game', ref: 'hellven', data: null })).toEqual({
      kind: 'game', ref: 'hellven', name: 'თამაში', meta: 'Platformer · Anti-Gaming Studio', title: 'Hellven', text: 'გადაერთე სამოთხესა და ჯოჯოხეთს შორის.', image: '/img/games/hellven.webp',
      buttons: [{ label: 'თამაშის გვერდი', href: '/games/hellven/' }, { label: 'itch.io ↗', href: 'https://anti-gaming.itch.io/hellven', out: true }],
    });
  });

  it('თამაში საეჭვო მაღაზიის ბმულით: მეორე ღილაკი არ ჩანს', () => {
    const odd = { news: {}, games: { hellven: { ...catalog.games.hellven, storeUrl: 'javascript:alert(1)' } } };
    expect(view({ kind: 'game', ref: 'hellven' }, { catalog: odd }).buttons).toEqual([{ label: 'თამაშის გვერდი', href: '/games/hellven/' }]);
  });

  it('სიახლე: თარიღი, სათაური, მოკლე ტექსტი; სურათის გარეშე', () => {
    const v = view({ kind: 'news', ref: '2026-12-08-ggi-mzaddeba' });
    expect(v).toMatchObject({ kind: 'news', name: 'სიახლე', title: 'ggi.ge მზადდება', text: 'რა იქნება აქ.', image: null, buttons: [{ label: 'წაიკითხე', href: '/news/2026-12-08-ggi-mzaddeba/' }] });
    expect(v.meta).toMatch(/2026/);
  });

  it('ივენთი: თარიღი და ადგილი, ყდა ჩვენი ყუთიდან, ბილეთის ღილაკი ფასით', () => {
    const v = view(eventRow());
    expect(v).toMatchObject({
      kind: 'event', name: 'ივენთი', title: 'GGI Winter Jam', text: '48 საათი, ერთი თემა.', image: `${SB}/storage/v1/object/public/event-media/${ID}/${ID}.webp`,
      buttons: [{ label: 'ივენთის გვერდი', href: `/events/view/?id=${ID}` }, { label: 'ბილეთი · 25 ₾-დან ↗', href: 'https://tkt.ge/event/12345', out: true }],
    });
    expect(v.meta).toMatch(/ · თბილისი$/);
  });

  it('ივენთი: დასრულებულზე, ბმულის გარეშე ან საეჭვო ბმულით ბილეთის ღილაკი არ ჩანს; უცხო ყდა არ იტვირთება', () => {
    expect(view(eventRow(), { today: '2026-12-22' }).buttons).toHaveLength(1);
    expect(view(eventRow({ ticket_url: null })).buttons).toHaveLength(1);
    expect(view(eventRow({ ticket_url: 'javascript:alert(1)' })).buttons).toHaveLength(1);
    expect(view(eventRow({ ticket_price: null })).buttons[1].label).toBe('ბილეთი ↗');
    expect(view(eventRow({ cover: 'https://evil.example/x.png' })).image).toBeNull();
    expect(view(eventRow({ cover: null })).image).toBeNull();
    expect(view(eventRow(), { supabaseUrl: '' }).image).toBeNull();
  });

  it('პოსტი: ტიპი და ავტორი; სახელის გარეშე მეტსახელი', () => {
    expect(view(postRow())).toMatchObject({ kind: 'post', name: 'პოსტი', meta: 'დევლოგი · გეიმერი', title: 'პირველი თამაშის გაკვეთილები', image: null, buttons: [{ label: 'წაიკითხე', href: `/posts/view/?id=${ID}` }] });
    expect(view(postRow({ display_name: '' })).meta).toBe('დევლოგი · @gamer_one');
    expect(view(postRow({ kind: 'toString', display_name: null, username: null })).meta).toBe('');
  });

  it('რაც ვერ იხსნება, სლაიდად არ იქცევა', () => {
    for (const row of [null, {}, { kind: 'video', ref: 'x' }, { kind: 'game', ref: 'unknown-game' }, { kind: 'news', ref: 'unknown-news' }, { kind: 'game', ref: 'toString' }, { kind: 'game', ref: '../x' },
      { kind: 'event', ref: ID, data: null }, { kind: 'event', ref: ID, data: { title: ' ' } }, { kind: 'post', ref: 'hellven', data: { title: 'x' } }, { kind: 'post', ref: ID, data: 'x' }]) {
      expect(view(row), JSON.stringify(row)).toBeNull();
    }
    expect(view({ kind: 'game', ref: 'hellven' }, { catalog: null })).toBeNull();
  });

  it('გრძელი ტექსტი სლაიდში მოკლდება', () => {
    const v = view(postRow({ text: 'სიტყვა '.repeat(80) }));
    expect([...v.text].length).toBeLessThanOrEqual(171);
    expect(v.text.endsWith('…')).toBe(true);
  });
});

describe('ადმინის ფორმა', () => {
  it('სწორი არჩევანი → add_slide-ის არგუმენტები', () => {
    expect(slideArgs('game', 'hellven', ' Hellven ')).toEqual({ args: { p_kind: 'game', p_ref: 'hellven', p_label: 'Hellven' } });
    expect(slideArgs('event', ID, 'არ გამოიყენება')).toEqual({ args: { p_kind: 'event', p_ref: ID, p_label: null } });
    expect(slideArgs('post', ID)).toEqual({ args: { p_kind: 'post', p_ref: ID, p_label: null } });
  });

  it('არასწორი არჩევანი ბაზამდე არ მიდის', () => {
    for (const [kind, ref, label] of [['', 'hellven', 'Hellven'], ['video', 'hellven', 'Hellven'], ['game', '', 'Hellven'], ['game', 'hellven', ''], ['game', 'hellven', 'x'], ['game', 'hellven', 'ა'.repeat(161)],
      ['event', 'hellven', null], ['news', ID.toUpperCase(), 'სიახლე']]) {
      const res = slideArgs(kind, ref, label);
      expect(res.args, `${kind}:${ref}:${label}`).toBeUndefined();
      expect(res.error).toBeTruthy();
    }
  });
});
