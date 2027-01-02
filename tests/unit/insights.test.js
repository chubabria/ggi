// ადმინის ანალიტიკის გამოთვლები და სახელები (src/lib/insights.js): რიცხვები, ძაბრი, ცხრილები, დასკვნები.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PERIODS, periodOf, SECTIONS, sectionName, EVENTS, FUNNELS, GROUPS, FEATURES, pct, pctText, barWidth, niceMax, fmtDuration, shortDate, fillDays,
  funnelView, eventRows, sectionRows, memberPath, featureRows, STATE_NAMES, highlights, MIN_SAMPLE, explainVisits,
} from '../../src/lib/insights.js';
import { FUNNELS as SERVER_FUNNELS, PERIODS as SERVER_PERIODS } from '../../supabase/functions/admin-analytics/index.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe('შეთანხმება საიტთან და სერვერულ ფუნქციასთან', () => {
  it('პერიოდები იგივეა, რაც ფუნქციაში', () => {
    expect(PERIODS).toEqual(SERVER_PERIODS);
  });

  it('ძაბრების გასაღებები, რიგი და ნაბიჯების რაოდენობა იგივეა, რაც ფუნქციაში', () => {
    expect(Object.keys(FUNNELS)).toEqual(SERVER_FUNNELS.map((f) => f.key));
    for (const f of SERVER_FUNNELS) expect(FUNNELS[f.key].steps.length, f.key).toBe(f.steps.length);
  });

  it('სახელი აქვს ყველა მოვლენას, რომელსაც საიტი აგზავნის, და არც ერთ ზედმეტს', () => {
    const sent = new Set();
    for (const file of walk(path.join(ROOT, 'src')).filter((f) => /\.(astro|js)$/.test(f))) {
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/\bcapture\('([a-z_]+)'/g)) sent.add(m[1]);
    }
    expect(sent.size).toBeGreaterThan(10);
    expect(Object.keys(EVENTS).sort()).toEqual([...sent].sort());
  });

  it('სახელი აქვს საიტის ყველა განყოფილებას', () => {
    const tops = fs.readdirSync(path.join(ROOT, 'src/pages')).map((n) => n.replace(/\.astro$/, '')).filter((n) => !['index', '404', 'admin', 'unsubscribe', 'subscribe', 'studio-answer'].includes(n));
    expect(Object.keys(SECTIONS).filter(Boolean).sort()).toEqual([...new Set(tops)].sort());
    expect(SECTIONS['']).toBe('მთავარი');
  });

  it('ყველა სახელი ქართულია და ცარიელი არ არის', () => {
    const names = [...Object.values(SECTIONS), ...Object.values(EVENTS), ...Object.values(GROUPS), ...Object.values(FEATURES).map((f) => f.name),
      ...Object.values(FUNNELS).flatMap((f) => [f.name, ...f.steps])];
    for (const n of names) expect(n, n).toMatch(/[ა-ჰ]/);
    for (const f of Object.values(FEATURES)) expect(GROUPS[f.group]).toBeTruthy();
  });
});

