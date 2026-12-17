// ბაზის წესების ტესტი: ვინ რას ხედავს და რის შეცვლა შეუძლია. ეშვება supabase/schema.sql-ის ნამდვილ ტექსტზე.
import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, LONG, SERVICE } from './helpers.js';
import { POINTS } from '../../src/lib/levels.js';

let t, alice, bob, carol;
const review = (user, slug = 'hellven', rating = 4, body = LONG) =>
  t.as(user, 'insert into public.reviews (game_slug, rating, body) values ($1, $2, $3) returning id', [slug, rating, body])
    .then((r) => r.rows[0].id);
const points = async (user) =>
  (await t.as(null, 'select reviews, helpful, points from public.profile_stats where id = $1', [user])).rows[0];

beforeEach(async () => {
  t = await createDb();
  alice = await t.signUp({ full_name: 'Alice' });
  bob = await t.signUp();
  carol = await t.signUp();
});

describe('პროფილი', () => {
  it('რეგისტრაციაზე თავისით იქმნება, სწორი username-ით, შემთხვევითი სახელით (არა Google-ის) და არა ადმინად', async () => {
    const id = await t.signUpRaw({ full_name: 'Alice Smith' });
    const { rows } = await t.admin('select * from public.profiles where id = $1', [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].username).toMatch(/^user_[a-z0-9]{10}$/);
    expect(rows[0].display_name).toMatch(/^[\u10D0-\u10FA]+ [\u10D0-\u10FA]+$/); // 019: „მამაცი მოთამაშე“
    expect(rows[0].name_auto).toBe(true);
    expect(rows[0].role).toBe('user');
  });

  it('ძალიან გრძელი სერვისის სახელი რეგისტრაციას არ ტეხს', async () => {
    const id = await t.signUpRaw({ name: 'x'.repeat(200) });
    const { rows } = await t.admin('select display_name from public.profiles where id = $1', [id]);
    expect(rows[0].display_name).not.toContain('x');
    expect([...rows[0].display_name].length).toBeLessThanOrEqual(40);
  });

  it('სტუმარი კითხულობს, მაგრამ ვერ ცვლის', async () => {
    expect((await t.as(null, 'select id from public.profiles')).rows).toHaveLength(3);
    await expect(t.as(null, `update public.profiles set bio = 'x'`)).rejects.toThrow(/permission denied/);
  });

  it('მფლობელი ცვლის საკუთარს; სხვისი არ იცვლება', async () => {
    const own = await t.as(alice, `update public.profiles set display_name = 'ალისა', bio = 'გამარჯობა', username = 'alisa' where id = $1`, [alice]);
    expect(own.affectedRows).toBe(1);
    const other = await t.as(alice, `update public.profiles set display_name = 'hacked' where id = $1`, [bob]);
    expect(other.affectedRows).toBe(0);
  });

  it('საკუთარ თავს ადმინად ვერ აქცევს', async () => {
    await expect(t.as(alice, `update public.profiles set role = 'admin' where id = $1`, [alice])).rejects.toThrow(/permission denied/);
    expect((await t.admin('select role from public.profiles where id = $1', [alice])).rows[0].role).toBe('user');
  });

  it('პროფილს ხელით ვერ ქმნის და ვერ შლის', async () => {
    await expect(t.as(alice, `insert into public.profiles (id, username) values (gen_random_uuid(), 'ghost_user')`)).rejects.toThrow(/permission denied/);
    await expect(t.as(alice, 'delete from public.profiles where id = $1', [alice])).rejects.toThrow(/permission denied/);
  });

  it.each(['ab', 'Has Space', 'UPPER', 'ქართული', 'a'.repeat(25), '<script>'])('არასწორი username უარყოფილია: %s', async (name) => {
    await expect(t.as(alice, 'update public.profiles set username = $1 where id = $2', [name, alice])).rejects.toThrow(/check constraint/);
  });

  it('დაკავებული username უარყოფილია; bio 300 სიმბოლოს ვერ გადასცდება', async () => {
    await t.as(alice, `update public.profiles set username = 'taken' where id = $1`, [alice]);
    await expect(t.as(bob, `update public.profiles set username = 'taken' where id = $1`, [bob])).rejects.toThrow(/unique/);
    await expect(t.as(bob, 'update public.profiles set bio = $1 where id = $2', ['x'.repeat(301), bob])).rejects.toThrow(/check constraint/);
  });
});

