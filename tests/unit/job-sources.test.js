import { describe, it, expect } from 'vitest';
import { checkShape, checkPages, setCareersUrl, pageLinks, atsToken } from '../../scripts/lib/job-sources.mjs';

const studio = (o = {}) => ({ slug: 'kolkhi-games', origin: 'georgian', website: 'https://kolkhi.example/', ...o });
const CAREERS = 'https://kolkhi.example/careers';
const own = (o = {}) => ({ studio: 'kolkhi-games', found: '2026-12-09', careersUrl: CAREERS, sources: [{ type: 'links', url: CAREERS, linkPattern: '/careers/.+' }], ...o });
const BOARD = 'https://job-boards.greenhouse.io/kolkhi';
const API = 'https://boards-api.greenhouse.io/v1/boards/kolkhi/jobs';
const ats = (o = {}) => ({ studio: 'kolkhi-games', found: '2026-12-09', careersUrl: BOARD, foundVia: 'https://kolkhi.example/about', sources: [{ type: 'greenhouse', url: API }], ...o });
const careersHtml = '<h1>Careers</h1><a href="/careers/unity-dev">Unity Developer</a><a href="/careers/artist">2D Artist</a><a href="/about">About</a>';
const apiJson = JSON.stringify({ jobs: [{ title: 'Game Designer', absolute_url: 'https://job-boards.greenhouse.io/kolkhi/jobs/1', location: { name: 'Tbilisi' } }, { title: 'Producer', absolute_url: 'https://job-boards.greenhouse.io/kolkhi/jobs/2', location: { name: 'London' } }] });

describe('ფორმა', () => {
  it('სწორი კანდიდატები გადის', () => {
    expect(checkShape(own(), studio())).toEqual([]);
    expect(checkShape(ats(), studio())).toEqual([]);
    expect(checkShape(own({ sources: [] }), studio())).toEqual([]);
  });
  it('უცნობი სტუდია და სტუდია საიტის გარეშე', () => {
    expect(checkShape(own(), undefined).join()).toMatch(/საიტზე არ არის/);
    expect(checkShape(own(), studio({ website: undefined })).join()).toMatch(/საკუთარი საიტი არ უწერია/);
  });
  it('სხვა საიტზე მდებარე კარიერის გვერდს სტუდიის საიტის გვერდი უნდა აბმულებდეს', () => {
    expect(checkShape(ats({ foundVia: undefined }), studio()).join()).toMatch(/foundVia-ში მიუთითე/);
    expect(checkShape(ats({ foundVia: 'https://blog.example.org/post' }), studio()).join()).toMatch(/საკუთარ საიტზე/);
  });
  it('ATS-ის დაფის სახელი კარიერის ბმულში უნდა ეწეროს', () => {
    expect(atsToken({ type: 'greenhouse', url: API })).toBe('kolkhi');
    expect(atsToken({ type: 'lever', url: 'https://api.lever.co/v0/postings/kolkhi?mode=json' })).toBe('kolkhi');
    expect(atsToken({ type: 'greenhouse', url: 'https://evil.example/v1/boards/kolkhi/jobs' })).toBe(null);
    expect(checkShape(ats({ sources: [{ type: 'greenhouse', url: 'https://boards-api.greenhouse.io/v1/boards/bigstudio/jobs' }] }), studio()).join()).toMatch(/„bigstudio“ careersUrl-ში არ წერია/);
  });
  it('ზედმეტად ფართო შაბლონი არ გადის', () => {
    expect(checkShape(own({ sources: [{ type: 'links', url: CAREERS, linkPattern: '.*' }] }), studio()).join()).toMatch(/ზედმეტად ფართოა/);
    expect(checkShape(own({ sources: [{ type: 'links', url: CAREERS, linkPattern: '/careers' }] }), studio()).join()).toMatch(/ზედმეტად ფართოა/);
  });
  it('უცხოურ სტუდიაზე match სავალდებულოა', () => {
    expect(checkShape(ats(), studio({ origin: 'foreign' })).join()).toMatch(/match სავალდებულოა/);
    expect(checkShape(ats({ sources: [{ type: 'greenhouse', url: API, match: 'Tbilisi|Georgia' }] }), studio({ origin: 'foreign' }))).toEqual([]);
  });
  it('პლატფორმის პროფილი სტუდიის საკუთარ საიტად არ ითვლება', () => {
    expect(checkShape(own(), studio({ website: 'https://steamdeck.com/en/verified' })).join()).toMatch(/საკუთარი საიტი არ უწერია/);
  });
  it('უკვე არსებული წყარო და ცარიელი წინადადება', () => {
    expect(checkShape(own(), studio(), ['kolkhi-games']).join()).toMatch(/წყარო უკვე აქვს/);
    expect(checkShape(own({ sources: [] }), studio({ careersUrl: CAREERS })).join()).toMatch(/ახალი არაფერია/);
  });
});