describe('რიცხვები', () => {
  it('periodOf: მხოლოდ ნებადართული პერიოდი, სხვა ყველაფერი 30', () => {
    expect(periodOf('7')).toBe(7);
    expect(periodOf(90)).toBe(90);
    for (const bad of ['', '8', null, undefined, 'x', -7, 365]) expect(periodOf(bad)).toBe(30);
  });

  it('pct: მთელი პროცენტი; ნულოვან მთელზე null და ტირე', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(2, 3)).toBe(67);
    expect(pct(0, 5)).toBe(0);
    expect(pct(5, 0)).toBeNull();
    expect(pct('x', 4)).toBe(0);
    expect(pctText(1, 4)).toBe('25%');
    expect(pctText(1, 0)).toBe('—');
  });

  it('barWidth: ნული არ იხატება, პატარა მნიშვნელობა მაინც ჩანს', () => {
    expect(barWidth(0, 100)).toBe(0);
    expect(barWidth(1, 1000)).toBe(2);
    expect(barWidth(50, 100)).toBe(50);
    expect(barWidth(100, 100)).toBe(100);
    expect(barWidth(5, 0)).toBe(0);
    expect(barWidth(-3, 10)).toBe(0);
  });

  it('niceMax: მრგვალი ზღვარი მაქსიმუმის ზემოთ, შუა ნიშნული მთელია', () => {
    expect([0, 1, 4, 5, 7, 9, 10, 11, 25, 45, 99, 100, 101, 780].map(niceMax)).toEqual([4, 4, 4, 5, 10, 10, 10, 20, 40, 50, 100, 100, 200, 1000]);
    for (const n of [1, 3, 7, 12, 36, 250, 1234]) { expect(niceMax(n)).toBeGreaterThanOrEqual(n); expect(niceMax(n) % 2 === 0 || niceMax(n) === 5).toBe(true); }
  });

  it('fmtDuration', () => {
    expect(fmtDuration(0)).toBe('—');
    expect(fmtDuration(null)).toBe('—');
    expect(fmtDuration(45.4)).toBe('45 წმ');
    expect(fmtDuration(60)).toBe('1 წთ');
    expect(fmtDuration(125)).toBe('2 წთ 5 წმ');
    expect(fmtDuration(3600)).toBe('1 სთ');
    expect(fmtDuration(4080)).toBe('1 სთ 8 წთ');
  });

  it('shortDate', () => {
    expect(shortDate('2026-12-09')).toBe('09.12');
    expect(shortDate('2026-01-31T00:00:00Z')).toBe('31.01');
    expect(shortDate('')).toBe('');
    expect(shortDate(null)).toBe('');
  });

  it('fillDays: სრული რიგი დღეების, გამოტოვებული დღე ნულია', () => {
    const out = fillDays([{ day: '2026-12-08', views: 3, visitors: 2, sessions: 2 }, { day: '2026-12-09', views: 25, visitors: 2, sessions: 3 }], 7, new Date('2026-12-09T15:00:00Z'));
    expect(out.map((d) => d.day)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
    expect(out.map((d) => d.visitors)).toEqual([0, 0, 0, 0, 0, 2, 2]);
    expect(out.at(-1)).toEqual({ day: '2026-12-09', views: 25, visitors: 2, sessions: 3 });
    expect(fillDays(null, 30, new Date('2026-12-09T00:00:00Z'))).toHaveLength(30);
    expect(fillDays([], 90, new Date('2026-03-01T00:00:00Z'))[0].day).toBe('2025-12-02');
  });
});

describe('ძაბრი', () => {
  it('წილები პირველი და წინა ნაბიჯიდან, დანაკარგი და ყველაზე ცუდი ნაბიჯი', () => {
    const v = funnelView('post', [40, 10, 4]);
    expect(v.name).toBe('პოსტის დაწერა');
    expect(v.rows.map((r) => r.name)).toEqual(FUNNELS.post.steps);
    expect(v.rows.map((r) => r.n)).toEqual([40, 10, 4]);
    expect(v.rows.map((r) => r.ofFirst)).toEqual([100, 25, 10]);
    expect(v.rows.map((r) => r.ofPrev)).toEqual([null, 25, 40]);
    expect(v.rows.map((r) => r.lost)).toEqual([0, 30, 6]);
    expect(v.worst).toBe(1);
    expect([v.start, v.done]).toEqual([40, 4]);
  });

  it('თუ არავინ დაკარგულა ან ძაბრი ცარიელია, ყველაზე ცუდი ნაბიჯი არ არის', () => {
    expect(funnelView('news', [5, 5]).worst).toBeNull();
    const empty = funnelView('video', [0, 0, 0]);
    expect(empty.worst).toBeNull();
    expect(empty.rows.map((r) => r.ofFirst)).toEqual([null, null, null]);
    expect(funnelView('news', null).rows).toEqual([]);
  });

  it('არეული ან უცნობი მონაცემი გვერდს არ ტეხავს', () => {
    const v = funnelView('nope', ['7', 'x', -2, 9]);
    expect(v.name).toBe('nope');
    expect(v.rows.map((r) => r.n)).toEqual([7, 0, 0, 9]);
    expect(v.rows[3].lost).toBe(0);
    expect(v.rows[1].name).toBe('ნაბიჯი 2');
  });
});