describe('რევიუ', () => {
  it('წევრი წერს რევიუს და პირველ რევიუზე ბეჯს იღებს', async () => {
    const id = await review(alice);
    const { rows } = await t.admin('select user_id, status from public.reviews where id = $1', [id]);
    expect(rows[0]).toEqual({ user_id: alice, status: 'published' });
    const badges = await t.as(null, 'select badge from public.user_badges where user_id = $1', [alice]);
    expect(badges.rows.map((b) => b.badge)).toEqual(['first_review']);
  });

  it('მეორე რევიუზე ბეჯი არ მეორდება და შეცდომას არ იწვევს', async () => {
    await review(alice, 'hellven');
    await review(alice, 'sunrise');
    expect((await t.admin('select count(*)::int n from public.user_badges where user_id = $1', [alice])).rows[0].n).toBe(1);
  });

  it('სტუმარი რევიუს ვერ წერს', async () => {
    await expect(review(null)).rejects.toThrow(/permission denied|row-level security|null value/);
    expect((await t.admin('select count(*)::int n from public.reviews')).rows[0].n).toBe(0);
  });

  it('ერთ თამაშზე ერთი რევიუ', async () => {
    await review(alice);
    await expect(review(alice)).rejects.toThrow(/unique/);
  });

  it.each([
    ['მოკლე ტექსტი', 4, 'მოკლე'],
    ['ძალიან გრძელი ტექსტი', 4, 'x'.repeat(4001)],
    ['შეფასება 0', 0, LONG],
    ['შეფასება 6', 6, LONG],
  ])('უარყოფილია: %s', async (_n, rating, body) => {
    await expect(review(alice, 'hellven', rating, body)).rejects.toThrow(/check constraint/);
  });

  it('არასწორი game_slug უარყოფილია', async () => {
    await expect(review(alice, '../etc/passwd')).rejects.toThrow(/check constraint/);
  });

  it('სხვის სახელით ვერ დაწერს', async () => {
    await expect(t.as(alice, 'insert into public.reviews (game_slug, rating, body, user_id) values ($1, 5, $2, $3)', ['hellven', LONG, bob]))
      .rejects.toThrow(/permission denied/);
  });

  it('ავტორი ცვლის შეფასებას და ტექსტს; თარიღი ახლდება', async () => {
    const id = await review(alice);
    await t.admin(`update public.reviews set updated_at = '2020-01-01' where id = $1`, [id]);
    const res = await t.as(alice, 'update public.reviews set rating = 2, body = $1 where id = $2', [`${LONG} შეცვლილი`, id]);
    expect(res.affectedRows).toBe(1);
    const { rows } = await t.admin('select rating, updated_at from public.reviews where id = $1', [id]);
    expect(rows[0].rating).toBe(2);
    expect(new Date(rows[0].updated_at).getFullYear()).toBeGreaterThan(2020);
  });

  it('ავტორი ვერ ცვლის სტატუსს, თამაშს და ავტორს', async () => {
    const id = await review(alice);
    for (const set of [`status = 'published'`, `game_slug = 'sunrise'`, `user_id = '${bob}'`, `created_at = now()`]) {
      await expect(t.as(alice, `update public.reviews set ${set} where id = $1`, [id])).rejects.toThrow(/permission denied/);
    }
  });

  it('სხვის რევიუს ვერ ცვლის და ვერ შლის', async () => {
    const id = await review(alice);
    expect((await t.as(bob, 'update public.reviews set rating = 1 where id = $1', [id])).affectedRows).toBe(0);
    expect((await t.as(bob, 'delete from public.reviews where id = $1', [id])).affectedRows).toBe(0);
    expect((await t.as(null, 'delete from public.reviews where id = $1', [id])).affectedRows).toBe(0);
    expect((await t.admin('select rating from public.reviews where id = $1', [id])).rows[0].rating).toBe(4);
  });

  it('ავტორი შლის საკუთარს', async () => {
    const id = await review(alice);
    expect((await t.as(alice, 'delete from public.reviews where id = $1', [id])).affectedRows).toBe(1);
  });
});

describe('დამალული რევიუ', () => {
  it('სხვებს არ უჩანთ, ავტორს უჩანს, ქულას არ იძლევა', async () => {
    const id = await review(alice);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id]);
    await t.admin(`update public.reviews set status = 'hidden' where id = $1`, [id]);

    expect((await t.as(null, 'select id from public.review_feed')).rows).toHaveLength(0);
    expect((await t.as(bob, 'select id from public.reviews')).rows).toHaveLength(0);
    expect((await t.as(bob, 'select id from public.review_feed')).rows).toHaveLength(0);
    expect((await t.as(alice, 'select id from public.reviews')).rows).toHaveLength(1);
    expect(await points(alice)).toEqual({ reviews: 0, helpful: 0, points: 0 });
  });

  it('ავტორი დამალულს ვერ დააბრუნებს ტექსტის შეცვლით', async () => {
    const id = await review(alice);
    await t.admin(`update public.reviews set status = 'hidden' where id = $1`, [id]);
    await t.as(alice, 'update public.reviews set body = $1 where id = $2', [`${LONG} კიდევ`, id]);
    expect((await t.admin('select status from public.reviews where id = $1', [id])).rows[0].status).toBe('hidden');
  });
});

describe('„სასარგებლოა“', () => {
  it('საკუთარ რევიუს ვერ შეაფასებს', async () => {
    const id = await review(alice);
    await expect(t.as(alice, 'insert into public.review_votes (review_id) values ($1)', [id])).rejects.toThrow(/row-level security/);
  });

  it('სხვისას აფასებს ერთხელ', async () => {
    const id = await review(alice);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id]);
    await expect(t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id])).rejects.toThrow(/unique|duplicate/);
  });

  it('სტუმარი და სხვის სახელით ხმის მიცემა უარყოფილია', async () => {
    const id = await review(alice);
    await expect(t.as(null, 'insert into public.review_votes (review_id) values ($1)', [id])).rejects.toThrow(/permission denied/);
    await expect(t.as(bob, 'insert into public.review_votes (review_id, user_id) values ($1, $2)', [id, carol])).rejects.toThrow(/row-level security/);
  });

  it('საკუთარ ხმას იღებს უკან, სხვისას ვერა', async () => {
    const id = await review(alice);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id]);
    expect((await t.as(carol, 'delete from public.review_votes where review_id = $1', [id])).affectedRows).toBe(0);
    expect((await t.as(bob, 'delete from public.review_votes where review_id = $1', [id])).affectedRows).toBe(1);
  });

  it('review_feed აჩვენებს ხმების რაოდენობას და ავტორის სახელს', async () => {
    const id = await review(alice);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id]);
    await t.as(carol, 'insert into public.review_votes (review_id) values ($1)', [id]);
    const { rows } = await t.as(null, 'select * from public.review_feed where game_slug = $1', ['hellven']);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, helpful: 2, display_name: 'Alice', rating: 4 });
    expect(rows[0]).not.toHaveProperty('status');
  });
});