describe('გვერდებზე შემოწმება', () => {
  it('საკუთარი საიტი: ვაკანსიებს კოდი კითხულობს', () => {
    const r = checkPages(own(), studio(), new Map([[CAREERS, { html: careersHtml }]]));
    expect(r.problems).toEqual([]);
    expect(r.jobs.map((j) => j.title)).toEqual(['Unity Developer', '2D Artist']);
  });
  it('მენიუს ბმულები ვაკანსიად არ გადის', () => {
    const c = own({ sources: [{ type: 'links', url: CAREERS, linkPattern: 'kolkhi\\.example/(careers/.+|about)$' }] });
    expect(checkPages(c, studio(), new Map([[CAREERS, { html: careersHtml }]])).problems.join()).toMatch(/„About“ ვაკანსია არ არის/);
  });
  it('შაბლონი, რომელსაც ახლა არაფერი ემთხვევა, ვერ მოწმდება', () => {
    expect(checkPages(own(), studio(), new Map([[CAREERS, { html: '<h1>Careers</h1><p>No openings</p>' }]])).problems.join()).toMatch(/ვერ შემოწმდება/);
  });
  it('კარიერის გვერდი, რომელზეც ვაკანსიებზე არაფერი წერია', () => {
    const c = own({ careersUrl: 'https://kolkhi.example/team', sources: [] });
    expect(checkPages(c, studio(), new Map([['https://kolkhi.example/team', { html: '<h1>Our team</h1>' }]])).problems.join()).toMatch(/არაფერი წერია/);
  });
  it('ATS: სტუდიის საიტი უნდა აბმულებდეს დაფაზე; უცხოურზე მხოლოდ ადგილობრივი ვაკანსიები რჩება', () => {
    const pages = new Map([[BOARD, { html: '<h1>Jobs</h1>' }], ['https://kolkhi.example/about', { html: '<a href="https://job-boards.greenhouse.io/kolkhi/">We are hiring</a>' }], [API, { html: apiJson }]]);
    const c = ats({ sources: [{ type: 'greenhouse', url: API, match: 'Tbilisi|Georgia' }] });
    const r = checkPages(c, studio({ origin: 'foreign' }), pages);
    expect(r.problems).toEqual([]);
    expect(r.jobs.map((j) => j.title)).toEqual(['Game Designer']);
    pages.set('https://kolkhi.example/about', { html: '<a href="https://job-boards.greenhouse.io/otherstudio">Friends</a>' });
    expect(checkPages(c, studio(), pages).problems.join()).toMatch(/careersUrl-ზე არ აბმულებს/);
  });
  it('ერთ ვაკანსიაზე რამდენიმე ბმული: მოწმდება ის სათაური, რომელიც საიტზე მოხვდება', () => {
    const html = '<h1>Careers</h1><a href="/careers/dev"><img></a><a href="/careers/dev">Unity Developer</a><a href="/careers/dev">Read More</a>';
    const r = checkPages(own(), studio(), new Map([[CAREERS, { html }]]));
    expect(r.problems).toEqual([]);
    expect(r.jobs.map((j) => j.title)).toEqual(['Unity Developer']);
  });
  it('კომენტარში ჩასმული ბმულები და სიტყვები არ ითვლება', () => {
    const html = '<h1>Studio</h1><!-- <h2>Careers</h2><a href="/careers/old">Old Job Title</a> -->';
    const p = checkPages(own(), studio(), new Map([[CAREERS, { html }]])).problems.join();
    expect(p).toMatch(/არაფერი წერია/); expect(p).toMatch(/ვერ შემოწმდება/);
  });
  it('გაფილტრული ადგილები ჩანს', () => {
    const pages = new Map([[BOARD, { html: '' }], ['https://kolkhi.example/about', { html: '<a href="https://job-boards.greenhouse.io/kolkhi">Jobs</a>' }], [API, { html: apiJson }]]);
    expect(checkPages(ats({ sources: [{ type: 'greenhouse', url: API, match: 'Tbilisi' }] }), studio(), pages).dropped).toEqual(['London']);
  });
  it('გვერდი, რომელიც ვერ გაიხსნა', () => {
    expect(checkPages(own(), studio(), new Map([[CAREERS, { error: 'HTTP 404' }]])).problems.join()).toMatch(/ვერ წაიკითხა \(HTTP 404\)/);
  });
});

describe('დამხმარეები', () => {
  it('careersUrl იწერება website-ის შემდეგ და სხვას არაფერს ცვლის', () => {
    const md = '---\nname: "K"\nwebsite: "https://kolkhi.example/"\nsummary: "ტექსტი"\n---\n';
    expect(setCareersUrl(md, CAREERS)).toBe('---\nname: "K"\nwebsite: "https://kolkhi.example/"\ncareersUrl: "https://kolkhi.example/careers"\nsummary: "ტექსტი"\n---\n');
    expect(setCareersUrl(setCareersUrl(md, CAREERS), CAREERS + '/')).toContain('careersUrl: "https://kolkhi.example/careers/"\nsummary');
  });
  it('გვერდის ბმულები სრული მისამართით', () => {
    expect(pageLinks('<a href="/jobs/1"><b>Dev</b></a><a href="mailto:a@b.c">mail</a>', 'https://kolkhi.example/careers')).toEqual([{ url: 'https://kolkhi.example/jobs/1', text: 'Dev' }]);
  });
});
