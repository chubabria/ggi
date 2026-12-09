// სურათი, გიფი და ემოჯი კომენტარში: ფაილის შემოწმება, სახელი, ბმული, ზომა, ემოჯის ჩასმა.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  MEDIA_BUCKET, MEDIA_TYPES, MEDIA_LIMITS, mediaCheck, mediaPath, isMediaPath, mediaUrl, isGif, fitSize, explainUpload, EMOJI, ALL_EMOJI, insertAt,
} from '../../src/lib/media.js';
import { LIMITS, threadArgs, commentArgs, editCommentArgs, explain } from '../../src/lib/posts.js';
import { ACTION_NAMES, describeLog, logSubject } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/011_comment_media.sql', import.meta.url), 'utf8');
const ID = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const C1 = 'cccccccc-0000-4000-8000-0000000000c1';
const F1 = 'ffffffff-0000-4000-8000-0000000000f1';
const file = (type, size) => ({ type, size, name: 'ჩემი ფოტო.jpg' });

describe('ფაილის შემოწმება', () => {
  it('იღებს სურათს და გიფს; სხვა ტიპს და ცარიელ ფაილს არა', () => {
    for (const type of Object.keys(MEDIA_TYPES)) expect(mediaCheck(file(type, 1000)), type).toEqual({ type, gif: type === 'image/gif' });
    for (const type of ['application/pdf', 'image/svg+xml', 'video/mp4', 'text/html', '', undefined]) expect(mediaCheck(file(type, 1000)).error, String(type)).toMatch(/აირჩიე სურათი/);
    expect(mediaCheck(file('image/png', 0)).error).toBe('ფაილი ცარიელია.');
    expect(mediaCheck(null).error).toMatch(/აირჩიე სურათი/);
  });

  it('გიფის ლიმიტი მაშინვე მოწმდება; ფოტო შემცირებამდე უფრო დიდიც შეიძლება', () => {
    expect(mediaCheck(file('image/gif', MEDIA_LIMITS.bytes))).toEqual({ type: 'image/gif', gif: true });
    expect(mediaCheck(file('image/gif', MEDIA_LIMITS.bytes + 1)).error).toBe('გიფი ძალიან დიდია (მაქსიმუმ 5 MB).');
    expect(mediaCheck(file('image/jpeg', MEDIA_LIMITS.bytes + 1))).toEqual({ type: 'image/jpeg', gif: false });
    expect(mediaCheck(file('image/jpeg', MEDIA_LIMITS.sourceBytes + 1)).error).toBe('სურათი ძალიან დიდია (მაქსიმუმ 25 MB).');
  });

  it('რიცხვები და ტიპები იგივეა, რაც ბაზაში', () => {
    expect(SQL).toContain(`values ('${MEDIA_BUCKET}', '${MEDIA_BUCKET}', true, ${MEDIA_LIMITS.bytes}, array[${Object.keys(MEDIA_TYPES).map((t) => `'${t}'`).join(', ')}])`);
    expect(SQL).toContain(`< ${MEDIA_LIMITS.perDay}`);
    expect(SQL).toContain(`(${Object.values(MEDIA_TYPES).join('|')})`);
  });
});

describe('სახელი და ბმული', () => {
  it('სახელი შემთხვევითი ნომერია გაფართოებით; წევრის ნომერი და ორიგინალი სახელი მასში არ წერია', () => {
    expect(mediaPath(F1, 'webp')).toBe(`${F1}.webp`);
    for (const ext of Object.values(MEDIA_TYPES)) expect(isMediaPath(mediaPath(F1, ext)), ext).toBe(true);
    for (const bad of [`${F1}.pdf`, `${F1}.svg`, `${F1}.PNG`, `${ID}/${F1}.png`, `../${F1}.png`, `${F1}.png?x=1`, `https://evil.example/${F1}.png`, 'photo.png', '', null, undefined, 5]) {
      expect(isMediaPath(bad), String(bad)).toBe(false);
    }
  });

  it('ბმული მხოლოდ ჩვენს კალათაზე მიდის', () => {
    expect(mediaUrl('https://x.supabase.co/', `${F1}.gif`)).toBe(`https://x.supabase.co/storage/v1/object/public/comment-media/${F1}.gif`);
    for (const bad of ['https://evil.example/a.gif', `${ID}/${F1}.gif`, 'javascript:alert(1)', null]) expect(mediaUrl('https://x.supabase.co', bad)).toBeNull();
    expect(isGif(`${F1}.gif`)).toBe(true);
    expect(isGif(`${F1}.webp`)).toBe(false);
    expect(isGif(null)).toBe(false);
  });

  it('ფოტო მცირდება გრძელი გვერდით 1600-მდე; პატარა არ იზრდება', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(10000, 10)).toEqual({ width: 1600, height: 2 });
    expect(fitSize(10000, 1)).toEqual({ width: 1600, height: 1 });
    for (const bad of [[0, 10], [10, 0], [NaN, 10], [-5, 10]]) expect(fitSize(...bad)).toBeNull();
  });

  it('Storage-ის შეცდომას წევრის ენაზე ხსნის', () => {
    expect(explainUpload({ message: 'The object exceeded the maximum allowed size' })).toMatch(/5 MB/);
    expect(explainUpload({ message: 'mime type text/html is not supported' })).toMatch(/აირჩიე სურათი/);
    expect(explainUpload({ message: 'new row violates row-level security policy' })).toMatch(/დღეში მაქსიმუმ 60 ფაილი/);
    expect(explainUpload({ message: 'boom' })).toBe('სურათი ვერ აიტვირთა. სცადე ცოტა ხანში.');
    expect(explainUpload(null)).toBe('სურათი ვერ აიტვირთა. სცადე ცოტა ხანში.');
  });
});

