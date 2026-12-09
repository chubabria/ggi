-- GGI — 015: თამაშის ბარათს დეველოპერი თვითონ ამატებს და ასწორებს, მოდერაციის რიგით.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 014-ის შემდეგ.
-- დადასტურებული დეველოპერი (014) კაბინეტიდან აგზავნის ბარათს: ახალ თამაშს ან არსებულის შესწორებას. ადმინი ამტკიცებს
-- ან უარყოფს. დამტკიცებულ ბარათს რეპოში გადაიტანს სკრიპტი (scripts/import-cards.mjs, საათში ერთხელ): ის კითხულობს
-- approved_cards()-ს საჯარო გასაღებით, წერს თამაშის ფაილს და ყდის სურათს, და საიტი თავიდან ეწყობა.
-- ბარათის ველები და ზღვრები იგივეა, რაც src/lib/cards.js-ში: ერთის შეცვლისას მეორეც შეცვალე. ამას ტესტი ამოწმებს.
-- ყდა იტვირთება Storage-ის კალათაში game-covers (საჯარო, 1 MB, მხოლოდ სურათი). თამაშის ფაილებს არ ვინახავთ.
-- ცხრილს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.

create function public.card_genres() returns text[]
language sql immutable set search_path = '' as $$
  select array['Action', 'Adventure', 'Arcade', 'Card', 'Casual', 'Educational', 'Fighting', 'Hack and Slash', 'Horror', 'Indie',
               'Platformer', 'Puzzle', 'Racing', 'Rhythm', 'Roguelike', 'RPG', 'Sandbox', 'Shooter', 'Simulation', 'Sports',
               'Stealth', 'Strategy', 'Survival', 'Tower Defense', 'Visual Novel']
$$;
create function public.card_platforms() returns text[]
language sql immutable set search_path = '' as $$
  select array['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'Web', 'Switch', 'Xbox', 'PlayStation', 'VR']
$$;

-- ბარათის შემოწმება და გასუფთავება: აბრუნებს მხოლოდ ნაცნობ ველებს, მოჭრილი ჰარებით. არასწორზე 'bad card'.
create function public.card_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  k text;
  s jsonb := '{}';
  v text;
  plats text[];
  ai text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad card'; end if;
  -- ტექსტური ველები: თუ არის, ტექსტი უნდა იყოს; მართვის სიმბოლო (ახალი ხაზიც) არსად შეიძლება.
  foreach k in array array['name', 'genre', 'status', 'storeUrl', 'summary', 'summaryEn', 'ai', 'aiNote'] loop
    if p ? k and jsonb_typeof(p -> k) <> 'string' then raise exception 'bad card'; end if;
    v := btrim(coalesce(p ->> k, ''));
    if v ~ '[[:cntrl:]]' then raise exception 'bad card'; end if;
    s := s || jsonb_build_object(k, v);
  end loop;
  foreach k in array array['free', 'priceUnknown', 'hideRevenue'] loop
    if p ? k and jsonb_typeof(p -> k) <> 'boolean' then raise exception 'bad card'; end if;
    s := s || jsonb_build_object(k, coalesce((p ->> k)::boolean, false));
  end loop;

  if char_length(s ->> 'name') not between 2 and 80 then raise exception 'bad card'; end if;
  if not (s ->> 'genre' = any (public.card_genres())) then raise exception 'bad card'; end if;
  if s ->> 'status' not in ('released', 'in-development', 'prototype') then raise exception 'bad card'; end if;
  if s ->> 'storeUrl' !~ '^https://[^[:space:]<>"''\\]+$' or char_length(s ->> 'storeUrl') not between 12 and 300 then raise exception 'bad card'; end if;
  if char_length(s ->> 'summary') not between 20 and 300 then raise exception 'bad card'; end if;
  if s ->> 'summaryEn' <> '' and char_length(s ->> 'summaryEn') not between 10 and 300 then raise exception 'bad card'; end if;
  if (s ->> 'free')::boolean and (s ->> 'priceUnknown')::boolean then raise exception 'bad card'; end if;

  -- AI-ის ნიშანი: '' (არ ვაცხადებ), 'none' ან 'used'; ახსნა მხოლოდ 'used'-ს აქვს.
  ai := s ->> 'ai';
  if ai not in ('', 'none', 'used') or char_length(s ->> 'aiNote') > 200 then raise exception 'bad card'; end if;
  if ai <> 'used' then s := s || '{"aiNote": ""}'; end if;

  -- პლატფორმები: სიიდან, გამეორების გარეშე, მინიმუმ ერთი; ინახება სიის რიგით.
  if jsonb_typeof(p -> 'platforms') is distinct from 'array' then raise exception 'bad card'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'platforms') e where jsonb_typeof(e) <> 'string') then raise exception 'bad card'; end if;
  select array_agg(e) into plats from jsonb_array_elements_text(p -> 'platforms') e;
  if plats is null or cardinality(plats) > 10 or not (plats <@ public.card_platforms())
     or cardinality(plats) <> (select count(distinct x) from unnest(plats) x) then
    raise exception 'bad card';
  end if;
  select array_agg(x order by o) into plats from unnest(public.card_platforms()) with ordinality t (x, o) where x = any (plats);
  return s || jsonb_build_object('platforms', to_jsonb(plats));
