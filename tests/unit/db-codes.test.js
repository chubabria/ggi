// ბაზა ტექსტს არ წერს, მხოლოდ კოდებს (ორენოვანი საიტი, ეტაპი 5B): შეცდომა = კოდი, შეტყობინება = kind + data,
// უარის მიზეზი და ბეჯი = კოდი. ტექსტს საიტი ირჩევს ლექსიკონიდან (src/i18n/ka.js, en.js). ეს ტესტი SQL-ს კითხულობს
// (supabase/schema.sql + migrations, კომენტარების გარეშე) და ამოწმებს, რომ ყველა კოდს ორივე ენაზე აქვს ტექსტი და რომ
// ბაზაში ახალი ქართული ტექსტი არ გაჩნდა.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import ka from '../../src/i18n/ka.js';
import en from '../../src/i18n/en.js';
import { locale } from '../../src/i18n/index.js';
import { noticeView } from '../../src/lib/notices.js';
import { DECLINE_REASONS } from '../../src/lib/publishers.js';
import { BADGES } from '../../src/lib/levels.js';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILES = [['schema.sql', new URL('../../supabase/schema.sql', import.meta.url)],
  ...fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => [f, new URL(f, DIR)])];
const GEO = /[Ⴀ-ჿ]/;

// SQL → კოდი კომენტარების გარეშე + სტრიქონული ლიტერალები ('...', '' = ერთი ბრჭყალი) ხაზის ნომრით.
function scan(src) {
  let code = '';
  let bare = ''; // იგივე, ლიტერალების შიგთავსი ჰარებითაა (ინდექსები ემთხვევა)
  const strings = [];
  let i = 0;
  let line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '-' && src[i + 1] === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2; line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue; }
    if (c === "'") {
      let j = i + 1;
      let v = '';
      while (j < src.length) {
        if (src[j] === "'" && src[j + 1] === "'") { v += "'"; j += 2; continue; }
        if (src[j] === "'") break;
        v += src[j++];
      }
      strings.push({ value: v, line, at: code.length });
      code += src.slice(i, j + 1);
      bare += `'${' '.repeat(j - i - 1)}'`;
      line += (v.match(/\n/g) || []).length;
      i = j + 1;
      continue;
    }
    if (c === '\n') line++;
    code += c;
    bare += c;
    i++;
  }
  return { code, bare, strings };
}
const SQL = FILES.map(([name, url]) => ({ name, ...scan(fs.readFileSync(url, 'utf8')) }));
const all = (re) => SQL.flatMap((f) => [...f.code.matchAll(re)].map((m) => ({ file: f.name, m })));

describe('ბაზაში ქართული ტექსტი არ არის', () => {
  // დაშვებული: 019-ის სახელების სიტყვები (სახელი წევრისაა, ენას 025 ირჩევს), 018-ის დემო გამომცემლების აღწერა
  // (გამომცემლის საკუთარი ტექსტი, მისი ენით: publishers.lang = 'ka') და 021-ის raise notice (მხოლოდ SQL Editor-ში ჩანს).
  const ALLOWED = {
    '019_random_names.sql': (s, f) => f.bare.lastIndexOf('create function public.name_words', s.at) > f.bare.lastIndexOf('$$;', s.at),
    '018_publishers.sql': (s, f) => f.bare.lastIndexOf('insert into public.publishers (slug', s.at) > f.bare.lastIndexOf(';', s.at),
    // 030: თანხმობის წინადადება ორივე ენაზე. ბაზაშია, რადგან ზუსტად ნაჩვენები ტექსტი უნდა შეინახოს.
    '030_news_subscribe.sql': (s, f) => f.bare.lastIndexOf('insert into public.mail_topics', s.at) > f.bare.lastIndexOf(';', s.at),
    '021_instant_transfer.sql': (s, f) => /raise notice\s*$/.test(f.bare.slice(0, s.at)),
  };
  it('ქართული ლიტერალი მხოლოდ დაშვებულ ადგილებშია', () => {
    const bad = SQL.flatMap((f) => f.strings.filter((s) => GEO.test(s.value) && !ALLOWED[f.name]?.(s, f)).map((s) => `${f.name}:${s.line}: ${s.value.slice(0, 60)}`));
    expect(bad).toEqual([]);
  });

  it('სკანერი ქართულს პოულობს (დაშვებული ადგილები ცარიელი არ არის)', () => {
    const found = SQL.filter((f) => f.strings.some((s) => GEO.test(s.value))).map((f) => f.name);
    expect(found).toEqual(expect.arrayContaining(['019_random_names.sql', '018_publishers.sql']));
  });
});

