-- GGI — 014: დეველოპერის კაბინეტი. სტუდიის დადასტურება და საკუთარი თამაშების ტესტების მართვა.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 013-ის შემდეგ.
-- წევრი წერს, რომელი სტუდიაა მისი და როგორ გადავამოწმოთ; ადმინი ამტკიცებს ერთხელ. ამის შემდეგ დეველოპერი თავისი
-- სტუდიის თამაშებზე თვითონ ხსნის, ასწორებს და ხურავს ტესტს და კითხულობს ანგარიშებს, ადმინის გარეშე.
-- ანგარიშის სასარგებლოდ ჩათვლა (ქულა) ისევ მხოლოდ გუნდისაა: დეველოპერი ქულას ვერავის არიცხავს.
-- რომელი თამაში რომელ სტუდიას ეკუთვნის, საიტის კატალოგმა იცის (თამაშის ფაილის studio ველი); ბაზაში ეს სია
-- ადმინის გვერდს შემოაქვს ყოველ გახსნაზე (sync_catalog), ამიტომ დამტკიცების მომენტში ყოველთვის ახალია.
-- ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.

-- ── კატალოგის ასლი: თამაში → სტუდია ──────────────────────────────────────
create table public.catalog_games (
  game_slug text primary key check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  studio_slug text not null check (studio_slug ~ '^[a-z0-9-]{1,80}$'),
  synced_at timestamptz not null default now()
);
create index catalog_games_studio_idx on public.catalog_games (studio_slug);

-- ── სტუდიის მოთხოვნა ──────────────────────────────────────────────────────
create table public.studio_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  studio_slug text not null check (studio_slug ~ '^[a-z0-9-]{1,80}$'),
  -- ვინ არის სტუდიაში და როგორ გადავამოწმოთ. ხედავს მხოლოდ ავტორი და ადმინი.
  note text not null check (char_length(btrim(note)) between 20 and 600),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  reason text not null default '' check (char_length(reason) <= 300),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
-- ერთ წევრს ერთ სტუდიაზე ერთი ცოცხალი (განსახილველი ან დამტკიცებული) მოთხოვნა აქვს.
create unique index studio_claims_live_idx on public.studio_claims (user_id, studio_slug) where status in ('pending', 'approved');
create index studio_claims_status_idx on public.studio_claims (status, created_at);

alter table public.catalog_games enable row level security;
alter table public.studio_claims enable row level security;
revoke all on public.catalog_games, public.studio_claims from anon, authenticated;

-- ეკუთვნის თუ არა ეს თამაში მიმდინარე წევრის დამტკიცებულ სტუდიას. მხოლოდ სხვა ფუნქციებისთვის.
create function public.owns_game(p_game text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.catalog_games g
      join public.studio_claims c on c.studio_slug = g.studio_slug
     where g.game_slug = p_game and c.user_id = auth.uid() and c.status = 'approved')
$$;
revoke execute on function public.owns_game(text) from public, anon, authenticated;