end $$;
revoke execute on function public.card_genres(), public.card_platforms(), public.card_clean(jsonb) from public, anon, authenticated;

-- ── განაცხადები ───────────────────────────────────────────────────────────
create table public.game_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  studio_slug text not null check (studio_slug ~ '^[a-z0-9-]{1,80}$'),
  -- new = ახალი თამაში (game_slug-ს დეველოპერი ირჩევს), edit = კატალოგის თამაშის შესწორება.
  kind text not null check (kind in ('new', 'edit')),
  game_slug text not null check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  card jsonb not null,
  -- ყდის ფაილი კალათაში game-covers. შესწორებაზე ცარიელი = სურათი არ იცვლება.
  cover text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text not null default '' check (char_length(reason) <= 300),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'edit' or cover is not null)
);
-- ერთ თამაშზე ერთდროულად ერთი განსახილველი განაცხადია.
create unique index game_cards_pending_idx on public.game_cards (game_slug) where status = 'pending';
create index game_cards_status_idx on public.game_cards (status, decided_at);
create index game_cards_user_idx on public.game_cards (user_id, created_at);
alter table public.game_cards enable row level security;
revoke all on public.game_cards from anon, authenticated;

-- თამაშის სტუდია: კატალოგის სიით (catalog_games); თუ თამაში სიაში ჯერ არ არის, დამტკიცებული ახალი ბარათით.
-- დამტკიცებული ახალი თამაში კატალოგის სიაში მხოლოდ მაშინ ხვდება, როცა საიტი აეწყობა და ადმინი გუნდის გვერდს გახსნის;
-- მანამდეც დეველოპერს უნდა შეეძლოს ბარათის შესწორება და ტესტის გახსნა.
create function public.game_studio(p_game text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select g.studio_slug from public.catalog_games g where g.game_slug = p_game),
    (select x.studio_slug from public.game_cards x
      where x.game_slug = p_game and x.kind = 'new' and x.status = 'approved' order by x.decided_at desc limit 1))
$$;
revoke execute on function public.game_studio(text) from public, anon, authenticated;

