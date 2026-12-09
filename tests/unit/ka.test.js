// ქართული თარიღი, რიცხვი და დალაგება ბრაუზერის ენის მონაცემებზე არ არის დამოკიდებული:
// Chrome-ს კომპიუტერზე „ka“ არ აქვს და toLocaleDateString('ka-GE') იქ ინგლისურს აბრუნებს (QA 2.1).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kaDate, kaDay, kaDateTime, kaNumber, kaCompare, MONTHS, MONTHS_SHORT } from '../../src/lib/ka.js';
import { money, fmtDate } from '../../src/config.js';
import { fmtDay, dateRange } from '../../src/lib/events.js';

describe('kaDate', () => {
  it('დღე, თვე სიტყვით, წელი', () => {
    expect(kaDate(new Date(2026, 11, 9, 15, 4))).toBe('9 დეკემბერი, 2026');
    expect(kaDate(new Date(2027, 0, 1))).toBe('1 იანვარი, 2027');
  });
  it('ყველა თვე: იგივე, რასაც სრული ენის მონაცემების მქონე გარემო წერს', () => {
    for (let m = 0; m < 12; m += 1) {
      const d = new Date(2026, m, 15, 12);
      expect(kaDate(d)).toBe(d.toLocaleDateString('ka-GE', { year: 'numeric', month: 'long', day: 'numeric' }));
    }
    expect(MONTHS).toHaveLength(12);
    expect(MONTHS_SHORT).toHaveLength(12);
  });
  it('utc: დღე არ იწევს სასაათო სარტყლის გამო', () => {
    expect(kaDate('2026-12-20T00:00:00Z', { utc: true })).toBe('20 დეკემბერი, 2026');
    expect(kaDate('2026-12-31T23:30:00Z', { utc: true })).toBe('31 დეკემბერი, 2026');
    expect(kaDate('2027-01-01T00:00:00Z', { utc: true })).toBe('1 იანვარი, 2027');
  });
  it('იღებს თარიღს, ტექსტს და რიცხვს; არასწორზე ცარიელია', () => {
    expect(kaDate(new Date(2026, 4, 3).getTime())).toBe('3 მაისი, 2026');
    expect(kaDate(new Date(2026, 4, 3).toISOString())).toBe('3 მაისი, 2026');
    for (const bad of ['', 'გუშინ', undefined, NaN, {}]) expect(kaDate(bad)).toBe('');
  });
});

describe('kaDateTime', () => {
  it('მოკლე თვე და 24-საათიანი დრო', () => {
    expect(kaDateTime(new Date(2026, 11, 9, 15, 4))).toBe('9 დეკ. 2026, 15:04');
    expect(kaDateTime(new Date(2026, 0, 31, 0, 5))).toBe('31 იან. 2026, 00:05');
    expect(kaDateTime('არა')).toBe('');
  });
});

describe('kaNumber', () => {
  it('იგივე ფორმატი, რაც აქამდე აწყობისას იწერებოდა', () => {
    for (const n of [0, 20, 999, 1234, 12345, 100000, 1234567.891, -1500.5, 12.1, 0.005, 99999.999, 5.5, 1e9]) {
      expect(kaNumber(n), String(n)).toBe(Number(n).toLocaleString('ka-GE', { maximumFractionDigits: 2 }));
    }
  });
  it('ათასები უწყვეტი ჰარით, წილადი მძიმით', () => {
    expect(kaNumber(1234567.5)).toBe('1 234 567,5');
    expect(kaNumber(-0.001)).toBe('0');
    expect(kaNumber('250')).toBe('250');
    expect(kaNumber('abc')).toBe('');
    expect(kaNumber(Infinity)).toBe('');
  });
});