describe('ვიზიტების ცხრილები', () => {
  it('eventRows: ყველა ჩვენი მოვლენა ჩანს, გამოუყენებელი ნულით; უცნობი თავისი სახელით', () => {
    const rows = eventRows([{ event: 'comment_add', total: 2, visitors: 1 }, { event: 'filter', total: 5, visitors: 3 }, { event: 'mystery', total: 1, visitors: 1 }]);
    expect(rows).toHaveLength(Object.keys(EVENTS).length + 1);
    expect(rows[0]).toMatchObject({ event: 'filter', total: 5, visitors: 3, name: EVENTS.filter });
    expect(rows.find((r) => r.event === 'mystery')).toMatchObject({ name: 'mystery', unknown: true });
    expect(rows.filter((r) => r.total === 0)).toHaveLength(Object.keys(EVENTS).length - 2);
    expect(eventRows(null).every((r) => r.total === 0)).toBe(true);
  });

  it('sectionRows: აერთიანებს ნახვებს, დროს, სქროლს და გასვლებს; ცნობილი განყოფილება ნულითაც ჩანს', () => {
    const rows = sectionRows(
      [{ section: '', views: 10, visitors: 4 }, { section: 'games', views: 12, visitors: 3 }, { section: 'weird', views: 1, visitors: 1 }],
      [{ section: 'games', seconds: 41.6, scroll: 0.734, leaves: 9 }, { section: '', seconds: 12, scroll: 1.4, leaves: 3 }, { section: 'news', seconds: 0, scroll: 0, leaves: 0 }],
      [{ section: 'games', exits: 3 }, { section: 'gone', exits: 1 }]);
    expect(rows[0]).toEqual({ section: 'games', name: 'თამაშები', views: 12, visitors: 3, seconds: 41.6, scroll: 73, exits: 3 });
    expect(rows[1]).toMatchObject({ section: '', name: 'მთავარი', views: 10, scroll: 100 });
    expect(rows.find((r) => r.section === 'weird')).toMatchObject({ name: '/weird/', views: 1 });
    expect(rows.find((r) => r.section === 'gone')).toMatchObject({ views: 0, exits: 1 });
    expect(rows.find((r) => r.section === 'news')).toMatchObject({ views: 0, scroll: null });
    for (const s of Object.keys(SECTIONS)) expect(rows.some((r) => r.section === s), s).toBe(true);
    expect(sectionName('admin')).toBe('გუნდის გვერდი');
    expect(sectionRows().some((r) => r.section === 'admin')).toBe(false);
  });
});

describe('წევრები', () => {
  const members = { total: 20, new_7: 2, new_30: 5, profile: 8, browsed: 12, reacted: 6, wrote: 3, any: 13, active_30: 4 };

  it('memberPath: ყოველი სტრიქონი ყველა წევრის წილია; idle = ვინც არაფერი გააკეთა', () => {
    const p = memberPath(members);
    expect(p.total).toBe(20);
    expect(p.idle).toBe(7);
    expect(p.rows.map((r) => [r.key, r.n, r.share])).toEqual([['profile', 8, 40], ['browsed', 12, 60], ['reacted', 6, 30], ['wrote', 3, 15], ['any', 13, 65], ['active_30', 4, 20]]);
    expect(memberPath().rows.every((r) => r.n === 0 && r.share === null)).toBe(true);
    expect(memberPath({ total: 1, any: 5 }).idle).toBe(0);
  });

  it('featureRows: გამოუყენებელი, მიძინებული და ცოცხალი ფიჩერი', () => {
    const rows = featureRows([
      { key: 'reviews', group: 'write', total: 4, d30: 2, d7: 1, users: 3, last: '2026-12-08T10:00:00Z' },
      { key: 'events', group: 'write', total: 2, d30: 0, d7: 0, users: 1, last: '2026-09-01T10:00:00Z' },
      { key: 'claims', group: 'react', total: 0, d30: 0, d7: 0, users: 0, last: null },
      { key: 'brand_new', group: 'react', total: 1, d30: 1, d7: 1, users: 1, last: null },
    ]);
    expect(rows.map((r) => r.state)).toEqual(['used', 'stale', 'unused', 'used']);
    expect(rows[0]).toMatchObject({ name: FEATURES.reviews.name, group: 'write', users: 3 });
    expect(rows[3]).toMatchObject({ name: 'brand_new', group: 'react' });
    expect(STATE_NAMES.unused).toMatch(/არავის/);
    expect(featureRows(null)).toEqual([]);
  });
});