describe('შეცდომები კოდებია', () => {
  const codes = [...new Set(all(/raise exception\s+'([^']*)'/g).map((x) => x.m[1]))];
  it('ყველა raise exception = მოკლე ლათინური კოდი (საიტი მას ლექსიკონის ტექსტად თარგმნის)', () => {
    expect(codes.length).toBeGreaterThan(50);
    expect(codes.filter((c) => !/^[a-z][a-z_ ]{1,40}[a-z]$/.test(c))).toEqual([]);
  });
  it('raise exception ყოველთვის ლიტერალია (ფორმატის ან ცვლადის გარეშე)', () => {
    expect(all(/raise exception\s+(?!')(\S+)/g).map((x) => `${x.file}: ${x.m[0]}`)).toEqual([]);
  });
});

describe('შეტყობინებები: kind + data', () => {
  // insert into public.notifications (user_id, kind, data) … : ლიტერალები სვეტების სიასა და data-ს (jsonb_build_object) შორის = kind.
  const kinds = [...new Set(all(/insert into public\.notifications\s*\(user_id, kind, data\)([\s\S]*?)jsonb_build_object/g)
    .flatMap((x) => [...x.m[1].matchAll(/'([^']*)'/g)].map((k) => k[1])))].sort();
  const answers = all(/p_answer not in \(([^)]*)\)/g).flatMap((x) => [...x.m[1].matchAll(/'([^']*)'/g)].map((k) => k[1]));
  const keys = kinds.flatMap((k) => (k === 'pitch_answer' ? [...new Set(answers)].map((a) => `nt.k.${a}`) : [`nt.k.${k}`]));

  it('ბაზის ყველა შეტყობინების ტიპი ცნობილია', () => {
    expect(kinds).toEqual(['pitch_answer', 'pitch_approved', 'pitch_returned', 'pitch_sent', 'review_hidden', 'review_restored']);
    expect([...new Set(answers)].sort()).toEqual(['declined', 'interested', 'more_info']);
  });

  it('თითო ტიპს (და გამომცემლის თითო პასუხს) ორივე ლექსიკონში აქვს სათაური', () => {
    for (const k of keys) {
      expect(ka[k], `ka ${k}`).toBeTruthy();
      expect(en[k], `en ${k}`).toBeTruthy();
    }
  });

  it('თითო ტიპი ორივე ენაზე საკუთარი ტექსტით ჩანს (არა ზოგადი „შეტყობინება“), ინგლისურში ქართულის გარეშე', () => {
    const data = { game: 'hellven', publisher: 'Quietfox', count: 2, reason: 'genre', note: '' };
    const list = kinds.flatMap((kind) => (kind === 'pitch_answer' ? answers.map((answer) => ({ kind, data: { ...data, answer } })) : [{ kind, data }]));
    const games = { hellven: 'Hellven' };
    for (const n of list) {
      const enView = noticeView({ id: 1, ...n, created_at: '2026-12-01T10:00:00Z' }, { games, loc: locale('en') });
      const kaView = noticeView({ id: 1, ...n, created_at: '2026-12-01T10:00:00Z' }, { games, loc: locale('ka') });
      expect(enView.title, n.kind).not.toBe(en['nt.k.other']);
      expect(kaView.title, n.kind).not.toBe('შეტყობინება');
      expect(`${enView.title} ${enView.text}`, n.kind).not.toMatch(GEO);
      expect(kaView.title, n.kind).toMatch(GEO);
    }
  });
});

describe('უარის მიზეზი და ბეჯი: კოდები', () => {
  it('გამომცემლის უარის მიზეზები (pub_decline_reasons) = DECLINE_REASONS, ორივე ენით', () => {
    const [x] = all(/function public\.pub_decline_reasons\(\)[\s\S]*?array\[([^\]]*)\]/g);
    const db = [...x.m[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    expect(db.sort()).toEqual(Object.keys(DECLINE_REASONS).sort());
    for (const k of db) {
      expect(DECLINE_REASONS[k].ka, k).toMatch(GEO);
      expect(DECLINE_REASONS[k].en, k).toMatch(/^[\x20-\x7E’]+$/);
    }
  });

  it('ბაზის მიცემული ბეჯები (user_badges-ში ლიტერალით) კატალოგშია და ორივე ლექსიკონშია', () => {
    const ids = [...new Set(all(/insert into public\.user_badges \(user_id, badge\) values \([^,]+,\s*'([^']+)'\)/g).map((x) => x.m[1]))].sort();
    expect(ids).toEqual(['first_review', 'tester']);
    for (const id of ids) {
      expect(Object.hasOwn(BADGES, id), id).toBe(true);
      for (const f of ['name', 'text']) {
        expect(ka[`badge.${id}.${f}`], `ka ${id}.${f}`).toBeTruthy();
        expect(en[`badge.${id}.${f}`], `en ${id}.${f}`).toBeTruthy();
      }
    }
  });
});