describe('kaCompare', () => {
  it('ციფრი, ქართული, ლათინური; რეგისტრი არ ითვლება', () => {
    const names = ['Zed', 'აბა', '16bit', 'ბუ', 'alpha', 'Beta', 'გუნდი', '2D Lab'];
    expect([...names].sort(kaCompare)).toEqual(['2D Lab', '16bit', 'აბა', 'ბუ', 'გუნდი', 'alpha', 'Beta', 'Zed']);
  });
  it('ქართული ანბანის რიგით', () => {
    expect(['ჰაერი', 'ზღვა', 'ანა', 'თბილისი', 'ბათუმი'].sort(kaCompare)).toEqual(['ანა', 'ბათუმი', 'ზღვა', 'თბილისი', 'ჰაერი']);
  });
  it('ცარიელსა და null-ზე არ ტყდება', () => {
    expect(() => [null, 'ა', undefined, ''].sort(kaCompare)).not.toThrow();
    expect(kaCompare('ა', 'ა')).toBe(0);
  });
});

describe('kaDay: დღე საქართველოს დროით', () => {
  it('საღამოს UTC საქართველოში უკვე მეორე დღეა', () => {
    expect(kaDay('2026-12-09T19:59:59Z')).toBe('9 დეკემბერი, 2026');
    expect(kaDay('2026-12-09T20:00:00Z')).toBe('10 დეკემბერი, 2026');
    expect(kaDay('2026-12-09T20:40:00.000Z')).toBe('10 დეკემბერი, 2026');
    expect(kaDay('2026-12-31T21:00:00Z')).toBe('1 იანვარი, 2027');
  });
  it('მხოლოდ დღე იმავე დღედ რჩება', () => {
    expect(kaDay('2026-12-09')).toBe('9 დეკემბერი, 2026');
    expect(kaDay(new Date('2026-12-09'))).toBe('9 დეკემბერი, 2026');
    expect(kaDay('2026-03-01T00:00:00Z')).toBe('1 მარტი, 2026');
  });
  it('პასუხი მანქანის სასაათო სარტყელზე არ არის დამოკიდებული', () => {
    const was = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Asia/Tbilisi', 'America/Los_Angeles', 'Pacific/Auckland']) {
        process.env.TZ = tz;
        expect(kaDay('2026-12-09T20:40:00Z'), tz).toBe('10 დეკემბერი, 2026');
        expect(kaDay('2026-12-09'), tz).toBe('9 დეკემბერი, 2026');
        expect(fmtDate('2026-12-09T20:40:00Z'), tz).toBe('10 დეკემბერი, 2026');
      }
    } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
  });
  it('ცუდი მნიშვნელობა ცარიელ სტრიქონს აბრუნებს', () => {
    for (const bad of ['', 'გუშინ', undefined, NaN, {}]) expect(kaDay(bad)).toBe('');
  });
});

describe('საიტის ფორმატერები', () => {
  it('თარიღი და თანხა ახალ ფუნქციებს იყენებს', () => {
    expect(fmtDate('2026-12-09')).toBe('9 დეკემბერი, 2026');
    expect(money(1234567.5, 'GEL')).toBe('1 234 567,5 ₾');
    expect(money(20, 'USD')).toBe('20 $');
    expect(fmtDay('2026-12-20')).toBe('20 დეკემბერი, 2026');
    expect(dateRange({ starts_on: '2026-12-20', ends_on: '2026-12-21' })).toBe('20 დეკემბერი, 2026 – 21 დეკემბერი, 2026');
  });

  it('კოდში ბრაუზერის ქართულ ფორმატზე დაყრდნობა აღარ არის', () => {
    const root = fileURLToPath(new URL('../../src/', import.meta.url));
    const files = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => /\.(js|astro|mjs)$/.test(f));
    const bad = [];
    for (const f of files) {
      const text = fs.readFileSync(path.join(root, f), 'utf8');
      text.split('\n').forEach((line, i) => {
        if (/^\s*\/\//.test(line)) return;
        if (/(toLocale\w*String|localeCompare|Intl\.\w+)\([^)]*['"]ka(-GE)?['"]/.test(line)) bad.push(`${f}:${i + 1}`);
      });
    }
    expect(files.length).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });
});
