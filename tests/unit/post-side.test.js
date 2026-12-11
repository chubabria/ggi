import { describe, it, expect, vi } from 'vitest';
import { kindAll, relatedPosts, publishChecks, previewRow, debounce, PREVIEW_ID, PREVIEW_EMPTY } from '../../src/lib/post-side.js';
import { KINDS, LIMITS, isPostId, postArgs } from '../../src/lib/posts.js';

const A = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const B = 'bbbbbbbb-0000-4000-8000-0000000000b2';
const C = 'cccccccc-0000-4000-8000-0000000000c3';
const D = 'dddddddd-0000-4000-8000-0000000000d4';
const BODY = 'ვიწყებ პირველ თამაშს და ვერ ვირჩევ ძრავას. რას მირჩევთ?';

describe('kindAll', () => {
  it('ყველა კატეგორიას თავისი წარწერა აქვს; უცნობს ზოგადი', () => {
    for (const k of Object.keys(KINDS)) expect(kindAll(k)).toMatch(/^ყველა /);
    expect(kindAll('question')).toBe('ყველა კითხვა');
    expect(kindAll('nope')).toBe('ყველა პოსტი');
    expect(kindAll('__proto__')).toBe('ყველა პოსტი');
  });
});

describe('relatedPosts', () => {
  it('მიმდინარე პოსტს და გატეხილ სტრიქონს ტოვებს, მაქსიმუმ სამს აბრუნებს', () => {
    const rows = [{ id: A, title: 'ეს' }, { id: B, title: 'ორი' }, { id: 'x', title: 'ცუდი' }, { id: C, title: ' ' }, { id: C, title: 'სამი' }, { id: D, title: 'ოთხი' }, { id: '99999999-9999-4999-8999-999999999999', title: 'ხუთი' }];
    expect(relatedPosts(rows, A).map((p) => p.title)).toEqual(['ორი', 'სამი', 'ოთხი']);
    expect(relatedPosts(rows, A, 1).map((p) => p.id)).toEqual([B]);
  });
  it('არასწორი პასუხი ცარიელ სიას იძლევა', () => {
    for (const bad of [null, undefined, {}, 'x', [null]]) expect(relatedPosts(bad, A)).toEqual([]);
  });
});

describe('publishChecks', () => {
  const ok = (f) => Object.fromEntries(publishChecks(f).map((c) => [c.key, c.ok]));
  it('სწორ ფორმაზე ყველაფერი მწვანეა და postArgs-იც ეთანხმება', () => {
    const f = { kind: 'question', title: 'Godot თუ Unity?', body: BODY };
    expect(ok(f)).toEqual({ kind: true, title: true, body: true });
    expect(postArgs(f).error).toBeUndefined();
    expect(publishChecks(f).map((c) => c.label)).toEqual(['კატეგორია', 'სათაური', 'ტექსტი']);
    expect(publishChecks(f)[0].note).toBe('კითხვა');
  });
  it('ზღვრები იგივეა, რაც ბაზაში; სიმბოლოები ითვლება მოჭრილად და ემოჯი ერთია', () => {
    expect(ok({ kind: 'talk', title: 'ოთხი', body: BODY }).title).toBe(false);
    expect(ok({ kind: 'talk', title: '  ხუთია  ', body: BODY }).title).toBe(true);
    expect(ok({ kind: 'talk', title: 'ა'.repeat(LIMITS.title[1] + 1), body: BODY }).title).toBe(false);
    expect(ok({ kind: 'talk', title: 'ორი\nხაზი', body: BODY }).title).toBe(false);
    expect(ok({ kind: 'talk', title: 'სათაური', body: '😀'.repeat(29) }).body).toBe(false);
    expect(ok({ kind: 'talk', title: 'სათაური', body: '😀'.repeat(30) }).body).toBe(true);
    expect(ok({ kind: 'talk', title: 'სათაური', body: 'ა'.repeat(LIMITS.body[1] + 1) }).body).toBe(false);
    expect(publishChecks({ kind: 'talk', title: ' სათაური ', body: ' მოკლე ' })[1].note).toBe('5-დან 120 სიმბოლომდე, ახლა 7');
    expect(publishChecks({ kind: 'talk', title: '', body: ' მოკლე ' })[2].note).toBe('მინიმუმ 30 სიმბოლო, ახლა 5');
    expect(publishChecks({ kind: 'talk', title: '', body: 'ა'.repeat(8001) })[2].note).toBe('მაქსიმუმ 8000 სიმბოლო, ახლა 8001');
  });
  it('უცნობი კატეგორია და ცარიელი ფორმა', () => {
    expect(ok({ kind: 'news' })).toEqual({ kind: false, title: false, body: false });
    expect(ok()).toEqual({ kind: false, title: false, body: false });
    expect(publishChecks({ kind: 'toString' })[0].ok).toBe(false);
  });
});

describe('previewRow', () => {
  const now = new Date('2026-12-11T10:00:00Z');
  it('ფორმა → ლენტის სტრიქონი: excerpt = პირველი 300 სიმბოლო, როგორც post_feed-ში', () => {
    const body = `  ${'ბ'.repeat(299)}😀ზედმეტი  `;
    const r = previewRow({ kind: 'devlog', title: '  ჩემი დევლოგი  ', body, game: 'hellven' }, now);
    expect(isPostId(r.id)).toBe(true);
    expect(r.id).toBe(PREVIEW_ID);
    expect(r).toMatchObject({ kind: 'devlog', title: 'ჩემი დევლოგი', game_slug: 'hellven', display_name: 'შენ', comments: 0, likes: 0, created_at: now.toISOString() });
    expect([...r.excerpt]).toHaveLength(300);
    expect(r.excerpt.endsWith('😀')).toBe(true);
  });
  it('ცარიელ ველებს ნიმუშის წარწერა ცვლის; უცნობი კატეგორია განხილვად ჩანს', () => {
    const r = previewRow({ kind: 'nope', title: '   ', body: '\n', game: '' }, now);
    expect(r.title).toBe(PREVIEW_EMPTY.title);
    expect(r.excerpt).toBe(PREVIEW_EMPTY.excerpt);
    expect(r.kind).toBe('talk');
    expect(r.game_slug).toBeNull();
  });
  it('მომხმარებლის ტექსტი უცვლელად გადადის (ხატვა textContent-ითაა)', () => {
    const r = previewRow({ kind: 'talk', title: '<img src=x onerror=alert(1)>', body: '<script>x</script>' }, now);
    expect(r.title).toBe('<img src=x onerror=alert(1)>');
    expect(r.excerpt).toBe('<script>x</script>');
  });
});

describe('debounce', () => {
  it('ბოლო გამოძახებიდან ms-ის შემდეგ ერთხელ ეშვება', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 300);
    d(1); d(2);
    vi.advanceTimersByTime(299);
    expect(fn).not.toHaveBeenCalled();
    d(3);
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(3);
    vi.useRealTimers();
  });
});
