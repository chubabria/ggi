import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseJsonLd, parseGreenhouse, parseLever, parseLinks, parseSource, keepLocal, normalize, mergeJobs, jobId } from '../../scripts/lib/jobs.mjs';

const html = fs.readFileSync(new URL('../fixtures/careers.html', import.meta.url), 'utf8');
const BASE = 'https://studio.example/careers/';

describe('JobPosting (JSON-LD)', () => {
  const jobs = parseJsonLd(html, BASE);
  it('პოულობს ვაკანსიებს, გაფუჭებულ ბლოკს და უვარგის ჩანაწერებს გამოტოვებს', () => {
    expect(jobs.map((j) => j.title)).toEqual(['Senior Unity Developer', 'QA & Tools Engineer', 'Remote Artist']);
  });
  it('ბმულს სრულ მისამართად აქცევს და ადგილს კითხულობს', () => {
    expect(jobs[0]).toEqual({ title: 'Senior Unity Developer', url: 'https://studio.example/careers/unity-dev', location: 'Tbilisi, GE' });
    expect(jobs[1].location).toBe('Berlin, Germany');
    expect(jobs[2].location).toBe('დისტანციური');
  });
  it('სათაურში HTML არ რჩება', () => { for (const j of jobs) expect(j.title).not.toMatch(/[<>]/); });
  it('ცარიელ გვერდზე ცარიელი სია', () => expect(parseJsonLd('<html></html>', BASE)).toEqual([]));
});

describe('ბმულებით ამოკრეფა', () => {
  const jobs = parseLinks(html, BASE, '^https://studio\\.example/careers/.+');
  it('იღებს მხოლოდ შაბლონთან დამთხვეულ ბმულებს იმავე საიტიდან', () => {
    expect(jobs).toEqual([
      { title: 'Senior Unity Developer', url: 'https://studio.example/careers/unity-dev', location: '' },
      { title: 'Remote Artist', url: 'https://studio.example/careers/artist', location: '' },
    ]);
  });
});

describe('ბმული, რომელიც მთელი ბარათია', () => {
  const card = (inner) => `<a class="position_link" href="/georgia/hr/547">${inner}</a>`;
  const P = '^https://jobs\\.example/georgia/';
  const long = 'At least 2+ years of experience in the position of HRM/HR Generalist/People Partner in an IT company; understanding of processes.';
  it('სათაურად იღებს ტექსტის პირველ ნაწილს და არა აღწერას', () => {
    const html = card(`<div class="icon"><svg><path d="M1,2"/></svg><span></span></div><div><span class="name">HR People Partner</span> <span class="geo">Tbilisi</span></div><p>${long}</p>`);
    const [j] = parseLinks(html, 'https://jobs.example/georgia', P);
    expect(j).toEqual({ title: 'HR People Partner', url: 'https://jobs.example/georgia/hr/547', location: '' });
    expect(Object.keys(j)).toEqual(['title', 'url', 'location']);
  });
  it('სათაურის ტეგი (h1–h6) სჯობს პირველ ნაწილს', () => {
    const html = card(`<span>ახალი</span><h3>Vice President of <b>Product</b></h3><p>Tbilisi</p><p>${long}</p>`);
    expect(parseLinks(html, 'https://jobs.example/georgia', P)[0].title).toBe('Vice President of Product');
  });
  it('მოკლე ბმული უცვლელია, შიგნით ტეგებითაც', () => {
    const html = '<a href="/georgia/x/1">Senior <span>Unity</span> Developer (Tbilisi)</a>';
    expect(parseLinks(html, 'https://jobs.example/georgia', P)[0].title).toBe('Senior Unity Developer (Tbilisi)');
  });
  it('ქალაქის ფილტრი მთელ ბარათს უყურებს; ფაილში კი მხოლოდ სათაური ხვდება', () => {
    const html = card(`<div><span>HR People Partner</span> <span>Tbilisi</span></div><p>${long}</p>`)
      + `<a href="/georgia/art/9"><div><span>Concept Artist</span> <span>Malta</span></div><p>${long}</p></a>`;
    const jobs = parseLinks(html, 'https://jobs.example/georgia', P);
    expect(jobs.map((x) => x.title)).toEqual(['HR People Partner', 'Concept Artist']);
    const kept = normalize('g5', keepLocal(jobs, 'Tbilisi|თბილისი'));
    expect(kept.map((x) => x.title)).toEqual(['HR People Partner']);
    expect(JSON.stringify(kept)).not.toContain('years of experience');
  });
});

