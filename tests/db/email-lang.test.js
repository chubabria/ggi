// მეილის ენა (024_email_lang.sql): მეილის სკრიპტების სიებს (studio_subscribers, digest_notifications) წევრის ენა ახლავს,
// და ორივე ისევ მხოლოდ სერვერის გასაღებით იხსნება.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, SERVICE } from './helpers.js';

let t;
beforeEach(async () => { t = await createDb(); });

const follow = (u, slug = 'anti-gaming-studio') => t.as(u, 'insert into public.studio_follows (studio_slug) values ($1)', [slug]);
const note = (u, kind = 'pitch_approved') => t.admin(`insert into public.notifications (user_id, kind, data) values ($1, $2, '{"game":"hellven","count":1}')`, [u, kind]);

describe('მეილის ენა სკრიპტების სიებში', () => {
  it('studio_subscribers: თითო გამომწერს თავისი ენა (რეგისტრაციიდან ან set_my_lang-იდან)', async () => {
    const ka = await t.signUpRaw({}, 'ka@example.test');
    const en = await t.signUpRaw({ lang: 'en' }, 'en@example.test');
    const changed = await t.signUpRaw({}, 'changed@example.test');
    for (const u of [ka, en, changed]) await follow(u);
    await t.as(changed, "select public.set_my_lang('en')");
    const { rows } = await t.as(SERVICE, 'select email, lang from public.studio_subscribers() order by email');
    expect(rows).toEqual([
      { email: 'changed@example.test', lang: 'en' },
      { email: 'en@example.test', lang: 'en' },
      { email: 'ka@example.test', lang: 'ka' },
    ]);
  });

  it('digest_notifications: შეტყობინებას მიმღების ენა ახლავს', async () => {
    const ka = await t.signUpRaw({}, 'ka@example.test');
    const en = await t.signUpRaw({ lang: 'en' }, 'en@example.test');
    await note(ka);
    await note(en, 'pitch_sent');
    const { rows } = await t.as(SERVICE, 'select email, kind, lang from public.digest_notifications() order by id');
    expect(rows).toEqual([
      { email: 'ka@example.test', kind: 'pitch_approved', lang: 'ka' },
      { email: 'en@example.test', kind: 'pitch_sent', lang: 'en' },
    ]);
  });

  it('სიები ისევ დახურულია სტუმრისთვის და წევრისთვის; ფუნქციები security definer ცარიელი search_path-ით', async () => {
    const u = await t.signUp({}, 'a@example.test');
    for (const fn of ['studio_subscribers', 'digest_notifications']) {
      await expect(t.as(null, `select * from public.${fn}()`)).rejects.toThrow(/permission denied/);
      await expect(t.as(u, `select * from public.${fn}()`)).rejects.toThrow(/permission denied/);
      const { rows } = await t.admin('select prosecdef, proconfig from pg_proc where proname = $1', [fn]);
      expect(rows).toEqual([{ prosecdef: true, proconfig: ['search_path=""'] }]);
    }
  });
});
