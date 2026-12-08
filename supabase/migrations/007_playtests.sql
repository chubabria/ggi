-- GGI — 007: „გატესტე თამაში“. დეველოპერის სატესტო ვერსია და წევრების ანგარიშები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 006-ის შემდეგ.
-- ტესტს ხსნის და ხურავს ადმინი (დეველოპერის თხოვნით). ვერსიის ბმულს ხედავს მხოლოდ შესული წევრი.
-- ანგარიში პირადია: ხედავს ავტორი და გუნდი (გუნდი გადასცემს დეველოპერს). საჯაროდ ჩანს მხოლოდ ანგარიშების რაოდენობა.
-- ქულა (15) ირიცხება მაშინ, როცა გუნდი ანგარიშს სასარგებლოდ მონიშნავს, არა გაგზავნაზე.
-- ქულა იგივეა, რაც src/lib/levels.js-ში (POINTS.test): ერთის შეცვლისას მეორეც შეცვალე.
-- ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.

create table public.playtests (
  id uuid primary key default gen_random_uuid(),
  game_slug text not null check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  -- სად არის სატესტო ვერსია (itch.io, Steam Playtest, Google Play-ის ტესტი…). მხოლოდ https.
  build_url text not null check (build_url ~ '^https://[^[:space:]<>"'']+$' and char_length(build_url) between 12 and 300),
  -- რა უნდა შემოწმდეს.
  focus text not null check (char_length(btrim(focus)) between 10 and 600),
  platforms text not null default '' check (char_length(platforms) <= 80),
  status text not null default 'open' check (status in ('open', 'closed')),
  closes_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
-- ერთ თამაშს ერთდროულად ერთი ღია ტესტი აქვს.
create unique index playtests_one_open_idx on public.playtests (game_slug) where status = 'open';

create table public.playtest_reports (
  id uuid primary key default gen_random_uuid(),
  playtest_id uuid not null references public.playtests (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  device text not null check (char_length(btrim(device)) between 2 and 80),
  minutes integer check (minutes is null or minutes between 1 and 6000),
  liked text not null default '' check (char_length(liked) <= 1000),
  problems text not null default '' check (char_length(problems) <= 2000),
  ideas text not null default '' check (char_length(ideas) <= 1000),
  status text not null default 'new' check (status in ('new', 'useful', 'rejected')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (playtest_id, user_id)
);
create index playtest_reports_user_idx on public.playtest_reports (user_id, status);

alter table public.playtests enable row level security;
alter table public.playtest_reports enable row level security;
revoke all on public.playtests, public.playtest_reports from anon, authenticated;

-- ღიაა თუ არა ტესტი ახლა (ხელით დახურული ან ვადაგასული აღარ არის).
create function public.playtest_is_open(st text, until timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select st = 'open' and (until is null or until > now())
$$;
revoke execute on function public.playtest_is_open(text, timestamptz) from public, anon, authenticated;

-- ── გუნდი: ტესტის გახსნა, შესწორება, დახურვა ──────────────────────────────
create function public.open_playtest(p_game text, p_url text, p_focus text, p_platforms text default '', p_closes_at timestamptz default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_game is null or p_game !~ '^[a-z0-9-]{1,80}$'
     or p_url is null or btrim(p_url) !~ '^https://[^[:space:]<>"'']+$' or char_length(btrim(p_url)) not between 12 and 300
     or p_focus is null or char_length(btrim(p_focus)) not between 10 and 600
     or char_length(coalesce(p_platforms, '')) > 80
     or (p_closes_at is not null and p_closes_at <= now()) then
    raise exception 'bad playtest';
  end if;
  -- ვადაგასული, მაგრამ ხელით დაუხურავი ტესტი ახლის გახსნას არ უნდა უშლიდეს.
  update public.playtests set status = 'closed', closed_at = closes_at
   where game_slug = p_game and status = 'open' and closes_at is not null and closes_at <= now();
  if exists (select 1 from public.playtests t where t.game_slug = p_game and t.status = 'open') then
    raise exception 'already open';
  end if;
  insert into public.playtests (game_slug, build_url, focus, platforms, closes_at, created_by)
  values (p_game, btrim(p_url), btrim(p_focus), btrim(coalesce(p_platforms, '')), p_closes_at, auth.uid())
  returning id into pid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'playtest_open', jsonb_build_object('playtest', pid, 'game', p_game));
  return pid;
end $$;
revoke execute on function public.open_playtest(text, text, text, text, timestamptz) from public, anon;
grant execute on function public.open_playtest(text, text, text, text, timestamptz) to authenticated;

-- ღია ტესტის შესწორება (მაგ. ბმული შეიცვალა ან ვადა გაგრძელდა).
create function public.edit_playtest(pid uuid, p_url text, p_focus text, p_platforms text default '', p_closes_at timestamptz default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare t public.playtests;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_url is null or btrim(p_url) !~ '^https://[^[:space:]<>"'']+$' or char_length(btrim(p_url)) not between 12 and 300
     or p_focus is null or char_length(btrim(p_focus)) not between 10 and 600
     or char_length(coalesce(p_platforms, '')) > 80
     or (p_closes_at is not null and p_closes_at <= now()) then
    raise exception 'bad playtest';
  end if;
  select * into t from public.playtests x where x.id = pid for update;
  if not found then raise exception 'not found'; end if;
  if t.status <> 'open' then raise exception 'already closed'; end if;
  update public.playtests
     set build_url = btrim(p_url), focus = btrim(p_focus), platforms = btrim(coalesce(p_platforms, '')), closes_at = p_closes_at
   where id = pid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'playtest_edit', jsonb_build_object('playtest', pid, 'game', t.game_slug));
end $$;
revoke execute on function public.edit_playtest(uuid, text, text, text, timestamptz) from public, anon;
grant execute on function public.edit_playtest(uuid, text, text, text, timestamptz) to authenticated;

-- დახურვა: ახალი ანგარიში აღარ მიიღება, გაგზავნილები რჩება და მათი შეფასება ისევ შეიძლება.
create function public.close_playtest(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.playtests;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  select * into t from public.playtests x where x.id = pid for update;
  if not found then raise exception 'not found'; end if;
  if t.status <> 'open' then raise exception 'already closed'; end if;
  update public.playtests set status = 'closed', closed_at = now() where id = pid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'playtest_close', jsonb_build_object('playtest', pid, 'game', t.game_slug));
end $$;
revoke execute on function public.close_playtest(uuid) from public, anon;
grant execute on function public.close_playtest(uuid) to authenticated;

-- ── წევრი: ანგარიში ───────────────────────────────────────────────────────
-- გაგზავნა ან შესწორება. აბრუნებს: 'ok' (ახალი), 'updated' (შესწორდა), 'unknown' (ასეთი ტესტი არ არის),
-- 'closed' (ტესტი დახურულია), 'locked' (ანგარიში უკვე შეფასებულია და აღარ იცვლება).
-- ცარიელი ანგარიში არ მიიღება: სამ ველში ჯამში მინიმუმ 30 სიმბოლო უნდა ეწეროს.
create function public.submit_report(pid uuid, p_device text, p_minutes integer, p_liked text, p_problems text, p_ideas text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t public.playtests;
  prev public.playtest_reports;
  l text := btrim(coalesce(p_liked, ''));
  p text := btrim(coalesce(p_problems, ''));
  i text := btrim(coalesce(p_ideas, ''));
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_device is null or char_length(btrim(p_device)) not between 2 and 80
     or (p_minutes is not null and p_minutes not between 1 and 6000)
     or char_length(l) > 1000 or char_length(p) > 2000 or char_length(i) > 1000
     or char_length(l) + char_length(p) + char_length(i) < 30 then
    raise exception 'bad report';
  end if;
  select * into t from public.playtests x where x.id = pid;
  if not found then return 'unknown'; end if;
  if not public.playtest_is_open(t.status, t.closes_at) then return 'closed'; end if;
  select * into prev from public.playtest_reports r where r.playtest_id = pid and r.user_id = me for update;
  if found then
    if prev.status <> 'new' then return 'locked'; end if;
    update public.playtest_reports
       set device = btrim(p_device), minutes = p_minutes, liked = l, problems = p, ideas = i, updated_at = now()
     where id = prev.id;
    return 'updated';
  end if;
  insert into public.playtest_reports (playtest_id, user_id, device, minutes, liked, problems, ideas)
  values (pid, me, btrim(p_device), p_minutes, l, p, i);
  return 'ok';
end $$;
revoke execute on function public.submit_report(uuid, text, integer, text, text, text) from public, anon;
grant execute on function public.submit_report(uuid, text, integer, text, text, text) to authenticated;

-- საკუთარი ანგარიშის გაუქმება, სანამ არ შეფასებულა.
create function public.withdraw_report(pid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.playtest_reports r where r.playtest_id = pid and r.user_id = auth.uid() and r.status = 'new';
  return found;
end $$;
revoke execute on function public.withdraw_report(uuid) from public, anon;
grant execute on function public.withdraw_report(uuid) to authenticated;

-- ── გუნდი: ანგარიშის შეფასება ─────────────────────────────────────────────
-- მოდერატორი და ზემოთ; საკუთარს ვერავინ აფასებს. გადაწყვეტილება შეიძლება შეიცვალოს.
-- პირველ სასარგებლო ანგარიშზე წევრი იღებს ბეჯს „ტესტერი“ (ბეჯი გადაწყვეტილების შეცვლისას არ ქრება).
create function public.decide_report(rid uuid, verdict text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.playtest_reports; game text;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if verdict is null or verdict not in ('useful', 'rejected') then raise exception 'bad decision'; end if;
  select * into r from public.playtest_reports x where x.id = rid for update;
  if not found then raise exception 'not found'; end if;
  if r.user_id = auth.uid() then raise exception 'not yourself'; end if;
  update public.playtest_reports set status = verdict, decided_by = auth.uid(), decided_at = now() where id = rid;
  if verdict = 'useful' then
    insert into public.user_badges (user_id, badge) values (r.user_id, 'tester') on conflict do nothing;
  end if;
  select t.game_slug into game from public.playtests t where t.id = r.playtest_id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when verdict = 'useful' then 'report_useful' else 'report_reject' end, r.user_id,
          jsonb_build_object('playtest', r.playtest_id, 'game', game));
end $$;
revoke execute on function public.decide_report(uuid, text) from public, anon;
grant execute on function public.decide_report(uuid, text) to authenticated;

-- ── სიები ─────────────────────────────────────────────────────────────────
-- საჯარო სია: ღია ტესტები და ბოლო 180 დღეში დახურულები. ბმული (build_url) ბრუნდება მხოლოდ შესულ წევრთან და
-- მხოლოდ ღია ტესტზე. mine: ამ წევრის ანგარიშის მდგომარეობა ('new' | 'useful' | 'rejected') ან null.
create function public.playtest_list()
returns table (id uuid, game_slug text, focus text, platforms text, status text, closes_at timestamptz,
               created_at timestamptz, closed_at timestamptz, reports integer, build_url text, mine text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.game_slug, t.focus, t.platforms,
         case when o.open then 'open' else 'closed' end,
         t.closes_at, t.created_at,
         case when o.open then null else coalesce(t.closed_at, t.closes_at) end,
         (select count(*) from public.playtest_reports r where r.playtest_id = t.id)::integer,
         case when o.open and auth.uid() is not null then t.build_url end,
         (select r.status from public.playtest_reports r where r.playtest_id = t.id and r.user_id = auth.uid())
    from public.playtests t
   cross join lateral (select public.playtest_is_open(t.status, t.closes_at) as open) o
   where o.open or coalesce(t.closed_at, t.closes_at) > now() - interval '180 days'
   order by o.open desc, t.created_at desc
$$;
revoke execute on function public.playtest_list() from public;
grant execute on function public.playtest_list() to anon, authenticated;

-- წევრის საკუთარი ანგარიშები, სრული ტექსტით (ფორმის შესავსებად და პროფილისთვის).
create function public.my_reports()
returns table (playtest_id uuid, game_slug text, device text, minutes integer, liked text, problems text, ideas text,
               status text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.playtest_id, t.game_slug, r.device, r.minutes, r.liked, r.problems, r.ideas, r.status, r.created_at, r.updated_at
    from public.playtest_reports r join public.playtests t on t.id = r.playtest_id
   where r.user_id = auth.uid()
   order by r.created_at desc
$$;
revoke execute on function public.my_reports() from public, anon;
grant execute on function public.my_reports() to authenticated;

-- გუნდის სია: ყველა ტესტი, ბმულით და ანგარიშების რაოდენობით მდგომარეობის მიხედვით.
create function public.staff_playtests()
returns table (id uuid, game_slug text, build_url text, focus text, platforms text, status text, closes_at timestamptz,
               created_at timestamptz, closed_at timestamptz, fresh integer, useful integer, rejected integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  return query
  select t.id, t.game_slug, t.build_url, t.focus, t.platforms,
         case when public.playtest_is_open(t.status, t.closes_at) then 'open' else 'closed' end,
         t.closes_at, t.created_at, coalesce(t.closed_at, case when t.closes_at <= now() then t.closes_at end),
         (count(r.id) filter (where r.status = 'new'))::integer,
         (count(r.id) filter (where r.status = 'useful'))::integer,
         (count(r.id) filter (where r.status = 'rejected'))::integer
    from public.playtests t left join public.playtest_reports r on r.playtest_id = t.id
   group by t.id
   order by public.playtest_is_open(t.status, t.closes_at) desc, t.created_at desc;
end $$;
revoke execute on function public.staff_playtests() from public, anon;
grant execute on function public.staff_playtests() to authenticated;

-- ერთი ტესტის ანგარიშები გუნდისთვის: ჯერ შეუფასებელი, მერე დანარჩენი.
create function public.staff_reports(pid uuid)
returns table (id uuid, user_id uuid, username text, display_name text, device text, minutes integer,
               liked text, problems text, ideas text, status text, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  return query
  select r.id, r.user_id, p.username, p.display_name, r.device, r.minutes, r.liked, r.problems, r.ideas,
         r.status, r.created_at, r.updated_at
    from public.playtest_reports r join public.profiles p on p.id = r.user_id
   where r.playtest_id = pid
   order by (r.status = 'new') desc, r.created_at;
end $$;
revoke execute on function public.staff_reports(uuid) from public, anon;
grant execute on function public.staff_reports(uuid) to authenticated;

-- ── ქულების ჯამი ──────────────────────────────────────────────────────────
-- მოწვეული წევრი (005) ჩართულად ითვლება სასარგებლო ანგარიშითაც.
create or replace function public.active_since(uid uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select least(
    (select min(r.created_at) from public.reviews r where r.user_id = uid and r.status = 'published'),
    (select min(c.decided_at) from public.game_claims c where c.user_id = uid and c.status = 'approved'),
    (select min(t.decided_at) from public.playtest_reports t where t.user_id = uid and t.status = 'useful'))
$$;

-- პროფილის ქულა (profile_stats ხედი ამ ფუნქციას იყენებს): ემატება 15 ყოველ სასარგებლო ანგარიშზე.
create or replace function public.private_points(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(a.points) from public.activity a where a.user_id = uid), 0)
        + 15 * (select count(*) from public.game_claims c where c.user_id = uid and c.status = 'approved')
        + 10 * (select count(*) from public.invites i where i.inviter = uid and public.active_since(i.invitee) is not null)
        + 15 * (select count(*) from public.playtest_reports t where t.user_id = uid and t.status = 'useful'))::integer
$$;

-- ლიდერბორდი (004, 005): იგივე, პლუს სასარგებლო ანგარიშები. თვის სიაში ითვლება ამ თვეში შეფასებული.
create or replace function public.ranking(period text)
returns table (place integer, id uuid, username text, display_name text, points integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare s timestamptz;
begin
  if period = 'month' then
    s := date_trunc('month', now() at time zone 'Asia/Tbilisi') at time zone 'Asia/Tbilisi';
  elsif period = 'all' then
    s := null;
  else
    raise exception 'bad period';
  end if;
  return query
  with pts as (
    select r.user_id as uid, 5 * count(*) as n from public.reviews r
     where r.status = 'published' and (s is null or r.created_at >= s) group by r.user_id
    union all
    select r.user_id, 3 * count(*) from public.review_votes v join public.reviews r on r.id = v.review_id
     where r.status = 'published' and (s is null or v.created_at >= s) group by r.user_id
    union all
    select a.user_id, sum(a.points) from public.point_awards a
     where (s is null or a.created_at >= s) group by a.user_id
    union all
    select a.user_id, sum(a.points) from public.activity a
     where (s is null or a.created_at >= s) group by a.user_id
    union all
    select c.user_id, 15 * count(*) from public.game_claims c
     where c.status = 'approved' and (s is null or c.decided_at >= s) group by c.user_id
    union all
    select i.inviter, 10 * count(*) from public.invites i
     cross join lateral (select public.active_since(i.invitee) as at) act
     where act.at is not null and (s is null or act.at >= s) group by i.inviter
    union all
    select t.user_id, 15 * count(*) from public.playtest_reports t
     where t.status = 'useful' and (s is null or t.decided_at >= s) group by t.user_id
  ), tot as (
    select pts.uid, sum(pts.n)::integer as total from pts group by pts.uid having sum(pts.n) > 0
  )
  select (rank() over (order by t.total desc))::integer, p.id, p.username, p.display_name, t.total
    from tot t join public.profiles p on p.id = t.uid
   order by t.total desc, p.username;
end $$;
