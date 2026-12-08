// ბაზის გაღვიძების მოთხოვნა: სად მიდის, რა გასაღებით, და როდის არ მიდის საერთოდ.
import { describe, it, expect } from 'vitest';
import { pingRequest } from '../../scripts/lib/ping.mjs';

describe('pingRequest', () => {
  it('კითხულობს ერთ სტრიქონს საჯარო ხედიდან, საჯარო გასაღებით', () => {
    const r = pingRequest({ SUPABASE_URL: 'https://abc.supabase.co/', SUPABASE_ANON_KEY: ' anon ' });
    expect(r.url).toBe('https://abc.supabase.co/rest/v1/review_feed?select=id&limit=1');
    expect(r.headers).toEqual({ apikey: 'anon', authorization: 'Bearer anon' });
  });

  it('Supabase-ის გარეშე არაფერს აგზავნის', () => {
    for (const env of [undefined, {}, { SUPABASE_URL: 'https://abc.supabase.co' }, { SUPABASE_ANON_KEY: 'anon' }, { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' }]) {
      expect(pingRequest(env)).toBeNull();
    }
  });

  it('არასწორ ან დაუცველ მისამართზე გასაღებს არ აგზავნის', () => {
    for (const u of ['http://abc.supabase.co', 'abc.supabase.co', 'https://abc.supabase.co/x?y=1', 'https://a b.co', 'javascript:alert(1)']) {
      expect(pingRequest({ SUPABASE_URL: u, SUPABASE_ANON_KEY: 'anon' })).toBeNull();
    }
  });

  it('სერვერის საიდუმლო გასაღებს არ იყენებს', () => {
    const r = pingRequest({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'secret' });
    expect(JSON.stringify(r)).not.toContain('secret');
  });
});