describe('დასკვნები', () => {
  const stats = {
    members: { total: 20, any: 13 },
    features: [
      { key: 'reviews', total: 4, d30: 2, users: 3 },
      { key: 'events', total: 2, d30: 0, users: 1 },
      { key: 'claims', total: 0, d30: 0, users: 0 },
    ],
  };
  const visits = {
    totals: { sessions: 30, views: 90, visitors: 22, bounces: 9, members: 4 },
    sections: [{ section: 'games', views: 50, visitors: 20 }],
    leave: [],
    exits: [{ section: 'games', exits: 12 }, { section: '', exits: 4 }],
    events: [{ event: 'filter', total: 9, visitors: 5 }],
    funnels: [{ key: 'post', steps: [40, 10, 4] }, { key: 'store', steps: [20, 1] }, { key: 'news', steps: [2, 0] }],
  };

  it('წევრები: რამდენმა გააკეთა რამე, რა არ გამოუყენებია არავის', () => {
    const out = highlights({ stats });
    expect(out.map((x) => x.kind)).toEqual(['members', 'unused', 'stale']);
    expect(out[0].text).toContain('20 წევრიდან 13-მა (65%)');
    expect(out[0].text).toContain('7 მხოლოდ დარეგისტრირდა');
    expect(out[1].text).toContain(FEATURES.claims.name);
    expect(out[2].text).toContain(FEATURES.events.name);
  });

  it('ვიზიტები: ყველაზე მტკივნეული ნაბიჯი, გასვლის ადგილი და გამოუყენებელი მოქმედებები', () => {
    const out = highlights({ visits });
    expect(out.map((x) => x.kind)).toEqual(['drop', 'exit', 'quiet']);
    // „თამაშიდან მაღაზიაში“: 20-დან 1 (5%) უარესია, ვიდრე პოსტის 40-დან 10 (25%); news ძალიან ცოტაა და არ ითვლება
    expect(out[0].text).toContain(FUNNELS.store.name);
    expect(out[0].text).toContain('20-დან მხოლოდ 1');
    expect(out[1].text).toContain('თამაშები');
    expect(out[1].text).toContain('30 ვიზიტიდან 12');
    expect(out[2].text).toContain(EVENTS.post_create);
    expect(out[2].text).not.toContain(EVENTS.filter);
  });

  it('ცოტა მონაცემზე დასკვნას არ აკეთებს და ამას ამბობს', () => {
    const few = { ...visits, totals: { ...visits.totals, sessions: MIN_SAMPLE - 1 }, funnels: [{ key: 'post', steps: [4, 1, 0] }] };
    expect(highlights({ visits: few }).map((x) => x.kind)).toEqual(['few']);
    expect(highlights()).toEqual([]);
    expect(highlights({ stats: { members: { total: 0 }, features: [] } })).toEqual([]);
  });
});

describe('explainVisits', () => {
  it('დაყენების შეცდომებს ინსტრუქცია ახლავს, დანარჩენს არა', () => {
    for (const code of ['not configured', 'missing', 'posthog key']) expect(explainVisits(code).setup, code).toBe(true);
    expect(explainVisits('gateway').text).toContain('Verify JWT with legacy secret');
    for (const code of ['gateway', 'posthog busy', 'posthog failed', 'forbidden', 'not signed in', '', undefined]) {
      expect(explainVisits(code).setup, String(code)).toBeFalsy();
      expect(explainVisits(code).text).toMatch(/[ა-ჰ]/);
    }
  });
});
