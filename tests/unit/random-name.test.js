import { describe, it, expect } from 'vitest';
import { cleanName, rollName } from '../../src/lib/random-name.js';

const client = (res) => ({ calls: [], rpc(fn, args) { this.calls.push([fn, args]); return typeof res === 'function' ? res() : Promise.resolve(res); } });

describe('cleanName', () => {
  it('ორსიტყვიან სახელს უცვლელად იღებს, ზედმეტ ჰარებს ასწორებს', () => {
    expect(cleanName('მამაცი მოთამაშე')).toBe('მამაცი მოთამაშე');
    expect(cleanName('  ჭკვიანი   გეიმერი 27 ')).toBe('ჭკვიანი გეიმერი 27');
  });

  it('ცარიელს, გრძელს და არა-ტექსტს არ იღებს', () => {
    for (const bad of ['', '   ', 'ა'.repeat(41), null, undefined, 42, {}, ['მამაცი გმირი']]) expect(cleanName(bad), String(bad)).toBeNull();
    expect(cleanName('ა'.repeat(40))).toBe('ა'.repeat(40)); // ქართული ასო ერთ სიმბოლოდ ითვლება
  });
});

describe('rollName', () => {
  it('იძახებს roll_name-ს და აბრუნებს სახელს', async () => {
    const c = client({ data: 'ნიჭიერი დეველოპერი', error: null });
    expect(await rollName(c)).toEqual({ name: 'ნიჭიერი დეველოპერი' });
    expect(c.calls).toEqual([['roll_name', undefined]]);
  });

  it('ბაზის შეცდომა, ცარიელი პასუხი ან ქსელის ჩავარდნა = error', async () => {
    expect(await rollName(client({ data: null, error: { message: 'not signed in' } }))).toEqual({ error: true });
    expect(await rollName(client({ data: '', error: null }))).toEqual({ error: true });
    expect(await rollName(client(() => Promise.reject(new Error('offline'))))).toEqual({ error: true });
  });
});
