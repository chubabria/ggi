// წევრის ენა (023_profile_lang.sql): ახალი ანგარიში ენას user_metadata.lang-იდან იღებს, წევრი მას my_lang/set_my_lang-ით
// კითხულობს და ცვლის, სხვისი ენა არავის უჩანს.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from './helpers.js';

let t;
beforeEach(async () => { t = await createDb(); });

describe('profiles.lang', () => {
  it('ნაგულისხმევად ka, user_metadata.lang = en-ზე en', async () => {
    const ka = await t.signUpRaw({}, 'ka@example.com');
    const en = await t.signUpRaw({ lang: 'en' }, 'en@example.com');
    const lang = async (u) => (await t.admin('select lang from public.profiles where id = $1', [u])).rows[0].lang;
    expect(await lang(ka)).toBe('ka');
    expect(await lang(en)).toBe('en');
  });

  it('წევრი თავის ენას ცვლის, არასწორ მნიშვნელობას ბაზა არ იღებს', async () => {
    const u = await t.signUp({}, 'a@example.com');
    expect((await t.as(u, 'select public.my_lang() as r')).rows[0].r).toBe('ka');
    expect((await t.as(u, "select public.set_my_lang('en') as r")).rows[0].r).toBe('en');
    expect((await t.as(u, 'select public.my_lang() as r')).rows[0].r).toBe('en');
    await expect(t.as(u, "select public.set_my_lang('ru')")).rejects.toThrow(/bad_lang/);
  });

  it('სვეტი საჯარო არ არის', async () => {
    const u = await t.signUp({}, 'b@example.com');
    await expect(t.as(u, 'select lang from public.profiles limit 1')).rejects.toThrow();
  });
});