describe('ქულები', () => {
  it('ახალ წევრს 0 ქულა აქვს', async () => {
    expect(await points(alice)).toEqual({ reviews: 0, helpful: 0, points: 0 });
  });

  it('ფორმულა: რევიუ + „სასარგებლოა“ + ხელით დარიცხული (იგივე, რაც levels.js-ში)', async () => {
    const a = await review(alice, 'hellven');
    await review(alice, 'sunrise');
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [a]);
    await t.as(carol, 'insert into public.review_votes (review_id) values ($1)', [a]);
    expect(await points(alice)).toEqual({ reviews: 2, helpful: 2, points: 2 * POINTS.review + 2 * POINTS.helpful });

    await t.admin(`insert into public.point_awards (user_id, points, reason) values ($1, 10, 'ტესტირება')`, [alice]);
    expect((await points(alice)).points).toBe(2 * POINTS.review + 2 * POINTS.helpful + 10);
    // ხმის მიმცემი ქულას არ იღებს
    expect((await points(bob)).points).toBe(0);
  });

  it('რევიუს წაშლით მისი ქულებიც ქრება', async () => {
    const id = await review(alice);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [id]);
    await t.as(alice, 'delete from public.reviews where id = $1', [id]);
    expect(await points(alice)).toEqual({ reviews: 0, helpful: 0, points: 0 });
  });

  it('წევრი საკუთარ თავს ქულას და ბეჯს ვერ დაურიცხავს', async () => {
    for (const who of [alice, null]) {
      await expect(t.as(who, `insert into public.point_awards (user_id, points, reason) values ($1, 9999, 'x')`, [alice])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, `insert into public.user_badges (user_id, badge) values ($1, 'founder')`, [alice])).rejects.toThrow(/permission denied/);
    }
    await review(alice);
    await expect(t.as(alice, 'delete from public.user_badges where user_id = $1', [alice])).rejects.toThrow(/permission denied/);
  });

  it('profile_stats ადმინის ნიშანს და ელფოსტას არ აჩენს', async () => {
    const { fields } = await t.as(null, 'select * from public.profile_stats limit 1');
    expect(fields.map((f) => f.name).sort()).toEqual(['bio', 'created_at', 'display_name', 'helpful', 'id', 'points', 'reviews', 'username']);
  });
});

describe('ანგარიშის წაშლა', () => {
  it('სტუმარი ვერ იძახებს', async () => {
    await expect(t.as(null, 'select public.delete_my_account()')).rejects.toThrow(/permission denied/);
  });

  it('შლის მხოლოდ საკუთარ ანგარიშს და მის ყველა კვალს', async () => {
    const a = await review(alice);
    const b = await review(bob);
    await t.as(alice, 'insert into public.review_votes (review_id) values ($1)', [b]);
    await t.as(bob, 'insert into public.review_votes (review_id) values ($1)', [a]);
    await t.admin(`insert into public.point_awards (user_id, points, reason) values ($1, 5, 'x')`, [alice]);

    await t.as(alice, 'select public.delete_my_account()');

    const n = async (sql) => (await t.admin(sql, [alice])).rows[0].n;
    expect(await n('select count(*)::int n from auth.users where id = $1')).toBe(0);
    expect(await n('select count(*)::int n from public.profiles where id = $1')).toBe(0);
    expect(await n('select count(*)::int n from public.reviews where user_id = $1')).toBe(0);
    expect(await n('select count(*)::int n from public.review_votes where user_id = $1')).toBe(0);
    expect(await n('select count(*)::int n from public.point_awards where user_id = $1')).toBe(0);
    expect(await n('select count(*)::int n from public.user_badges where user_id = $1')).toBe(0);

    // ბობი ხელუხლებელია; ალისას მიცემული ხმა მის რევიუს მოაკლდა.
    expect((await t.admin('select count(*)::int n from auth.users')).rows[0].n).toBe(2);
    expect(await points(bob)).toEqual({ reviews: 1, helpful: 0, points: POINTS.review });
  });
});

