-- GGI — 012: ადმინის სტატისტიკა ბაზიდან (/admin/analytics/).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 011-ის შემდეგ.
-- staff_stats() პასუხობს ორ კითხვას ყველა წევრზე (ვიზიტების ანალიტიკისგან განსხვავებით, თანხმობაზე არ არის დამოკიდებული):
--   1. სად ჩერდება წევრი რეგისტრაციის შემდეგ: რამდენმა შეავსო პროფილი, დაათვალიერა, გამოეხმაურა, დაწერა;
--   2. რომელ ფიჩერს რამდენი წევრი იყენებს და ბოლოს როდის გამოიყენეს.
-- ბრუნდება მხოლოდ ჯამები: არც ერთი წევრის ნომერი ან სახელი პასუხში არ არის. ხედავს ადმინი და მთავარი ადმინი.
-- ფიჩერების გასაღებები იგივეა, რაც src/lib/insights.js-ში (FEATURES).

create function public.staff_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  res jsonb;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;

  with acts (k, u, t) as (
              select 'reviews', user_id, created_at from public.reviews
    union all select 'review_votes', user_id, created_at from public.review_votes
    union all select 'posts', user_id, created_at from public.posts
    union all select 'post_comments', user_id, created_at from public.post_comments where post_id is not null and status <> 'deleted'
    union all select 'event_comments', user_id, created_at from public.post_comments where event_id is not null and status <> 'deleted'
    union all select 'comment_media', user_id, created_at from public.post_comments where media is not null
    union all select 'post_likes', user_id, created_at from public.post_likes
    union all select 'comment_votes', user_id, created_at from public.comment_votes
    union all select 'flags', user_id, created_at from public.content_flags
    union all select 'follows', user_id, created_at from public.studio_follows
    union all select 'claims', user_id, created_at from public.game_claims
    union all select 'invites', inviter, created_at from public.invites
    union all select 'reward_entries', user_id, created_at from public.reward_entries
    union all select 'playtest_reports', user_id, created_at from public.playtest_reports
    union all select 'events', user_id, created_at from public.events
    union all select 'event_reports', user_id, report_at from public.events where report_at is not null
    union all select 'activity_' || kind, user_id, created_at from public.activity
  ),
  -- ჯგუფი: write = დაწერა რამე, react = გამოეხმაურა (ხმა, გამოწერა, განაცხადი), browse = დაათვალიერა (ქულიანი ნახვები).
  keys (k, grp, pos) as (values
    ('reviews', 'write', 1), ('posts', 'write', 2), ('post_comments', 'write', 3), ('event_comments', 'write', 4), ('comment_media', 'write', 5),
    ('playtest_reports', 'write', 6), ('events', 'write', 7), ('event_reports', 'write', 8),
    ('review_votes', 'react', 9), ('post_likes', 'react', 10), ('comment_votes', 'react', 11), ('follows', 'react', 12), ('claims', 'react', 13),
    ('reward_entries', 'react', 14), ('invites', 'react', 15), ('flags', 'react', 16),
    ('activity_visit', 'browse', 17), ('activity_read', 'browse', 18), ('activity_watch', 'browse', 19), ('activity_store', 'browse', 20)
  ),
  seen as (select a.u, a.t, y.grp from acts a join keys y on y.k = a.k where a.u is not null),
  features as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'key', y.k, 'group', y.grp,
             'total', (select count(*) from acts a where a.k = y.k),
             'd30', (select count(*) from acts a where a.k = y.k and a.t > now() - interval '30 days'),
             'd7', (select count(*) from acts a where a.k = y.k and a.t > now() - interval '7 days'),
             'users', (select count(distinct a.u) from acts a where a.k = y.k),
             'last', (select max(a.t) from acts a where a.k = y.k)) order by y.pos), '[]'::jsonb) as j
      from keys y
  ),
  weeks as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'week', to_char(w.d, 'YYYY-MM-DD'),
             'signups', (select count(*) from public.profiles p where p.created_at >= w.d and p.created_at < w.d + interval '7 days'),
             'active', (select count(distinct s.u) from seen s where s.t >= w.d and s.t < w.d + interval '7 days')) order by w.d), '[]'::jsonb) as j
      from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '7 days') w (d)
  )
  select jsonb_build_object(
    'members', jsonb_build_object(
      'total', (select count(*) from public.profiles),
      'new_7', (select count(*) from public.profiles p where p.created_at > now() - interval '7 days'),
      'new_30', (select count(*) from public.profiles p where p.created_at > now() - interval '30 days'),
      'profile', (select count(*) from public.profiles p where coalesce(btrim(p.display_name), '') <> '' or coalesce(btrim(p.bio), '') <> ''),
      'browsed', (select count(distinct s.u) from seen s where s.grp = 'browse'),
      'reacted', (select count(distinct s.u) from seen s where s.grp = 'react'),
      'wrote', (select count(distinct s.u) from seen s where s.grp = 'write'),
      'any', (select count(distinct s.u) from seen s),
      'active_30', (select count(distinct s.u) from seen s where s.t > now() - interval '30 days')),
    'features', (select j from features),
    'weeks', (select j from weeks))
  into res;
  return res;
end $$;
revoke execute on function public.staff_stats() from public, anon;
grant execute on function public.staff_stats() to authenticated;
