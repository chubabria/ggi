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
  it('რეგისტრაციაზე თავისით იქმნება, სწორი username-ით და არა ადმინად', async () => {
    const { rows } = await t.admin('select * from public.profiles where id = $1', [alice]);
    expect(rows).toHaveLength(1);
    expect(rows[0].username).toMatch(/^user_[a-z0-9]{10}$/);
    expect(rows[0].display_name).toBe('Alice');
    expect(rows[0].is_admin).toBe(false);
  });

  it('ძალიან გრძელი სახელი 40 სიმბოლოზე იჭრება და რეგისტრაციას არ ტეხს', async () => {
    const id = await t.signUp({ name: 'x'.repeat(200) });
    const { rows } = await t.admin('select display_name from public.profiles where id = $1', [id]);
    expect(rows[0].display_name).toHaveLength(40);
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
    await expect(t.as(alice, 'update public.profiles set is_admin = true where id = $1', [alice])).rejects.toThrow(/permission denied/);
    expect((await t.admin('select is_admin from public.profiles where id = $1', [alice])).rows[0].is_admin).toBe(false);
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
      { studio_slug: 'anti-gaming-studio', email: 'dave@example.test', token },
      { studio_slug: 'storm-games', email: 'erin@example.test', token: expect.any(String) },
    ]);
  });

  it('ანგარიშის წაშლა გამოწერებსაც შლის', async () => {
    await follow(alice);
    await t.as(alice, 'select public.delete_my_account()');
    const { rows } = await t.admin('select count(*)::int as n from public.studio_follows');
    expect(rows[0].n).toBe(0);
  });
});