describe('სტუდიის გამოწერა', () => {
  const follow = (user, slug = 'anti-gaming-studio') =>
    t.as(user, 'insert into public.studio_follows (studio_slug) values ($1) returning token', [slug]).then((r) => r.rows[0].token);
  const mine = async (user) => (await t.as(user, 'select studio_slug from public.studio_follows order by studio_slug')).rows.map((r) => r.studio_slug);

  it('წევრი იწერს და ხედავს მხოლოდ საკუთარ გამოწერებს', async () => {
    await follow(alice);
    await follow(alice, 'storm-games');
    await follow(bob);
    expect(await mine(alice)).toEqual(['anti-gaming-studio', 'storm-games']);
    expect(await mine(bob)).toEqual(['anti-gaming-studio']);
    expect(await mine(carol)).toEqual([]);
  });

  it('სტუმარი ვერც იწერს და ვერც სიას კითხულობს', async () => {
    await follow(alice);
    await expect(t.as(null, 'insert into public.studio_follows (studio_slug) values ($1)', ['x'])).rejects.toThrow();
    await expect(t.as(null, 'select * from public.studio_follows')).rejects.toThrow(/permission denied/);
  });

  it('სხვის სახელით გამოწერა და გასაღების თვითონ დაყენება შეუძლებელია', async () => {
    await expect(t.as(alice, 'insert into public.studio_follows (studio_slug, user_id) values ($1, $2)', ['x', bob])).rejects.toThrow(/permission denied/);
    await expect(t.as(alice, 'insert into public.studio_follows (studio_slug, token) values ($1, gen_random_uuid())', ['x'])).rejects.toThrow(/permission denied/);
  });

  it('ერთი სტუდია ორჯერ არ იწერება; არასწორი სლაგი უარყოფილია', async () => {
    await follow(alice);
    await expect(follow(alice)).rejects.toThrow();
    await expect(follow(alice, 'Bad Slug!')).rejects.toThrow();
    await expect(follow(alice, 'a'.repeat(81))).rejects.toThrow();
  });

  it('ჩანაწერის შეცვლა შეუძლებელია (მხოლოდ დამატება და წაშლა)', async () => {
    await follow(alice);
    await expect(t.as(alice, `update public.studio_follows set studio_slug = 'other'`)).rejects.toThrow(/permission denied/);
  });

  it('წევრი აუქმებს მხოლოდ საკუთარს', async () => {
    await follow(alice);
    await follow(bob);
    const res = await t.as(bob, 'delete from public.studio_follows where studio_slug = $1', ['anti-gaming-studio']);
    expect(res.affectedRows).toBe(1);
    expect(await mine(alice)).toEqual(['anti-gaming-studio']);
    expect(await mine(bob)).toEqual([]);
  });

  it('200-ზე მეტი გამოწერა არ ემატება', async () => {
    await t.admin(`insert into public.studio_follows (user_id, studio_slug) select $1, 's-' || n from generate_series(1, 200) n`, [alice])
      .catch(() => {}); // ტრიგერი ბოლო სტრიქონებზეც მოქმედებს; ქვემოთ ზუსტ რაოდენობას ვამოწმებთ
    const { rows } = await t.admin('select count(*)::int as n from public.studio_follows where user_id = $1', [alice]);
    expect(rows[0].n).toBe(200);
    await expect(follow(alice, 'one-more')).rejects.toThrow(/too many subscriptions/);
    await follow(bob, 'one-more'); // სხვას ეს ლიმიტი არ ეხება
  });

  it('მეილის ბმულით გაუქმება: სწორი გასაღები შლის მხოლოდ იმ ერთს, შესვლის გარეშე', async () => {
    const token = await follow(alice);
    await follow(alice, 'storm-games');
    await follow(bob);
    expect((await t.as(null, 'select public.unsubscribe($1) as ok', [token])).rows[0].ok).toBe(true);
    expect(await mine(alice)).toEqual(['storm-games']);
    expect(await mine(bob)).toEqual(['anti-gaming-studio']);
    expect((await t.as(null, 'select public.unsubscribe($1) as ok', [token])).rows[0].ok).toBe(false); // მეორედ აღარაფერია
    expect((await t.as(null, 'select public.unsubscribe(gen_random_uuid()) as ok')).rows[0].ok).toBe(false);
  });

  it('მისამართების სიას მხოლოდ სერვერის გასაღები ხსნის', async () => {
    const dave = await t.signUp({}, 'dave@example.test');
    const erin = await t.signUp({}, 'erin@example.test');
    const token = await follow(dave);
    await follow(erin, 'storm-games');
    await follow(alice); // ელფოსტის გარეშე ანგარიში სიაში არ ხვდება
    await expect(t.as(null, 'select * from public.studio_subscribers()')).rejects.toThrow(/permission denied/);
    await expect(t.as(dave, 'select * from public.studio_subscribers()')).rejects.toThrow(/permission denied/);
    const { rows } = await t.as(SERVICE, 'select * from public.studio_subscribers() order by email');
    expect(rows).toEqual([
      { studio_slug: 'anti-gaming-studio', email: 'dave@example.test', token, lang: 'ka' }, // lang: 024 (მეილის ენა)
      { studio_slug: 'storm-games', email: 'erin@example.test', token: expect.any(String), lang: 'ka' },
    ]);
  });

  it('ანგარიშის წაშლა გამოწერებსაც შლის', async () => {
    await follow(alice);
    await t.as(alice, 'select public.delete_my_account()');
    const { rows } = await t.admin('select count(*)::int as n from public.studio_follows');
    expect(rows[0].n).toBe(0);
  });
});