describe('ემოჯი', () => {
  it('ნაკრები: სამი ჯგუფი, გამეორების გარეშე, ყველა ერთი სიმბოლოა ბაზის თვლით', () => {
    expect(EMOJI.map((g) => g.name)).toEqual(['სახეები', 'ჟესტები', 'თამაშები']);
    expect(new Set(ALL_EMOJI).size).toBe(ALL_EMOJI.length);
    expect(ALL_EMOJI.length).toBeGreaterThanOrEqual(60);
    // ორ სიმბოლოზე მეტი არც ერთი არ არის (ვარიანტის ნიშანი ან დროშის მეორე ასო)
    for (const e of ALL_EMOJI) expect([...e].length, e).toBeLessThanOrEqual(2);
    for (const e of ALL_EMOJI) expect(e, e).toMatch(/\p{Extended_Pictographic}|\p{Regional_Indicator}/u);
  });

  it('ჩასმა კურსორის ადგილას ან მონიშნულის ნაცვლად', () => {
    expect(insertAt('გამარჯობა', 9, 9, '👍')).toEqual({ value: 'გამარჯობა👍', caret: 11 });
    expect(insertAt('აბგ', 1, 1, '🔥')).toEqual({ value: 'ა🔥ბგ', caret: 3 });
    expect(insertAt('აბგ', 1, 2, '🔥')).toEqual({ value: 'ა🔥გ', caret: 3 });
    expect(insertAt('', 0, 0, '🎮')).toEqual({ value: '🎮', caret: 2 });
    // არასწორი პოზიცია: ბოლოში
    expect(insertAt('აბ', undefined, undefined, '✅')).toEqual({ value: 'აბ✅', caret: 3 });
    expect(insertAt('აბ', 99, 120, '✅').value).toBe('აბ✅');
    expect(insertAt(null, 0, 0, '✅').value).toBe('✅');
  });
});

describe('კომენტარის არგუმენტები სურათით', () => {
  const path = `${F1}.webp`;
  it('სურათის გარეშე არგუმენტები იგივეა, რაც ადრე (p_media არ იგზავნება)', () => {
    expect(commentArgs(ID, ' კარგია ', null)).toEqual({ args: { pid: ID, p_body: 'კარგია', p_parent: null } });
    expect(threadArgs('eid', ID, 'კარგია', C1)).toEqual({ args: { eid: ID, p_body: 'კარგია', p_parent: C1 } });
    expect(commentArgs(ID, '').error).toBe('კომენტარი ცარიელია.');
  });

  it('სურათით: ემატება p_media; ტექსტი შეიძლება ცარიელი იყოს', () => {
    expect(commentArgs(ID, 'ნახეთ', null, path)).toEqual({ args: { pid: ID, p_body: 'ნახეთ', p_parent: null, p_media: path } });
    expect(commentArgs(ID, '   ', C1, path)).toEqual({ args: { pid: ID, p_body: '', p_parent: C1, p_media: path } });
    expect(threadArgs('eid', ID, '', null, path)).toEqual({ args: { eid: ID, p_body: '', p_parent: null, p_media: path } });
  });

  it('true = „სურათი იქნება“: ტექსტი მოწმდება, p_media ჯერ არ არის', () => {
    expect(commentArgs(ID, '', null, true)).toEqual({ args: { pid: ID, p_body: '', p_parent: null } });
    expect(commentArgs(ID, 'ა', null, true).error).toMatch(/ძალიან მოკლეა/);
    expect(commentArgs(ID, 'ა'.repeat(LIMITS.comment[1] + 1), null, true).error).toMatch(/ძალიან გრძელია/);
  });

  it('უცნობი ფორმის სახელი ბაზამდე არ მიდის', () => {
    for (const bad of ['x.png', `https://evil.example/${F1}.png`, `${ID}/${F1}.png`, '', 5, {}]) expect(commentArgs(ID, 'ტექსტი', null, bad).error, String(bad)).toBe('სურათი ვერ მიება. სცადე თავიდან.');
  });

  it('შესწორება: სურათიან კომენტარს ტექსტი ეხსნება, უსურათოს არა', () => {
    expect(editCommentArgs(C1, '', true)).toEqual({ args: { cid: C1, p_body: '' } });
    expect(editCommentArgs(C1, '').error).toBe('კომენტარი ცარიელია.');
    expect(editCommentArgs(C1, 'ა', true).error).toMatch(/ძალიან მოკლეა/);
  });

  it('011-ის ყველა შეცდომას აქვს ტექსტი; ჟურნალში სურათის მოხსნას სახელი აქვს', () => {
    const raised = new Set([...SQL.matchAll(/raise exception '([^']+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(['bad comment', 'bad media', 'file not removed', 'forbidden', 'no file', 'not found', 'not signed in', 'reason required', 'too many comments']);
    for (const code of raised) expect(explain({ message: code }), code).not.toBe('ვერ მოხერხდა. სცადე ცოტა ხანში.');
    const actions = new Set([...SQL.matchAll(/'([a-z_]+)', c\.user_id/g)].map((m) => m[1]));
    expect([...actions]).toEqual(['media_remove']);
    expect(ACTION_NAMES.media_remove).toBe('მოხსნა სურათი კომენტარიდან');
    expect(logSubject({ action: 'media_remove', detail: {} })).toBeNull();
    expect(describeLog({ action: 'media_remove', detail: { reason: 'სპამი' } }, {})).toBe(' — მიზეზი: სპამი');
  });
});
