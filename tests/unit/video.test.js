// ვიდეოები და კითხვა: ბმულის გარჩევა, სიის შეკრება, „ნანახის“ და „წაკითხულის“ ზღვარი, სიის შემოწმება.
import { describe, it, expect } from 'vitest';
import { youtubeId, watchGoal, mergeVideos, VIDEO_KINDS } from '../../src/lib/video.js';
import { readSeconds } from '../../src/lib/reading.js';
import { validateVideos } from '../../src/lib/validate.js';
import { POINTS } from '../../src/lib/levels.js';

const ID = 'dQw4w9WgXcQ';

describe('youtubeId', () => {
  it('იღებს id-ს YouTube-ის ყველა ჩვეულებრივი ბმულიდან', () => {
    for (const u of [
      `https://www.youtube.com/watch?v=${ID}`, `https://youtube.com/watch?v=${ID}&t=42s`, `https://m.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}`, `https://youtu.be/${ID}?si=abc`, `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`,
    ]) expect(youtubeId(u), u).toBe(ID);
  });
  it('სხვა საიტს, http-ს და გაფუჭებულ ბმულს არ იღებს', () => {
    for (const u of [
      `http://www.youtube.com/watch?v=${ID}`, `https://evil.example/watch?v=${ID}`, `https://youtube.com.evil.example/watch?v=${ID}`,
      'https://www.youtube.com/watch?v=short', `https://www.youtube.com/watch?v=${ID}"><script>`, 'https://www.youtube.com/@channel',
      'javascript:alert(1)', '', null, undefined, 42,
    ]) expect(youtubeId(u), String(u)).toBeNull();
  });
});

describe('watchGoal', () => {
  it('ვიდეოს 60%, არანაკლებ 20 წამისა და არაუმეტეს 10 წუთისა', () => {
    expect(watchGoal(100)).toBe(60);
    expect(watchGoal(30)).toBe(20);
    expect(watchGoal(10)).toBe(10); // 20 წამზე მოკლე ვიდეო მთლიანად
    expect(watchGoal(3600)).toBe(600); // საათიანი პოდკასტი: 10 წუთი
  });
  it('უცნობ ხანგრძლივობაზე მაქსიმუმს ითხოვს (ქულა შეცდომით არ ირიცხება)', () => {
    for (const bad of [0, -5, NaN, undefined, null, 'abc', Infinity]) expect(watchGoal(bad)).toBe(600);
  });
});

describe('mergeVideos', () => {
  const studios = [{ slug: 'anti', name: 'Anti-Gaming Studio', videos: [
    { kind: 'interview', title: 'სტუმრად', url: `https://youtu.be/${ID}`, channel: 'არხი', date: new Date('2026-11-01'), guest: 'გიორგი' },
    { kind: 'review', title: 'გატეხილი', url: 'https://vimeo.com/1' },
  ] }];
  it('აერთიანებს საერთო სიას და სტუდიების ვიდეოებს, ახლიდან ძველისკენ; ერთი ვიდეო ერთხელ', () => {
    const list = mergeVideos([
      { url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', title: 'პოდკასტი', date: '2026-12-01', kind: 'podcast' },
      { url: `https://www.youtube.com/watch?v=${ID}`, title: 'იგივე ვიდეო სხვა სათაურით', studio: 'anti' },
      { url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', title: 'უცნობი ტიპი', kind: 'weird', date: '2026-10-01' },
      { url: 'https://www.youtube.com/watch?v=ccccccccccc' }, // სათაურის გარეშე
    ], studios);
    expect(list.map((v) => v.id)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb', ID]);
    expect(list[1].kind).toBe('podcast');
    expect(list[2]).toMatchObject({ title: 'იგივე ვიდეო სხვა სათაურით', studio: 'anti', studioName: 'Anti-Gaming Studio', url: `https://www.youtube.com/watch?v=${ID}` });
  });
  it('სტუდიის ვიდეო სტუდიასთან ერთად მოდის; ცარიელი სია არ ტეხს', () => {
    expect(mergeVideos([], studios)).toEqual([expect.objectContaining({ id: ID, kind: 'interview', studio: 'anti', guest: 'გიორგი', date: '2026-11-01' })]);
    expect(mergeVideos()).toEqual([]);
  });
  it('ყველა ტიპს აქვს ქართული სახელი', () => {
    for (const k of ['podcast', 'interview', 'review']) expect(VIDEO_KINDS[k]).toBeTruthy();
  });
});

describe('readSeconds', () => {
  it('მოკლე ტექსტზე მინიმუმ 8 წამი, გრძელზე მაქსიმუმ 45', () => {
    expect(readSeconds('ორი სიტყვა')).toBe(8);
    expect(readSeconds('სიტყვა '.repeat(300))).toBe(30);
    expect(readSeconds('სიტყვა '.repeat(5000))).toBe(45);
    for (const bad of ['', null, undefined]) expect(readSeconds(bad)).toBe(8);
  });
});

describe('validateVideos', () => {
  const opts = { youtubeId, kinds: Object.keys(VIDEO_KINDS), studios: ['anti'] };
  it('სწორი სია', () => {
    expect(validateVideos([{ url: `https://youtu.be/${ID}`, title: 'ვიდეო', kind: 'podcast', date: '2026-12-01', studio: 'anti' }], opts)).toEqual([]);
    expect(validateVideos([], opts)).toEqual([]);
  });
  it('იჭერს ყველა შეცდომას', () => {
    const errors = validateVideos([
      { url: 'https://vimeo.com/1', title: 'არა-YouTube' },
      { url: `https://youtu.be/${ID}` },
      { url: `https://www.youtube.com/watch?v=${ID}`, title: 'დუბლი', kind: 'weird', date: '01.12.2026', studio: 'nobody' },
    ], opts).join('\n');
    for (const part of ['YouTube-ის ბმული', 'title აკლია', 'ვიდეო მეორდება', 'უცნობი kind', 'YYYY-MM-DD', 'სტუდია არ არსებობს']) expect(errors).toContain(part);
    expect(validateVideos({}, opts)).toEqual(['videos: მასივი უნდა იყოს']);
  });
});

describe('ქულების ბალანსი', () => {
  it('ყურება და კითხვა რევიუზე ნაკლებია; დღის ლიმიტი ერთ რევიუს ოდნავ აღემატება', () => {
    expect(POINTS.watch).toBeLessThan(POINTS.review);
    expect(POINTS.read).toBeLessThanOrEqual(POINTS.watch);
    expect(POINTS.claim).toBeGreaterThan(POINTS.review);
    expect(POINTS.dailyCap).toBeLessThanOrEqual(POINTS.review + 1);
  });
});