-- ── ყდის კალათა ───────────────────────────────────────────────────────────
-- საჯაროდ იკითხება (სურათი ბარათზე უნდა გამოჩნდეს); ზომასა და ტიპს Storage თვითონ ამოწმებს.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('game-covers', 'game-covers', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ატვირთვა: მხოლოდ დადასტურებულ დეველოპერს, საკუთარ საქაღალდეში შემთხვევითი სახელით, დღეში მაქსიმუმ 20 ფაილი.
create function public.can_put_cover(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ ('^' || auth.uid()::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$') then false
    when not exists (select 1 from public.studio_claims c where c.user_id = auth.uid() and c.status = 'approved') then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'game-covers' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 20
  end
$$;
revoke execute on function public.can_put_cover(text) from public, anon;
grant execute on function public.can_put_cover(text) to authenticated;

-- სიაში ნახვა და წაშლა: ამტვირთავი საკუთარს, ადმინი ნებისმიერს.
create function public.can_drop_cover(owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 2 or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false))
$$;
revoke execute on function public.can_drop_cover(text) from public, anon;
grant execute on function public.can_drop_cover(text) to authenticated;

-- წევრის ატვირთული ყდები, რომლებიც სხვის განაცხადს აღარ სჭირდება: პროფილის გვერდი ამ სიით შლის ფაილებს ანგარიშის წაშლამდე.
-- თანაგუნდელის მიერ გადაბარებული განაცხადის ყდა რჩება, რომ დამტკიცებული ბარათი სურათის გარეშე არ დარჩეს.
create function public.my_covers() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'game-covers' and auth.uid() is not null and o.owner_id = auth.uid()::text
     and not exists (select 1 from public.game_cards x where x.cover = o.name and x.user_id <> auth.uid())
$$;
revoke execute on function public.my_covers() from public, anon;
grant execute on function public.my_covers() to authenticated;

create policy "game covers: developer uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'game-covers' and public.can_put_cover(name));
create policy "game covers: cleanup reads" on storage.objects for select to authenticated
  using (bucket_id = 'game-covers' and public.can_drop_cover(owner_id));
create policy "game covers: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'game-covers' and public.can_drop_cover(owner_id));

-- ── დეველოპერი: გაგზავნა ──────────────────────────────────────────────────
-- p_new = true: ახალი თამაში, p_game არის სასურველი მისამართი (/games/<p_game>/). p_new = false: კატალოგის თამაშის შესწორება.
-- თუ ამ თამაშზე განსახილველი განაცხადი უკვე არის (იმავე სტუდიის), ახალი ტექსტი მას ანაცვლებს. აბრუნებს განაცხადის id-ს.
create function public.submit_card(p_studio text, p_game text, p_new boolean, p_card jsonb, p_cover text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c jsonb;
  old public.game_cards;
  k text := case when p_new then 'new' else 'edit' end;
  sid uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_studio is null or p_game is null or p_new is null
     or not exists (select 1 from public.studio_claims s where s.user_id = me and s.studio_slug = p_studio and s.status = 'approved') then
    raise exception 'forbidden';
  end if;
  if p_new then
    if p_game !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_game) not between 2 and 60 then raise exception 'bad slug'; end if;
    if public.game_studio(p_game) is not null then raise exception 'slug taken'; end if;
  elsif public.game_studio(p_game) is distinct from p_studio then
    raise exception 'forbidden';
  end if;
  c := public.card_clean(p_card);
  if p_cover is not null and (
       p_cover !~ ('^' || me::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'game-covers' and o.name = p_cover and o.owner_id = me::text)) then
    raise exception 'bad cover';
  end if;

  select * into old from public.game_cards x where x.game_slug = p_game and x.status = 'pending' for update;
  if found then
    if old.studio_slug <> p_studio then raise exception 'slug taken'; end if;
    if p_new and coalesce(p_cover, old.cover) is null then raise exception 'cover required'; end if;
    update public.game_cards set user_id = me, kind = k, card = c, cover = coalesce(p_cover, old.cover), updated_at = now() where id = old.id;
    return old.id;
  end if;
  if p_new and p_cover is null then raise exception 'cover required'; end if;
  if (select count(*) from public.game_cards x where x.user_id = me and x.status = 'pending') >= 10
     or (select count(*) from public.game_cards x where x.user_id = me and x.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many cards';
  end if;
  insert into public.game_cards (user_id, studio_slug, kind, game_slug, card, cover) values (me, p_studio, k, p_game, c, p_cover)
  returning id into sid;
  return sid;
end $$;
revoke execute on function public.submit_card(text, text, boolean, jsonb, text) from public, anon;
grant execute on function public.submit_card(text, text, boolean, jsonb, text) to authenticated;

-- საკუთარი განსახილველი განაცხადის გაუქმება.
create function public.withdraw_card(sid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.game_cards x where x.id = sid and x.user_id = auth.uid() and x.status = 'pending';
  return found;
end $$;
revoke execute on function public.withdraw_card(uuid) from public, anon;
grant execute on function public.withdraw_card(uuid) to authenticated;

-- განაცხადები, რომლებსაც წევრი ხედავს: საკუთარი და მისი დამტკიცებული სტუდიების (თანაგუნდელის გაგზავნილიც).
-- განსახილველი ყველა; გადაწყვეტილი ბოლო 90 დღის.
create function public.my_cards()
returns table (id uuid, studio_slug text, kind text, game_slug text, card jsonb, cover text, status text, reason text,
               created_at timestamptz, updated_at timestamptz, decided_at timestamptz, mine boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, x.studio_slug, x.kind, x.game_slug, x.card, x.cover, x.status, x.reason, x.created_at, x.updated_at, x.decided_at,
         x.user_id = auth.uid()
    from public.game_cards x
   where auth.uid() is not null
     and (x.user_id = auth.uid()
          or exists (select 1 from public.studio_claims s where s.user_id = auth.uid() and s.studio_slug = x.studio_slug and s.status = 'approved'))
     and (x.status = 'pending' or x.decided_at > now() - interval '90 days')
   order by (x.status = 'pending') desc, coalesce(x.decided_at, x.updated_at) desc
   limit 60
$$;
revoke execute on function public.my_cards() from public, anon;
grant execute on function public.my_cards() to authenticated;

-- ── ადმინი: რიგი და გადაწყვეტილება ────────────────────────────────────────
create function public.staff_cards()
returns table (id uuid, user_id uuid, username text, display_name text, studio_slug text, kind text, game_slug text, card jsonb,
               cover text, status text, reason text, created_at timestamptz, updated_at timestamptz, decided_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select x.id, x.user_id, p.username, p.display_name, x.studio_slug, x.kind, x.game_slug, x.card, x.cover, x.status, x.reason,
         x.created_at, x.updated_at, x.decided_at
    from public.game_cards x join public.profiles p on p.id = x.user_id
   where x.status = 'pending' or x.decided_at > now() - interval '30 days'
   order by (x.status = 'pending') desc, case when x.status = 'pending' then x.updated_at end, x.decided_at desc
   limit 100;
end $$;
revoke execute on function public.staff_cards() from public, anon;
grant execute on function public.staff_cards() to authenticated;

-- verdict: 'approved' | 'rejected'. უარს მიზეზი სჭირდება; საკუთარ განაცხადს ვერავინ წყვეტს.
-- დამტკიცებისას კიდევ ერთხელ მოწმდება, რომ მისამართი თავისუფალია (ახალი) ან თამაში ისევ ამ სტუდიისაა (შესწორება).
create function public.decide_card(sid uuid, verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare x public.game_cards; why text := btrim(coalesce(p_reason, ''));
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if verdict is null or verdict not in ('approved', 'rejected') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if verdict = 'rejected' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into x from public.game_cards g where g.id = sid for update;
  if not found then raise exception 'not found'; end if;
  if x.user_id = auth.uid() then raise exception 'not yourself'; end if;
  if x.status <> 'pending' then raise exception 'already decided'; end if;
  if verdict = 'approved' then
    if x.kind = 'new' and coalesce(public.game_studio(x.game_slug), x.studio_slug) <> x.studio_slug then raise exception 'slug taken'; end if;
    if x.kind = 'edit' and public.game_studio(x.game_slug) is distinct from x.studio_slug then raise exception 'stale card'; end if;
  end if;
  update public.game_cards set status = verdict, reason = case when verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now() where id = sid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case verdict when 'approved' then 'card_approve' else 'card_reject' end, x.user_id,
          jsonb_build_object('game', x.game_slug, 'studio', x.studio_slug, 'kind', x.kind, 'name', x.card ->> 'name')
          || case when verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end);
end $$;
revoke execute on function public.decide_card(uuid, text, text) from public, anon;
grant execute on function public.decide_card(uuid, text, text) to authenticated;

-- ── სკრიპტი: დამტკიცებული ბარათები ────────────────────────────────────────
-- კითხულობს ყველა (საჯარო გასაღებით, როგორც scripts/import-cards.mjs): ეს ისედაც საიტზე გამოსაქვეყნებელი მასალაა.
-- ავტორი აქ არ ჩანს. ბოლო 90 დღე საკმარისია: სკრიპტი საათში ერთხელ ეშვება და გადატანილს რეპოში ინიშნავს.
create function public.approved_cards()
returns table (id uuid, kind text, game_slug text, studio_slug text, card jsonb, cover text, decided_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, x.kind, x.game_slug, x.studio_slug, x.card, x.cover, x.decided_at
    from public.game_cards x
   where x.status = 'approved' and x.decided_at > now() - interval '90 days'
   order by x.decided_at, x.id
$$;
revoke execute on function public.approved_cards() from public;
grant execute on function public.approved_cards() to anon, authenticated;

-- ── ახალი თამაში მაშინვე დეველოპერისაა ────────────────────────────────────
-- თამაშის მფლობელობა ახლა game_studio-ით დგინდება: კატალოგის სია, ან (სანამ თამაში სიაში მოხვდება) დამტკიცებული ბარათი.
create or replace function public.owns_game(p_game text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.studio_claims c
     where c.user_id = auth.uid() and c.status = 'approved' and c.studio_slug = public.game_studio(p_game))
$$;

create or replace function public.my_studios()
returns table (id uuid, studio_slug text, status text, reason text, created_at timestamptz, decided_at timestamptz, games text[])
language sql stable security definer set search_path = '' as $$
  select c.id, c.studio_slug, c.status, c.reason, c.created_at, c.decided_at,
         case when c.status = 'approved'
              then coalesce((select array_agg(s.slug order by s.slug) from (
                     select g.game_slug as slug from public.catalog_games g where g.studio_slug = c.studio_slug
                     union
                     select x.game_slug from public.game_cards x
                      where x.studio_slug = c.studio_slug and x.kind = 'new' and x.status = 'approved'
                        and not exists (select 1 from public.catalog_games g where g.game_slug = x.game_slug)) s), '{}')
              else '{}'::text[] end
    from public.studio_claims c
   where c.user_id = auth.uid()
   order by (c.status = 'approved') desc, c.created_at desc
$$;
