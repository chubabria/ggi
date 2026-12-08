-- GGI — 005: მოწვევები. წევრს აქვს თავისი ბმული; ვინც ამ ბმულით დარეგისტრირდება, მის მოწვეულად ითვლება.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 004-ის შემდეგ.
-- ქულა (10) მომწვევს ერიცხება მხოლოდ მაშინ, როცა მოწვეული ნამდვილად ჩაერთვება: გამოაქვეყნებს რევიუს
-- ან დაუდასტურდება „მაქვს ეს თამაში“. ცარიელი ანგარიშების გამრავლება ქულას არ იძლევა, დამალული რევიუ არ ითვლება.
-- ქულა იგივეა, რაც src/lib/levels.js-ში (POINTS.invite): ერთის შეცვლისას მეორეც შეცვალე.

-- ── მოწვევის კოდი ─────────────────────────────────────────────────────────
-- კოდი საჯარო სვეტებში არ შედის (002: საჯაროდ იკითხება მხოლოდ id, username, display_name, bio, created_at)
-- და წევრი ვერ ცვლის (schema.sql: იცვლება მხოლოდ username, display_name, bio). საკუთარს my_invites() აბრუნებს.
alter table public.profiles add column invite_code text;
update public.profiles set invite_code = substr(md5(gen_random_uuid()::text), 1, 10);
alter table public.profiles alter column invite_code set default substr(md5(gen_random_uuid()::text), 1, 10);
alter table public.profiles alter column invite_code set not null;
alter table public.profiles add constraint profiles_invite_code_key unique (invite_code);
alter table public.profiles add constraint profiles_invite_code_check check (invite_code ~ '^[0-9a-f]{10}$');

-- ── ვინ ვინ მოიწვია ───────────────────────────────────────────────────────
-- ერთ წევრს ერთი მომწვევი ჰყავს. ცხრილს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ქვემოთ მოცემული ფუნქციები.
create table public.invites (
  invitee uuid primary key references public.profiles (id) on delete cascade,
  inviter uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (invitee <> inviter)
);
create index invites_inviter_idx on public.invites (inviter);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

-- ახალი წევრი ადასტურებს, ვისი ბმულით მოვიდა. პასუხი:
--   'ok' ჩაიწერა · 'unknown' ასეთი კოდი არ არსებობს · 'self' საკუთარი ბმული ან ურთიერთმოწვევა
--   'already' მომწვევი უკვე ჰყავს · 'old' ანგარიში 7 დღეზე ძველია (ძველ წევრს ვერ „მოიწვევ“)
create function public.accept_invite(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  host uuid;
  born timestamptz;
begin
  if me is null then raise exception 'not signed in'; end if;
  if code is null or code !~ '^[0-9a-f]{10}$' then return 'unknown'; end if;
  select p.id into host from public.profiles p where p.invite_code = code;
  if host is null then return 'unknown'; end if;
  if host = me then return 'self'; end if;
  if exists (select 1 from public.invites i where i.invitee = me) then return 'already'; end if;
  select p.created_at into born from public.profiles p where p.id = me;
  if born is null or born < now() - interval '7 days' then return 'old'; end if;
  if exists (select 1 from public.invites i where i.invitee = host and i.inviter = me) then return 'self'; end if;
  insert into public.invites (invitee, inviter) values (me, host) on conflict do nothing;
  if not found then return 'already'; end if;
  return 'ok';
end $$;
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- როდის ჩაერთო წევრი: პირველი გამოქვეყნებული რევიუ ან პირველი დადასტურებული თამაში. null = ჯერ არ ჩართულა.
create function public.active_since(uid uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select least(
    (select min(r.created_at) from public.reviews r where r.user_id = uid and r.status = 'published'),
    (select min(c.decided_at) from public.game_claims c where c.user_id = uid and c.status = 'approved'))
$$;
revoke execute on function public.active_since(uuid) from public, anon, authenticated;

-- წევრის საკუთარი ბმულის კოდი და შედეგი: რამდენი მოვიდა, რამდენი ჩაერთო, რამდენი ქულა მოუტანა.
create function public.my_invites()
returns table (code text, invited integer, active integer, points integer)
language sql stable security definer set search_path = '' as $$
  select p.invite_code, n.invited, n.active, 10 * n.active
    from public.profiles p
   cross join lateral (
     select count(*)::integer as invited,
            (count(*) filter (where public.active_since(i.invitee) is not null))::integer as active
       from public.invites i where i.inviter = p.id
   ) n
   where p.id = auth.uid()
$$;
revoke execute on function public.my_invites() from public, anon;
grant execute on function public.my_invites() to authenticated;

-- ── ქულების ჯამი ──────────────────────────────────────────────────────────
-- პროფილის ქულა (profile_stats ხედი ამ ფუნქციას იყენებს): ემატება 10 ყოველ ჩართულ მოწვეულზე.
create or replace function public.private_points(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(a.points) from public.activity a where a.user_id = uid), 0)
        + 15 * (select count(*) from public.game_claims c where c.user_id = uid and c.status = 'approved')
        + 10 * (select count(*) from public.invites i where i.inviter = uid and public.active_since(i.invitee) is not null))::integer
$$;

-- ლიდერბორდი (004): იგივე, პლუს მოწვევები. თვის სიაში ითვლება ის მოწვეული, რომელიც ამ თვეში ჩაერთო.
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
  ), tot as (
    select pts.uid, sum(pts.n)::integer as total from pts group by pts.uid having sum(pts.n) > 0
  )
  select (rank() over (order by t.total desc))::integer, p.id, p.username, p.display_name, t.total
    from tot t join public.profiles p on p.id = t.uid
   order by t.total desc, p.username;
end $$;
