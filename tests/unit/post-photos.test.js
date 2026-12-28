// ფოტოები პოსტში: ფაილის შემოწმება, სახელი, ბმული და რიცხვები, რომლებიც ბაზაშიც იგივეა.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { PHOTO_BUCKET, PHOTO_TYPES, PHOTO_LIMITS, PHOTO_STEPS, photoCheck, isPhotoPath, photoUrl, photoList, explainPhotoUpload } from '../../src/lib/media.js';
import { ACTION_NAMES, describeLog } from '../../src/lib/roles.js';

const SQL = fs.readFileSync(new URL('../../supabase/migrations/026_post_photos.sql', import.meta.url), 'utf8');
const F = 'ffffffff-0000-4000-8000-0000000000f';
const file = (type, size = 1000) => ({ type, size });

describe('ფოტოს შემოწმება', () => {
  it('იღებს JPG-ს, PNG-ს და WebP-ს; გიფს, სხვა ტიპს, ცარიელს და ძალიან დიდს არა', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(photoCheck(file(type)), type).toEqual({ ok: true });
    for (const type of ['image/gif', 'image/svg+xml', 'application/pdf', '', undefined]) expect(photoCheck(file(type)).error, String(type)).toBe('აირჩიე ფოტო: JPG, PNG ან WebP.');
    expect(photoCheck(null).error).toMatch(/აირჩიე ფოტო/);
    expect(photoCheck(file('image/png', 0)).error).toBe('ფაილი ცარიელია.');
    expect(photoCheck(file('image/png', PHOTO_LIMITS.sourceBytes + 1)).error).toBe('ფოტო ძალიან დიდია (მაქსიმუმ 25 MB).');
  });
  it('რიცხვები და ტიპები იგივეა, რაც ბაზაში; ცდები თანდათან მცირდება', () => {
    expect(SQL).toContain(`values ('${PHOTO_BUCKET}', '${PHOTO_BUCKET}', true, ${PHOTO_LIMITS.bytes}, array[${Object.keys(PHOTO_TYPES).map((t) => `'${t}'`).join(', ')}])`);
    expect(SQL).toContain(`< ${PHOTO_LIMITS.perDay}`);
    expect(SQL).toContain(`cardinality(media) <= ${PHOTO_LIMITS.count}`);
    expect(SQL).toContain(`cardinality(p_media) > ${PHOTO_LIMITS.count}`);
    expect(PHOTO_STEPS[0][0]).toBe(PHOTO_LIMITS.side);
    for (let i = 1; i < PHOTO_STEPS.length; i++) expect(PHOTO_STEPS[i][0] * PHOTO_STEPS[i][1]).toBeLessThan(PHOTO_STEPS[i - 1][0] * PHOTO_STEPS[i - 1][1]);
    expect(PHOTO_LIMITS.target).toBeLessThan(PHOTO_LIMITS.bytes);
  });
});

describe('სახელი და ბმული', () => {
  it('ბმული მხოლოდ ჩვენს კალათაზე მიდის', () => {
    expect(photoUrl('https://x.supabase.co/', `${F}1.webp`)).toBe(`https://x.supabase.co/storage/v1/object/public/post-media/${F}1.webp`);
    for (const bad of [`${F}1.gif`, `../${F}1.webp`, `${F}1.webp?x`, 'https://evil.example/a.webp', '', null, 5]) {
      expect(isPhotoPath(bad), String(bad)).toBe(false);
      expect(photoUrl('https://x.supabase.co', bad)).toBeNull();
    }
    expect(photoList([`${F}1.webp`, 'javascript:alert(1)', null, `${F}2.jpg`])).toEqual([`${F}1.webp`, `${F}2.jpg`]);
    expect(photoList(null)).toEqual([]);
  });
  it('ატვირთვის უარს წევრის ენაზე ხსნის', () => {
    expect(explainPhotoUpload({ message: 'new row violates row-level security policy' })).toMatch(/დღეში მაქსიმუმ 30 ფოტო/);
    expect(explainPhotoUpload(null)).toBe('ფოტო ვერ აიტვირთა. სცადე ცოტა ხანში.');
  });
  it('ჟურნალში მოხსნა გასაგებად წერია', () => {
    expect(ACTION_NAMES.post_media_remove).toBe('მოხსნა ფოტოები პოსტიდან');
    expect(describeLog({ action: 'post_media_remove', detail: { title: 'სათაური', reason: 'სხვისი ფოტო' } })).toBe(' — „სათაური“ — მიზეზი: სხვისი ფოტო');
  });
});
