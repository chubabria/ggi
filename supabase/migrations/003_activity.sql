-- GGI — 003: აქტივობის ქულები (შემოსვლა, კითხვა, ვიდეოს ყურება, მაღაზიაზე გადასვლა) და თამაშის ფლობის დადასტურება.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 002-ის შემდეგ.
-- ქულები იგივეა, რაც src/lib/levels.js-ში (POINTS): ერთის შეცვლისას მეორეც შეცვალე.

-- ── აქტივობა ──────────────────────────────────────────────────────────────
-- რა წაიკითხა და რას უყურა წევრმა, პირადია: მხოლოდ თვითონ ხედავს. საჯაროდ მხოლოდ ქულების ჯამი ჩანს.
-- ერთი რამ (ერთი სიახლე, ერთი ვიდეო, ერთი დღის შემოსვლა) ერთხელ ითვლება.
create table public.activity (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('visit', 'read', 'watch', 'store')),
  ref text not null check (ref ~ '^[A-Za-z0-9_-]{1,80}$'),
  points smallint not null check (points between 1 and 5),
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
create index activity_day_idx on public.activity (user_id, day);
alter table public.activity enable row level security;
create policy "activity: owner reads" on public.activity for select using (user_id = auth.uid());
revoke all on public.activity from anon, authenticated;
grant select on public.activity to authenticated;

-- წერს მხოლოდ ეს ფუნქცია. აბრუნებს დარიცხულ ქულას (0 = უკვე ჩათვლილია ან დღის ლიმიტი ამოიწურა).
-- ბრაუზერის ნათქვამს ვერ გადავამოწმებთ, ამიტომ ქულა მცირეა და დღეში მაქსიმუმ 6 გროვდება:
-- ვინც მოატყუებს, დღეში 6 ქულაზე მეტს მაინც ვერ მიიღებს.
create function public.log_activity(k text, r text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  worth integer; used integer; give integer;
begin
  if me is null then raise exception 'not signed in'; end if;
  worth := case k when 'visit' then 1 when 'read' then 1 when 'store' then 1 when 'watch' then 2 else null end;
  if worth is null then raise exception 'bad kind'; end if;
  if k = 'visit' then r := to_char(today, 'YYYY-MM-DD'); end if;
  if r is null or r !~ '^[A-Za-z0-9_-]{1,80}$' then raise exception 'bad ref'; end if;
  if exists (select 1 from public.activity a where a.user_id = me and a.kind = k and a.ref = r) then return 0; end if;
  -- ერთი წევრის ჩანაწერები რიგში დგება, რომ ერთდროულმა მოთხოვნებმა ლიმიტი არ გადალახოს.
  perform 1 from public.profiles p where p.id = me for update;
  select coalesce(sum(a.points), 0) into used from public.activity a where a.user_id = me and a.day = today;
  give := least(worth, 6 - used);
  if give <= 0 then return 0; end if;
  insert into public.activity (user_id, kind, ref, points, day) values (me, k, r, give, today)
  on conflict do nothing;
  if not found then return 0; end if;
  return give;
end $$;
revoke execute on function public.log_activity(text, text) from public, anon;
grant execute on function public.log_activity(text, text) to authenticated;

-- ── „მაქვს ეს თამაში“ ─────────────────────────────────────────────────────
-- წევრი აცხადებს, რომ თამაში იყიდა ან ჩამოტვირთა, და ურთავს მტკიცებულებას (მაგ. Steam-ის პროფილის ბმული).
-- ქულა (15) ირიცხება მხოლოდ მაშინ, როცა მოდერატორი დაადასტურებს. განაცხადი პირადია.
create table public.game_claims (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game_slug text not null check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  note text check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (user_id, game_slug)
);
create index game_claims_status_idx on public.game_claims (status, created_at);
alter table public.game_claims enable row level security;
create policy "claims: owner or staff reads" on public.game_claims for select
  using (user_id = auth.uid() or public.my_rank() >= 1);
create policy "claims: owner claims" on public.game_claims for insert
  with check (user_id = auth.uid() and status = 'pending');
-- წევრი აუქმებს მხოლოდ იმას, რაც ჯერ არ განხილულა (უარყოფილს ვერ წაშლის და ხელახლა ვერ გააგზავნის).
create policy "claims: owner withdraws pending" on public.game_claims for delete
  using (user_id = auth.uid() and status = 'pending');
revoke all on public.game_claims from anon, authenticated;
grant select, delete on public.game_claims to authenticated;
grant insert (game_slug, note) on public.game_claims to authenticated;

-- დადასტურება ან უარყოფა: მოდერატორი და ზემოთ; საკუთარს ვერავინ ადასტურებს. გადაწყვეტილება შეიძლება შეიცვალოს.
create function public.decide_claim(target uuid, slug text, ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception 'not yourself'; end if;
  if ok is null then raise exception 'bad decision'; end if;
  update public.game_claims set status = case when ok then 'approved' else 'rejected' end, decided_at = now()
   where user_id = target and game_slug = slug;
  if not found then raise exception 'not found'; end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when ok then 'claim_approve' else 'claim_reject' end, target, jsonb_build_object('game', slug));
end $$;
revoke execute on function public.decide_claim(uuid, text, boolean) from public, anon;
grant execute on function public.decide_claim(uuid, text, boolean) to authenticated;

-- ── ქულების ჯამი ──────────────────────────────────────────────────────────
-- 5 რევიუზე, 3 „სასარგებლოზე“, 15 დადასტურებულ თამაშზე, პლუს აქტივობა და ხელით დარიცხული.
-- ხედი security_invoker-ია, აქტივობა და განაცხადები კი პირადი, ამიტომ მათ ჯამს ცალკე ფუნქცია ითვლის
-- (აბრუნებს მხოლოდ რიცხვს, დეტალებს არა).
create function public.private_points(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(a.points) from public.activity a where a.user_id = uid), 0)
        + 15 * (select count(*) from public.game_claims c where c.user_id = uid and c.status = 'approved'))::integer
$$;

create or replace view public.profile_stats with (security_invoker = true) as
select
  p.id, p.username, p.display_name, p.bio, p.created_at,
  s.reviews, s.helpful,
  (5 * s.reviews + 3 * s.helpful + s.awarded + public.private_points(p.id))::integer as points
from public.profiles p
cross join lateral (
  select
    (select count(*) from public.reviews r where r.user_id = p.id and r.status = 'published') as reviews,
    (select count(*) from public.review_votes v
       join public.reviews r on r.id = v.review_id
      where r.user_id = p.id and r.status = 'published') as helpful,
    (select coalesce(sum(a.points), 0) from public.point_awards a where a.user_id = p.id) as awarded
) s;