-- ── ადმინი: კატალოგის სია ─────────────────────────────────────────────────
-- p_map: { "<თამაში>": "<სტუდია>", … } მთლიანი სია. აბრუნებს, რამდენი ჩანაწერი შეიცვალა (0 = უკვე ახალი იყო).
-- ცარიელ ან გაფუჭებულ სიას არ იღებს: ერთი შეცდომით ყველა დეველოპერს უფლება არ უნდა წაერთვას.
create function public.sync_catalog(p_map jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare changed integer := 0; n integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_map is null or jsonb_typeof(p_map) <> 'object' then raise exception 'bad catalog'; end if;
  select count(*) into n from jsonb_each(p_map);
  if n < 1 or n > 5000 then raise exception 'bad catalog'; end if;
  if exists (select 1 from jsonb_each(p_map) e
              where e.key !~ '^[a-z0-9-]{1,80}$' or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[a-z0-9-]{1,80}$') then
    raise exception 'bad catalog';
  end if;
  with gone as (
    delete from public.catalog_games g where not (p_map ? g.game_slug) returning 1
  ), put as (
    insert into public.catalog_games (game_slug, studio_slug)
    select e.key, e.value #>> '{}' from jsonb_each(p_map) e
    on conflict (game_slug) do update set studio_slug = excluded.studio_slug, synced_at = now()
      where public.catalog_games.studio_slug <> excluded.studio_slug
    returning 1
  )
  select (select count(*) from gone) + (select count(*) from put) into changed;
  if changed > 0 then
    insert into public.mod_log (actor_id, action, detail)
    values (auth.uid(), 'catalog_sync', jsonb_build_object('changed', changed, 'games', n));
  end if;
  return changed;
end $$;
revoke execute on function public.sync_catalog(jsonb) from public, anon;
grant execute on function public.sync_catalog(jsonb) to authenticated;

-- ── წევრი: მოთხოვნა ───────────────────────────────────────────────────────
-- აბრუნებს: 'ok' (გაიგზავნა), 'exists' (ამ სტუდიაზე უკვე გაქვს განსახილველი ან დამტკიცებული მოთხოვნა).
-- ერთ წევრს ერთდროულად მაქსიმუმ 3 განსახილველი მოთხოვნა და 30 დღეში მაქსიმუმ 6 მოთხოვნა შეუძლია.
create function public.claim_studio(p_studio text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_studio is null or p_studio !~ '^[a-z0-9-]{1,80}$' or p_note is null or char_length(btrim(p_note)) not between 20 and 600 then
    raise exception 'bad claim';
  end if;
  if exists (select 1 from public.studio_claims c where c.user_id = me and c.studio_slug = p_studio and c.status in ('pending', 'approved')) then
    return 'exists';
  end if;
  if (select count(*) from public.studio_claims c where c.user_id = me and c.status = 'pending') >= 3
     or (select count(*) from public.studio_claims c where c.user_id = me and c.created_at > now() - interval '30 days') >= 6 then
    raise exception 'too many claims';
  end if;
  insert into public.studio_claims (user_id, studio_slug, note) values (me, p_studio, btrim(p_note));
  return 'ok';
end $$;
revoke execute on function public.claim_studio(text, text) from public, anon;
grant execute on function public.claim_studio(text, text) to authenticated;

-- საკუთარი განსახილველი მოთხოვნის გაუქმება.
create function public.withdraw_studio_claim(cid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.studio_claims c where c.id = cid and c.user_id = auth.uid() and c.status = 'pending';
  return found;
end $$;
revoke execute on function public.withdraw_studio_claim(uuid) from public, anon;
grant execute on function public.withdraw_studio_claim(uuid) to authenticated;

-- წევრის საკუთარი მოთხოვნები და, დამტკიცებულზე, თამაშები, რომლებსაც ახლა მართავს.
create function public.my_studios()
returns table (id uuid, studio_slug text, status text, reason text, created_at timestamptz, decided_at timestamptz, games text[])
language sql stable security definer set search_path = '' as $$
  select c.id, c.studio_slug, c.status, c.reason, c.created_at, c.decided_at,
         case when c.status = 'approved'
              then coalesce((select array_agg(g.game_slug order by g.game_slug) from public.catalog_games g where g.studio_slug = c.studio_slug), '{}')
              else '{}'::text[] end
    from public.studio_claims c
   where c.user_id = auth.uid()
   order by (c.status = 'approved') desc, c.created_at desc
$$;
revoke execute on function public.my_studios() from public, anon;
grant execute on function public.my_studios() to authenticated;

-- ── ადმინი: მოთხოვნების სია და გადაწყვეტილება ─────────────────────────────
-- განსახილველი, დამტკიცებული და ბოლო 30 დღის უარყოფილი/გაუქმებული.
create function public.staff_studio_claims()
returns table (id uuid, user_id uuid, username text, display_name text, studio_slug text, note text, status text, reason text,
               created_at timestamptz, decided_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select c.id, c.user_id, p.username, p.display_name, c.studio_slug, c.note, c.status, c.reason, c.created_at, c.decided_at
    from public.studio_claims c join public.profiles p on p.id = c.user_id
   where c.status in ('pending', 'approved') or c.decided_at > now() - interval '30 days'
   order by (c.status = 'pending') desc, (c.status = 'approved') desc, c.created_at;
end $$;
revoke execute on function public.staff_studio_claims() from public, anon;
grant execute on function public.staff_studio_claims() to authenticated;

-- verdict: 'approved' | 'rejected' (განსახილველზე) ან 'revoked' (დამტკიცებულზე). უარსა და გაუქმებას მიზეზი სჭირდება.
-- საკუთარ მოთხოვნას ვერავინ წყვეტს.
create function public.decide_studio_claim(cid uuid, verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare c public.studio_claims; why text := btrim(coalesce(p_reason, ''));
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if verdict is null or verdict not in ('approved', 'rejected', 'revoked') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if verdict <> 'approved' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into c from public.studio_claims x where x.id = cid for update;
  if not found then raise exception 'not found'; end if;
  if c.user_id = auth.uid() then raise exception 'not yourself'; end if;
  if (verdict = 'revoked' and c.status <> 'approved') or (verdict <> 'revoked' and c.status <> 'pending') then
    raise exception 'already decided';
  end if;
  update public.studio_claims set status = verdict, reason = case when verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now() where id = cid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'studio_' || case verdict when 'approved' then 'approve' when 'rejected' then 'reject' else 'revoke' end, c.user_id,
          jsonb_build_object('studio', c.studio_slug) || case when verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end);
end $$;
revoke execute on function public.decide_studio_claim(uuid, text, text) from public, anon;
grant execute on function public.decide_studio_claim(uuid, text, text) to authenticated;

-- ── ტესტის გახსნა, შესწორება, დახურვა: ადმინი ან თამაშის დეველოპერი ──────
-- იგივე ფუნქციებია, რაც 007-ში; იცვლება მხოლოდ ის, ვის აქვს უფლება. ჟურნალში დეველოპერის მოქმედებას by = 'dev' აწერია.
create or replace function public.open_playtest(p_game text, p_url text, p_focus text, p_platforms text default '', p_closes_at timestamptz default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; staff boolean := public.my_rank() >= 2;
begin
  if not staff and not public.owns_game(p_game) then raise exception 'forbidden'; end if;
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
  values (auth.uid(), 'playtest_open', jsonb_build_object('playtest', pid, 'game', p_game) || case when staff then '{}'::jsonb else '{"by":"dev"}'::jsonb end);
  return pid;
end $$;

create or replace function public.edit_playtest(pid uuid, p_url text, p_focus text, p_platforms text default '', p_closes_at timestamptz default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare t public.playtests; staff boolean := public.my_rank() >= 2;
begin
  select * into t from public.playtests x where x.id = pid for update;
  -- უცხო წევრს არ ვეუბნებით, არსებობს თუ არა ასეთი ტესტი.
  if not staff and (t.id is null or not public.owns_game(t.game_slug)) then raise exception 'forbidden'; end if;
  if p_url is null or btrim(p_url) !~ '^https://[^[:space:]<>"'']+$' or char_length(btrim(p_url)) not between 12 and 300
     or p_focus is null or char_length(btrim(p_focus)) not between 10 and 600
     or char_length(coalesce(p_platforms, '')) > 80
     or (p_closes_at is not null and p_closes_at <= now()) then
    raise exception 'bad playtest';
  end if;
  if t.id is null then raise exception 'not found'; end if;
  if t.status <> 'open' then raise exception 'already closed'; end if;
  update public.playtests
     set build_url = btrim(p_url), focus = btrim(p_focus), platforms = btrim(coalesce(p_platforms, '')), closes_at = p_closes_at
   where id = pid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'playtest_edit', jsonb_build_object('playtest', pid, 'game', t.game_slug) || case when staff then '{}'::jsonb else '{"by":"dev"}'::jsonb end);
end $$;

create or replace function public.close_playtest(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.playtests; staff boolean := public.my_rank() >= 2;
begin
  select * into t from public.playtests x where x.id = pid for update;
  if not staff and (t.id is null or not public.owns_game(t.game_slug)) then raise exception 'forbidden'; end if;
  if t.id is null then raise exception 'not found'; end if;
  if t.status <> 'open' then raise exception 'already closed'; end if;
  update public.playtests set status = 'closed', closed_at = now() where id = pid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'playtest_close', jsonb_build_object('playtest', pid, 'game', t.game_slug) || case when staff then '{}'::jsonb else '{"by":"dev"}'::jsonb end);
end $$;

-- ── დეველოპერი: საკუთარი თამაშების ტესტები და ანგარიშები ──────────────────
-- ყველა ტესტი იმ თამაშებზე, რომლებსაც წევრი მართავს (ვინც არ უნდა გაეხსნა). reports: ახალი და სასარგებლო, უარყოფილის გარეშე.
create function public.dev_playtests()
returns table (id uuid, game_slug text, build_url text, focus text, platforms text, status text, closes_at timestamptz,
               created_at timestamptz, closed_at timestamptz, reports integer)
language sql stable security definer set search_path = '' as $$
  select t.id, t.game_slug, t.build_url, t.focus, t.platforms,
         case when public.playtest_is_open(t.status, t.closes_at) then 'open' else 'closed' end,
         t.closes_at, t.created_at, coalesce(t.closed_at, case when t.closes_at <= now() then t.closes_at end),
         (select count(*) from public.playtest_reports r where r.playtest_id = t.id and r.status <> 'rejected')::integer
    from public.playtests t
   where public.owns_game(t.game_slug)
   order by public.playtest_is_open(t.status, t.closes_at) desc, t.created_at desc
$$;
revoke execute on function public.dev_playtests() from public, anon;
grant execute on function public.dev_playtests() to authenticated;

-- ერთი ტესტის ანგარიშები დეველოპერისთვის: იგივე, რასაც გუნდი აქამდე ხელით გადასცემდა (ავტორის მომხმარებლის სახელით),
-- უარყოფილის გარეშე. მეილი ან სხვა პირადი მონაცემი აქ არ არის.
create function public.dev_reports(pid uuid)
returns table (username text, display_name text, device text, minutes integer, liked text, problems text, ideas text,
               status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.playtests t where t.id = pid and public.owns_game(t.game_slug)) then raise exception 'forbidden'; end if;
  return query
  select p.username, p.display_name, r.device, r.minutes, r.liked, r.problems, r.ideas, r.status, r.created_at
    from public.playtest_reports r join public.profiles p on p.id = r.user_id
   where r.playtest_id = pid and r.status <> 'rejected'
   order by r.created_at;
end $$;
revoke execute on function public.dev_reports(uuid) from public, anon;
grant execute on function public.dev_reports(uuid) to authenticated;
