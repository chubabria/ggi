import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { POINTS, LEVELS, levelFor, BADGES } from '../../src/lib/levels.js';

describe('დონეები', () => {
  it('ზღვრები მკაცრად იზრდება და ნულიდან იწყება', () => {
    expect(LEVELS[0].min).toBe(0);
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].min).toBeGreaterThan(LEVELS[i - 1].min);
  });

  it('სახელები უნიკალურია', () => {
    expect(new Set(LEVELS.map((l) => l.name)).size).toBe(LEVELS.length);
  });

  it('0 ქულა პირველი დონეა', () => {
    expect(levelFor(0)).toMatchObject({ index: 1, name: LEVELS[0].name, toNext: LEVELS[1].min });
  });

  it('ყოველი ზღვარი ზუსტად თავის დონეს აძლევს, ერთით ნაკლები კი წინას', () => {
    LEVELS.forEach((l, i) => {
      expect(levelFor(l.min).index).toBe(i + 1);
      if (i > 0) {
        expect(levelFor(l.min - 1).index).toBe(i);
        expect(levelFor(l.min - 1).toNext).toBe(1);
      }
    });
  });

  it('ბოლო დონის ზემოთ შემდეგი აღარ არის', () => {
    const top = levelFor(LEVELS.at(-1).min + 99999);
    expect(top.index).toBe(LEVELS.length);
    expect(top.next).toBeNull();
    expect(top.toNext).toBe(0);
  });

  it('უარყოფითი ქულა (ჯარიმა) მაინც პირველ დონეს აძლევს', () => {
    expect(levelFor(-10).index).toBe(1);
  });
});

describe('ქულების ფორმულა ემთხვევა ბაზას', () => {
  const sql = fs.readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
  it('profile_stats იყენებს იმავე კოეფიციენტებს', () => {
    expect(sql).toContain(`${POINTS.review} * s.reviews + ${POINTS.helpful} * s.helpful`);
  });
  it('ბაზის ავტომატური ბეჯი არსებობს ბეჯების სიაში', () => {
    const auto = [...sql.matchAll(/values \(new\.user_id, '([a-z_]+)'\)/g)].map((m) => m[1]);
    expect(auto.length).toBeGreaterThan(0);
    for (const b of auto) expect(BADGES).toHaveProperty(b);
  });
  it('ყველა ბეჯს აქვს სახელი და აღწერა', () => {
    for (const b of Object.values(BADGES)) { expect(b.name).toBeTruthy(); expect(b.text).toBeTruthy(); }
  });
});