describe('როლები', () => {
  let mod, admin, boss;
  const setRole = (id, role) => t.admin('update public.profiles set role = $2 where id = $1', [id, role]);
  const roleOf = async (id) => (await t.admin('select role from public.profiles where id = $1', [id])).rows[0].role;
  const rank = async (user) => (await t.as(user, 'select public.my_rank() as r')).rows[0].r;
  const log = async () => (await t.admin('select actor_id, action, target_user, target_review, detail from public.mod_log order by id')).rows;

  beforeEach(async () => {
    mod = await t.signUp({ name: 'Mod' });
    admin = await t.signUp({ name: 'Admin' });
    boss = await t.signUp({ name: 'Boss' });
    await setRole(mod, 'moderator');
    await setRole(admin, 'admin');
    await setRole(boss, 'super_admin');
  });

  it('საფეხურები: სტუმარი და წევრი 0, მოდერატორი 1, ადმინი 2, სუპერ ადმინი 3', async () => {
    expect([await rank(null), await rank(alice), await rank(mod), await rank(admin), await rank(boss)]).toEqual([0, 0, 1, 2, 3]);
  });

  it('უცნობი როლი ბაზაში ვერ ჩაიწერება', async () => {
    await expect(setRole(alice, 'god')).rejects.toThrow();
  });

  it('როლი საჯაროდ არ იკითხება: არც ცხრილიდან, არც ხედიდან', async () => {
    await expect(t.as(null, 'select role from public.profiles')).rejects.toThrow(/permission denied/);
    await expect(t.as(alice, 'select * from public.profiles')).rejects.toThrow(/permission denied/);
    const { rows } = await t.as(null, 'select id, username, display_name, bio, created_at from public.profiles where id = $1', [admin]);
    expect(rows).toHaveLength(1);
    const { fields } = await t.as(null, 'select * from public.profile_stats limit 1');
    expect(fields.map((f) => f.name)).not.toContain('role');
  });

  describe('რევიუს დამალვა', () => {
    it('მოდერატორი მალავს მიზეზით და აბრუნებს; ორივე ჟურნალში იწერება', async () => {
      const id = await review(alice);
      await t.as(mod, 'select public.moderate_review($1, true, $2)', [id, '  სპამი  ']);
      expect((await t.as(null, 'select id from public.review_feed')).rows).toEqual([]);
      expect((await t.as(alice, 'select status from public.reviews where id = $1', [id])).rows[0].status).toBe('hidden'); // ავტორი საკუთარს ხედავს
      expect((await t.as(bob, 'select id from public.reviews where id = $1', [id])).rows).toEqual([]);
      expect((await points(alice)).points).toBe(0); // დამალული რევიუ ქულას არ იძლევა
      await t.as(mod, 'select public.moderate_review($1, false)', [id]);
      expect((await t.as(null, 'select id from public.review_feed')).rows).toHaveLength(1);
      expect(await log()).toEqual([
        { actor_id: mod, action: 'review_hide', target_user: alice, target_review: id, detail: { reason: 'სპამი' } },
        { actor_id: mod, action: 'review_restore', target_user: alice, target_review: id, detail: {} },
      ]);
    });

    it('წევრი და სტუმარი ვერ მალავს; ავტორი საკუთარ დამალულს ვერ აბრუნებს', async () => {
      const id = await review(alice);
      await expect(t.as(bob, 'select public.moderate_review($1, true, $2)', [id, 'არ მომწონს'])).rejects.toThrow(/forbidden/);
      await expect(t.as(null, 'select public.moderate_review($1, true, $2)', [id, 'არ მომწონს'])).rejects.toThrow(/permission denied/);
      await t.as(mod, 'select public.moderate_review($1, true, $2)', [id, 'სპამი']);
      await expect(t.as(alice, 'select public.moderate_review($1, false)', [id])).rejects.toThrow(/forbidden/);
      await expect(t.as(alice, `update public.reviews set status = 'published' where id = $1`, [id])).rejects.toThrow(/permission denied/);
    });

    it('დამალვას მიზეზი სჭირდება; არარსებული რევიუ შეცდომაა', async () => {
      const id = await review(alice);
      for (const bad of [null, '', '  ', 'ab', 'x'.repeat(301)]) {
        await expect(t.as(mod, 'select public.moderate_review($1, true, $2)', [id, bad])).rejects.toThrow(/reason required/);
      }
      await expect(t.as(mod, 'select public.moderate_review(gen_random_uuid(), true, $1)', ['სპამი'])).rejects.toThrow(/not found/);
      expect(await log()).toEqual([]);
    });

    it('გუნდი ხედავს დამალულ რევიუებს, წევრი ვერა', async () => {
      const id = await review(alice);
      await t.as(admin, 'select public.moderate_review($1, true, $2)', [id, 'სპამი']);
      for (const staff of [mod, admin, boss]) {
        expect((await t.as(staff, `select id from public.reviews where status = 'hidden'`)).rows).toEqual([{ id }]);
      }
      expect((await t.as(carol, `select id from public.reviews where status = 'hidden'`)).rows).toEqual([]);
    });
  });

  describe('ქულები და ბეჯები', () => {
    it('ადმინი არიცხავს და აკლებს ქულას მიზეზით; პროფილზე აისახება და ჟურნალში იწერება', async () => {
      await t.as(admin, 'select public.award_points($1, 40, $2)', [alice, 'ტურნირის გამარჯვება']);
      await t.as(boss, 'select public.award_points($1, -10, $2)', [alice, 'შესწორება']);
      expect((await points(alice)).points).toBe(30);
      expect((await log()).map((l) => [l.actor_id, l.action, l.target_user, l.detail.points])).toEqual([[admin, 'points', alice, 40], [boss, 'points', alice, -10]]);
    });

    it('მოდერატორი და წევრი ქულას ვერ არიცხავს; საკუთარ თავს ადმინიც ვერა', async () => {
      await expect(t.as(mod, 'select public.award_points($1, 10, $2)', [alice, 'მიზეზი'])).rejects.toThrow(/forbidden/);
      await expect(t.as(alice, 'select public.award_points($1, 10, $2)', [bob, 'მიზეზი'])).rejects.toThrow(/forbidden/);
      await expect(t.as(admin, 'select public.award_points($1, 10, $2)', [admin, 'მიზეზი'])).rejects.toThrow(/not yourself/);
      await expect(t.as(boss, 'select public.award_points($1, 10, $2)', [boss, 'მიზეზი'])).rejects.toThrow(/not yourself/);
      await expect(t.as(alice, 'insert into public.point_awards (user_id, points, reason) values ($1, 999, $2)', [alice, 'x'])).rejects.toThrow(/permission denied/);
    });

    it('ქულის ზღვრები და მიზეზი', async () => {
      for (const bad of [0, 501, -501, null]) {
        await expect(t.as(admin, 'select public.award_points($1, $2, $3)', [alice, bad, 'მიზეზი'])).rejects.toThrow(/bad points/);
      }
      for (const bad of [null, '', 'ab', 'x'.repeat(201)]) {
        await expect(t.as(admin, 'select public.award_points($1, 5, $2)', [alice, bad])).rejects.toThrow(/reason required/);
      }
      await expect(t.as(admin, 'select public.award_points(gen_random_uuid(), 5, $1)', ['მიზეზი'])).rejects.toThrow(/not found/);
      expect((await points(alice)).points).toBe(0);
    });

    it('ბეჯის მიცემა და წართმევა', async () => {
      await t.as(admin, 'select public.set_badge($1, $2, true)', [alice, 'tester']);
      await t.as(admin, 'select public.set_badge($1, $2, true)', [alice, 'tester']); // მეორედ არ ორმაგდება
      expect((await t.as(null, 'select badge from public.user_badges where user_id = $1', [alice])).rows).toEqual([{ badge: 'tester' }]);
      await t.as(admin, 'select public.set_badge($1, $2, false)', [alice, 'tester']);
      expect((await t.as(null, 'select badge from public.user_badges where user_id = $1', [alice])).rows).toEqual([]);
      await expect(t.as(mod, 'select public.set_badge($1, $2, true)', [alice, 'tester'])).rejects.toThrow(/forbidden/);
      await expect(t.as(admin, 'select public.set_badge($1, $2, true)', [admin, 'tester'])).rejects.toThrow(/not yourself/);
      await expect(t.as(admin, 'select public.set_badge($1, $2, true)', [alice, '<b>bad</b>'])).rejects.toThrow(/bad badge/);
    });
  });

  describe('როლის მინიჭება', () => {
    it('ადმინი ნიშნავს და ხსნის მოდერატორს', async () => {
      await t.as(admin, 'select public.set_role($1, $2)', [alice, 'moderator']);
      expect(await roleOf(alice)).toBe('moderator');
      expect(await rank(alice)).toBe(1);
      await t.as(admin, 'select public.set_role($1, $2)', [alice, 'user']);
      expect(await roleOf(alice)).toBe('user');
      expect((await log()).map((l) => [l.action, l.detail])).toEqual([['role', { from: 'user', to: 'moderator' }], ['role', { from: 'moderator', to: 'user' }]]);
    });

    it('ადმინი ადმინს ვერ ნიშნავს და სხვა ადმინს ან სუპერ ადმინს ვერ ეხება', async () => {
      const admin2 = await t.signUp();
      await setRole(admin2, 'admin');
      await expect(t.as(admin, 'select public.set_role($1, $2)', [alice, 'admin'])).rejects.toThrow(/forbidden/);
      await expect(t.as(admin, 'select public.set_role($1, $2)', [admin2, 'user'])).rejects.toThrow(/forbidden/);
      await expect(t.as(admin, 'select public.set_role($1, $2)', [boss, 'user'])).rejects.toThrow(/forbidden/);
      expect([await roleOf(alice), await roleOf(admin2), await roleOf(boss)]).toEqual(['user', 'admin', 'super_admin']);
    });

    it('სუპერ ადმინი ნიშნავს და ხსნის ადმინს', async () => {
      await t.as(boss, 'select public.set_role($1, $2)', [alice, 'admin']);
      expect(await roleOf(alice)).toBe('admin');
      await t.as(boss, 'select public.set_role($1, $2)', [admin, 'user']);
      expect(await roleOf(admin)).toBe('user');
    });

    it('სუპერ ადმინობა საიტიდან არ ინიშნება, არც სხვა სუპერ ადმინი იხსნება', async () => {
      const boss2 = await t.signUp();
      await setRole(boss2, 'super_admin');
      await expect(t.as(boss, 'select public.set_role($1, $2)', [alice, 'super_admin'])).rejects.toThrow(/bad role/);
      await expect(t.as(boss, 'select public.set_role($1, $2)', [boss2, 'admin'])).rejects.toThrow(/forbidden/);
    });

    it('საკუთარ როლს ვერავინ იცვლის; მოდერატორი და წევრი როლებს ვერ ეხება', async () => {
      for (const who of [admin, boss]) await expect(t.as(who, 'select public.set_role($1, $2)', [who, 'user'])).rejects.toThrow(/not yourself/);
      await expect(t.as(mod, 'select public.set_role($1, $2)', [alice, 'moderator'])).rejects.toThrow(/forbidden/);
      await expect(t.as(alice, 'select public.set_role($1, $2)', [alice, 'admin'])).rejects.toThrow(/forbidden/);
      await expect(t.as(null, 'select public.set_role($1, $2)', [alice, 'admin'])).rejects.toThrow(/permission denied/);
      await expect(t.as(admin, 'select public.set_role($1, $2)', [alice, 'god'])).rejects.toThrow(/bad role/);
      await expect(t.as(admin, 'select public.set_role(gen_random_uuid(), $1)', ['moderator'])).rejects.toThrow(/not found/);
    });

    it('იგივე როლის ხელახლა მინიჭება ჟურნალს არ ავსებს', async () => {
      await t.as(admin, 'select public.set_role($1, $2)', [alice, 'user']);
      expect(await log()).toEqual([]);
    });
  });

  describe('ჟურნალი და მომხმარებლების ძებნა', () => {
    it('ჟურნალს მხოლოდ გუნდი კითხულობს და ვერავინ ცვლის', async () => {
      await t.as(admin, 'select public.award_points($1, 5, $2)', [alice, 'მიზეზი']);
      expect((await t.as(mod, 'select action from public.mod_log')).rows).toEqual([{ action: 'points' }]);
      expect((await t.as(alice, 'select action from public.mod_log')).rows).toEqual([]);
      await expect(t.as(null, 'select action from public.mod_log')).rejects.toThrow(/permission denied/);
      for (const sql of ['delete from public.mod_log', `update public.mod_log set action = 'x'`, `insert into public.mod_log (action) values ('x')`]) {
        await expect(t.as(boss, sql)).rejects.toThrow(/permission denied/);
      }
    });

    it('ანგარიშის წაშლა ჟურნალს ტოვებს, სახელის გარეშე', async () => {
      await t.as(admin, 'select public.award_points($1, 5, $2)', [alice, 'მიზეზი']);
      await t.as(alice, 'select public.delete_my_account()');
      expect((await log()).map((l) => [l.actor_id, l.target_user])).toEqual([[admin, null]]);
    });

    it('ძებნა: გუნდი ხედავს როლებს, ჯერ მაღალი როლი; წევრი ვერ იყენებს', async () => {
      const all = (await t.as(mod, 'select * from public.staff_users()')).rows;
      expect(all.slice(0, 3).map((u) => u.role)).toEqual(['super_admin', 'admin', 'moderator']);
      expect(all).toHaveLength(6);
      const found = (await t.as(mod, 'select username, display_name, role, points from public.staff_users($1)', ['ALI'])).rows;
      expect(found).toEqual([{ username: expect.stringMatching(/^user_/), display_name: 'Alice', role: 'user', points: 0 }]);
      expect((await t.as(mod, 'select * from public.staff_users($1)', ['%'])).rows).toEqual([]); // % ჩვეულებრივი სიმბოლოა
      await expect(t.as(alice, 'select * from public.staff_users()')).rejects.toThrow(/forbidden/);
      await expect(t.as(null, 'select * from public.staff_users()')).rejects.toThrow(/permission denied/);
    });
  });
});