describe('Greenhouse და Lever', () => {
  it('Greenhouse', () => {
    const data = { jobs: [{ title: 'Game Designer', absolute_url: 'https://boards.greenhouse.io/x/jobs/1', location: { name: 'Tbilisi, Georgia' } }, { title: 'No url' }] };
    expect(parseGreenhouse(data)).toEqual([{ title: 'Game Designer', url: 'https://boards.greenhouse.io/x/jobs/1', location: 'Tbilisi, Georgia' }]);
    expect(parseGreenhouse({})).toEqual([]);
  });
  it('Lever', () => {
    const data = [{ text: '3D Artist', hostedUrl: 'https://jobs.lever.co/x/1', categories: { location: 'Batumi' } }, { text: 'x', hostedUrl: 'ftp://x' }];
    expect(parseLever(data)).toEqual([{ title: '3D Artist', url: 'https://jobs.lever.co/x/1', location: 'Batumi' }]);
    expect(parseLever({ error: 'not found' })).toEqual([]);
  });
  it('parseSource ტიპით ირჩევს და უცნობ ტიპზე ჩერდება', () => {
    expect(parseSource({ type: 'jsonld', url: BASE }, html)).toHaveLength(3);
    expect(parseSource({ type: 'lever' }, '[]')).toEqual([]);
    expect(() => parseSource({ type: 'magic' }, '')).toThrow();
    expect(() => parseSource({ type: 'greenhouse' }, '<html>not json</html>')).toThrow();
  });
});

describe('ადგილობრივი ვაკანსიების გაფილტვრა', () => {
  const jobs = parseJsonLd(html, BASE);
  it('match-ის გარეშე ყველაფერი რჩება', () => expect(keepLocal(jobs)).toHaveLength(3));
  it('რჩება მხოლოდ საქართველოს ვაკანსიები', () => {
    expect(keepLocal(jobs, 'Tbilisi|Georgia|თბილისი').map((j) => j.title)).toEqual(['Senior Unity Developer']);
  });
  it('სათაურშიც ეძებს', () => {
    expect(keepLocal([{ title: 'Artist (Tbilisi)', location: '' }], 'tbilisi')).toHaveLength(1);
  });
});

describe('ნორმალიზება', () => {
  const j = (n) => ({ title: `Job ${n}`, url: `https://s.example/${n}`, location: '' });
  it('დუბლიკატებს შლის, ლიმიტს იცავს, id მდგრადია', () => {
    const out = normalize('studio-a', [j(1), j(1), j(2), j(3)], 2);
    expect(out.map((x) => x.title)).toEqual(['Job 1', 'Job 2']);
    expect(out[0].id).toBe(jobId('studio-a', 'https://s.example/1'));
    expect(out[0].id).toMatch(/^[a-f0-9]{12}$/);
    expect(jobId('studio-b', 'https://s.example/1')).not.toBe(out[0].id);
  });
});

describe('ძველი და ახალი სიის შერწყმა', () => {
  const mk = (studio, n, firstSeen) => ({ ...normalize(studio, [{ title: `Job ${n}`, url: `https://${studio}.example/${n}`, location: '' }])[0], ...(firstSeen ? { firstSeen } : {}) });
  const old = [mk('a', 1, '2026-11-01'), mk('a', 2, '2026-11-05'), mk('b', 1, '2026-11-10'), mk('gone', 1, '2026-10-01')];
  const opts = { today: '2026-12-08', fetched: ['a'], failed: ['b'], configured: ['a', 'b'] };
  const out = mergeJobs(old, [mk('a', 2), mk('a', 3)], opts);
  const titles = (s) => out.filter((x) => x.studio === s).map((x) => x.title);

  it('გამქრალი ვაკანსია ქრება, ახალი ემატება', () => expect(titles('a')).toEqual(['Job 2', 'Job 3']));
  it('ძველის თარიღი ინახება, ახალს დღევანდელი ეწერება', () => {
    expect(out.find((x) => x.title === 'Job 2' && x.studio === 'a').firstSeen).toBe('2026-11-05');
    expect(out.find((x) => x.title === 'Job 3').firstSeen).toBe('2026-12-08');
  });
  it('ვერწაკითხული სტუდიის ვაკანსიები რჩება', () => expect(titles('b')).toEqual(['Job 1']));
  it('წყაროებიდან ამოღებული სტუდია ქრება', () => expect(titles('gone')).toEqual([]));
  it('წარმატებით წაკითხული ცარიელი გვერდი სტუდიის ვაკანსიებს ასუფთავებს', () => {
    expect(mergeJobs(old, [], opts).filter((x) => x.studio === 'a')).toEqual([]);
  });
  it('შედეგი დეტერმინირებულია (ერთი და იგივე შემავალი → ერთი და იგივე ფაილი)', () => {
    expect(mergeJobs(old, [mk('a', 3), mk('a', 2)], opts)).toEqual(out);
  });
});