describe('მიგრაცია 002 არსებულ ბაზაზე', () => {
  it('ძველი ადმინი ადმინად რჩება, დანარჩენი წევრად; is_admin სვეტი ქრება', async () => {
    let oldAdmin, plain;
    const db = await createDb({
      before: async (pg, file) => {
        if (file !== '002_roles.sql') return;
        oldAdmin = (await pg.query(`insert into auth.users default values returning id`)).rows[0].id;
        plain = (await pg.query(`insert into auth.users default values returning id`)).rows[0].id;
        await pg.query('update public.profiles set is_admin = true where id = $1', [oldAdmin]);
      },
    });
    const { rows } = await db.admin('select id, role from public.profiles');
    expect(Object.fromEntries(rows.map((r) => [r.id, r.role]))).toEqual({ [oldAdmin]: 'admin', [plain]: 'user' });
    await expect(db.admin('select is_admin from public.profiles')).rejects.toThrow();
  });
});

describe('აქტივობის ქულები', () => {
  const act = async (user, kind, ref = 'x') => (await t.as(user, 'select public.log_activity($1, $2) as n', [kind, ref])).rows[0].n;

  it('ქულები ემთხვევა levels.js-ს', async () => {
    expect(await act(alice, 'watch', 'v1')).toBe(POINTS.watch);
    expect(await act(alice, 'read', 'n1')).toBe(POINTS.read);
    expect(await act(alice, 'store', 'hellven')).toBe(POINTS.store);
    expect(await act(alice, 'visit')).toBe(POINTS.visit);
    expect((await points(alice)).points).toBe(POINTS.watch + POINTS.read + POINTS.store + POINTS.visit);
  });

  it('ერთი და იგივე ორჯერ არ ითვლება; შემოსვლა დღეში ერთხელ', async () => {
    expect(await act(alice, 'watch', 'v1')).toBe(2);
    expect(await act(alice, 'watch', 'v1')).toBe(0);
    expect(await act(alice, 'visit', 'whatever')).toBe(1);
    expect(await act(alice, 'visit', 'another-try')).toBe(0);
    expect((await points(alice)).points).toBe(3);
  });

  it(`დღეში ${POINTS.dailyCap} ქულაზე მეტი არ გროვდება; ლიმიტის შემდეგ ნანახი მეორე დღეს ჩაითვლება`, async () => {
    expect(await act(alice, 'watch', 'v1')).toBe(2);
    expect(await act(alice, 'watch', 'v2')).toBe(2);
    expect(await act(alice, 'read', 'n1')).toBe(1);
    expect(await act(alice, 'watch', 'v3')).toBe(1); // დარჩენილი 1
    expect(await act(alice, 'watch', 'v4')).toBe(0);
    expect(await act(alice, 'read', 'n2')).toBe(0);
    expect((await points(alice)).points).toBe(POINTS.dailyCap);
    await t.admin(`update public.activity set day = day - 1 where user_id = $1`, [alice]); // „გუშინ“
    expect(await act(alice, 'watch', 'v4')).toBe(2);
    expect(await act(alice, 'watch', 'v3')).toBe(0); // გუშინ უკვე ჩაითვალა
    expect(await act(bob, 'watch', 'v1')).toBe(2); // სხვის ლიმიტს არ ეხება
  });

  it('სტუმარი ქულას ვერ იღებს; უცნობი ტიპი და ცუდი მისამართი უარყოფილია', async () => {
    await expect(t.as(null, 'select public.log_activity($1, $2)', ['read', 'n1'])).rejects.toThrow(/permission denied/);
    await expect(act(alice, 'review', 'n1')).rejects.toThrow(/bad kind/);
    await expect(act(alice, null, 'n1')).rejects.toThrow(/bad kind/);
    for (const bad of ['', 'a b', '<script>', 'x'.repeat(81), null]) await expect(act(alice, 'read', bad)).rejects.toThrow(/bad ref/);
  });

  it('პირდაპირ ჩაწერა, შეცვლა და წაშლა შეუძლებელია', async () => {
    await act(alice, 'read', 'n1');
    for (const sql of [
      `insert into public.activity (kind, ref, points, day) values ('watch', 'zz', 5, current_date)`,
      `update public.activity set points = 5`, `delete from public.activity`,
    ]) await expect(t.as(alice, sql)).rejects.toThrow(/permission denied/);
  });

  it('რას უყურა და რა წაიკითხა, მხოლოდ თვითონ ხედავს; საჯაროდ მხოლოდ ჯამია', async () => {
    await act(alice, 'watch', 'secret-video');
    expect((await t.as(alice, 'select kind, ref from public.activity')).rows).toEqual([{ kind: 'watch', ref: 'secret-video' }]);
    expect((await t.as(bob, 'select * from public.activity')).rows).toEqual([]);
    await expect(t.as(null, 'select * from public.activity')).rejects.toThrow(/permission denied/);
    expect((await t.as(null, 'select points from public.profile_stats where id = $1', [alice])).rows[0].points).toBe(2);
  });

  it('ანგარიშის წაშლა აქტივობასაც შლის', async () => {
    await act(alice, 'read', 'n1');
    await t.as(alice, 'select public.delete_my_account()');
    expect((await t.admin('select count(*)::int as n from public.activity')).rows[0].n).toBe(0);
  });
});

describe('„მაქვს ეს თამაში“', () => {
  let mod;
  const claim = (user, slug = 'hellven', note = 'steamcommunity.com/id/alice') =>
    t.as(user, 'insert into public.game_claims (game_slug, note) values ($1, $2)', [slug, note]);
  const status = async (user, slug = 'hellven') => (await t.admin('select status from public.game_claims where user_id = $1 and game_slug = $2', [user, slug])).rows[0]?.status;

  beforeEach(async () => {
    mod = await t.signUp();
    await t.admin(`update public.profiles set role = 'moderator' where id = $1`, [mod]);
  });

  it('განაცხადი ქულას არ იძლევა, სანამ მოდერატორი არ დაადასტურებს', async () => {
    await claim(alice);
    expect(await status(alice)).toBe('pending');
    expect((await points(alice)).points).toBe(0);
    await t.as(mod, 'select public.decide_claim($1, $2, true)', [alice, 'hellven']);
    expect(await status(alice)).toBe('approved');
    expect((await points(alice)).points).toBe(POINTS.claim);
    await t.as(mod, 'select public.decide_claim($1, $2, false)', [alice, 'hellven']); // გადაწყვეტილების შეცვლა ქულას აუქმებს
    expect((await points(alice)).points).toBe(0);
    const { rows } = await t.admin('select actor_id, action, target_user, detail from public.mod_log order by id');
    expect(rows).toEqual([
      { actor_id: mod, action: 'claim_approve', target_user: alice, detail: { game: 'hellven' } },
      { actor_id: mod, action: 'claim_reject', target_user: alice, detail: { game: 'hellven' } },
    ]);
  });

  it('წევრი თვითონ ვერ იმტკიცებს: არც ჩაწერისას, არც მერე', async () => {
    await expect(t.as(alice, `insert into public.game_claims (game_slug, status) values ('hellven', 'approved')`)).rejects.toThrow(/permission denied/);
    await claim(alice);
    await expect(t.as(alice, `update public.game_claims set status = 'approved'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(alice, 'select public.decide_claim($1, $2, true)', [alice, 'hellven'])).rejects.toThrow(/forbidden/);
    await expect(t.as(bob, 'select public.decide_claim($1, $2, true)', [alice, 'hellven'])).rejects.toThrow(/forbidden/);
    await expect(t.as(null, 'select public.decide_claim($1, $2, true)', [alice, 'hellven'])).rejects.toThrow(/permission denied/);
    expect(await status(alice)).toBe('pending');
  });

  it('მოდერატორი საკუთარ განაცხადს ვერ ადასტურებს', async () => {
    await claim(mod);
    await expect(t.as(mod, 'select public.decide_claim($1, $2, true)', [mod, 'hellven'])).rejects.toThrow(/not yourself/);
  });

  it('ერთი თამაში ერთხელ; სხვის სახელით ვერა; სტუმარი ვერა; წესების დარღვევა უარყოფილია', async () => {
    await claim(alice);
    await expect(claim(alice)).rejects.toThrow();
    await expect(t.as(alice, 'insert into public.game_claims (game_slug, user_id) values ($1, $2)', ['sunrise', bob])).rejects.toThrow(/permission denied/);
    await expect(claim(null)).rejects.toThrow();
    await expect(claim(bob, 'Bad Slug')).rejects.toThrow();
    await expect(claim(bob, 'sunrise', 'x'.repeat(301))).rejects.toThrow();
    await expect(t.as(mod, 'select public.decide_claim($1, $2, true)', [bob, 'nothing'])).rejects.toThrow(/not found/);
    await expect(t.as(mod, 'select public.decide_claim($1, $2, null)', [alice, 'hellven'])).rejects.toThrow(/bad decision/);
  });

  it('განაცხადს ხედავს მხოლოდ ავტორი და გუნდი', async () => {
    await claim(alice);
    expect((await t.as(alice, 'select game_slug from public.game_claims')).rows).toHaveLength(1);
    expect((await t.as(mod, 'select game_slug, note from public.game_claims')).rows).toEqual([{ game_slug: 'hellven', note: 'steamcommunity.com/id/alice' }]);
    expect((await t.as(bob, 'select * from public.game_claims')).rows).toEqual([]);
    await expect(t.as(null, 'select * from public.game_claims')).rejects.toThrow(/permission denied/);
  });

  it('წევრი აუქმებს მხოლოდ განუხილავ განაცხადს; უარყოფილს ვერ შლის და ხელახლა ვერ აგზავნის', async () => {
    await claim(alice);
    expect((await t.as(alice, 'delete from public.game_claims')).affectedRows).toBe(1);
    await claim(alice);
    await claim(bob);
    await t.as(mod, 'select public.decide_claim($1, $2, false)', [alice, 'hellven']);
    expect((await t.as(alice, 'delete from public.game_claims')).affectedRows).toBe(0);
    await expect(claim(alice)).rejects.toThrow();
    expect(await status(bob)).toBe('pending'); // სხვისას ვერ შეეხო
  });
});
