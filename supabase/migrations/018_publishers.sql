-- GGI — 018: გამომცემლები. კატალოგი, განაცხადი, დეველოპერის pitch, გუნდის რიგი, პასუხები და შეტყობინებები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 017-ის შემდეგ.
-- გამომცემელი (ქართული ან უცხოური) წერს, რა თამაშებს ეძებს: ჟანრი, პლატფორმა, სტადია, რას სთავაზობს. განაცხადს
-- გუნდი ამტკიცებს. ორი სახეობაა: „ანგარიშით“ (GGI-ის წევრი, კაბინეტში პასუხობს) და „მეილით“ (ანგარიში არ აქვს,
-- იღებს კვირის მეილს და პასუხობს მეილის ბმულით, შესვლის გარეშე).
-- დადასტურებული დეველოპერი (014) თავისი თამაშისთვის აგზავნის pitch-ს; გუნდი ამოწმებს, შეუძლია ზოგი გამომცემლის
-- მოხსნა და ამტკიცებს ან აბრუნებს შენიშვნით. დამტკიცებული pitch მიდის ყველასთან, ვისაც თამაში ემთხვევა, ახლა და
-- შემდეგაც (ახალი ან დაბრუნებული გამომცემელი), სანამ დეველოპერი არ შეაჩერებს ან არ ამოიღებს.
-- დამთხვევა: ჟანრი (ერთი მაინც საერთო) და პლატფორმა (ერთი მაინც საერთო) და სტადია (გამომცემლის სიაშია).
-- თამაშის ჟანრი და პლატფორმები მოდის საიტის კატალოგიდან (catalog_games, sync_catalog ქვემოთ) ან დამტკიცებული ბარათიდან.
-- ერთი თამაში ერთ გამომცემელთან ერთხელ მიდის, სამუდამოდ (unique). დემო გამომცემლები რეალურ pitch-ს არასდროს იღებენ.
-- სიტყვები და წარწერები (კოდი → ქართული/ინგლისური) იგივეა, რაც src/lib/publishers.js-ში: ერთის შეცვლისას მეორეც შეცვალე.
-- ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.

-- ── სიტყვები ──────────────────────────────────────────────────────────────
-- ჟანრები ინგლისურად რჩება, როგორც დანარჩენ საიტზე: თამაშის ბარათის სია (015) + ორი, რასაც გამომცემლები ეძებენ.
create function public.pub_genres() returns text[]
language sql immutable set search_path = '' as $$
  select public.card_genres() || array['Narrative', 'Hyper-casual']
$$;
create function public.pub_platforms() returns text[]
language sql immutable set search_path = '' as $$ select array['pc', 'console', 'mobile'] $$;
create function public.pub_stages() returns text[]
language sql immutable set search_path = '' as $$ select array['prototype', 'demo', 'vertical_slice', 'nearly_done'] $$;
create function public.pub_offers() returns text[]
language sql immutable set search_path = '' as $$
  select array['funding', 'marketing', 'porting', 'localization', 'qa', 'festivals', 'user_acquisition']
$$;
-- „არ მერგება“-ს მიზეზი (არჩევითი): ჟანრი არ გვერგება, სტადია ადრეა, ბიუჯეტი ვერ ემთხვევა, სხვა.
create function public.pub_decline_reasons() returns text[]
language sql immutable set search_path = '' as $$ select array['genre', 'too_early', 'budget', 'other'] $$;

-- თამაშის ბარათის პლატფორმა → გამომცემლის პლატფორმა. Web და VR კომპიუტერად ითვლება.
create function public.pub_platform_code(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p in ('Windows', 'macOS', 'Linux', 'Web', 'VR') then 'pc'
              when p in ('Switch', 'Xbox', 'PlayStation') then 'console'
              when p in ('Android', 'iOS') then 'mobile' end
$$;

-- სია (jsonb მასივი) → კოდები სიის რიგით. უცნობი, გამეორებული, ცარიელი ან max-ზე მეტი: 'bad list'.
create function public.pub_codes(a jsonb, allowed text[], max integer) returns text[]
language plpgsql immutable set search_path = '' as $$
declare got text[];
begin
  if jsonb_typeof(a) is distinct from 'array' then raise exception 'bad list'; end if;
  if exists (select 1 from jsonb_array_elements(a) e where jsonb_typeof(e) <> 'string') then raise exception 'bad list'; end if;
  select array_agg(e) into got from jsonb_array_elements_text(a) e;
  if got is null or cardinality(got) > max or not (got <@ allowed)
     or cardinality(got) <> (select count(distinct x) from unnest(got) x) then
    raise exception 'bad list';
  end if;
  return (select array_agg(x order by o) from unnest(allowed) with ordinality t (x, o) where x = any (got));
end $$;

revoke execute on function public.pub_genres(), public.pub_platforms(), public.pub_stages(), public.pub_offers(),
  public.pub_decline_reasons(), public.pub_platform_code(text), public.pub_codes(jsonb, text[], integer)
  from public, anon, authenticated;

-- ── კატალოგი: თამაშის ჟანრი და პლატფორმები ───────────────────────────────
-- 014-ის სია (თამაში → სტუდია) ახლა ჟანრსაც და პლატფორმებსაც იტევს. sync_catalog იღებს ორივე ფორმას:
--   { "<თამაში>": "<სტუდია>" }  (ძველი; ჟანრი და პლატფორმა არ იცვლება)
--   { "<თამაში>": { "studio": "<სტუდია>", "genre": "Puzzle", "platforms": ["Windows", "Android"] } }
-- ადმინის გვერდი მეორეს აგზავნის (src/lib/publishers.js → catalogSyncMap).
alter table public.catalog_games add column genre text check (genre is null or char_length(genre) <= 40);
alter table public.catalog_games add column platforms text[] check (platforms is null or cardinality(platforms) <= 12);

create or replace function public.sync_catalog(p_map jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare changed integer := 0; n integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_map is null or jsonb_typeof(p_map) <> 'object' then raise exception 'bad catalog'; end if;
  select count(*) into n from jsonb_each(p_map);
  if n < 1 or n > 5000 then raise exception 'bad catalog'; end if;
  if exists (select 1 from jsonb_each(p_map) e
              where e.key !~ '^[a-z0-9-]{1,80}$'
                 or case jsonb_typeof(e.value)
                      when 'string' then (e.value #>> '{}') !~ '^[a-z0-9-]{1,80}$'
                      when 'object' then jsonb_typeof(e.value -> 'studio') is distinct from 'string'
                        or (e.value ->> 'studio') !~ '^[a-z0-9-]{1,80}$'
                        or (e.value ? 'genre' and (jsonb_typeof(e.value -> 'genre') <> 'string'
                            or char_length(e.value ->> 'genre') > 40 or (e.value ->> 'genre') ~ '[[:cntrl:]]'))
                        or (e.value ? 'platforms' and (jsonb_typeof(e.value -> 'platforms') <> 'array'
                            or jsonb_array_length(e.value -> 'platforms') > 12
                            or exists (select 1 from jsonb_array_elements(e.value -> 'platforms') x
                                        where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 20)))
                      else true end) then
    raise exception 'bad catalog';
  end if;
  with src as (
    select e.key as game,
           case jsonb_typeof(e.value) when 'string' then e.value #>> '{}' else e.value ->> 'studio' end as studio,
           case when jsonb_typeof(e.value) = 'object' and e.value ? 'genre' then btrim(e.value ->> 'genre') end as genre,
           case when jsonb_typeof(e.value) = 'object' and e.value ? 'platforms'
                then array(select jsonb_array_elements_text(e.value -> 'platforms')) end as platforms
      from jsonb_each(p_map) e
  ), gone as (
    delete from public.catalog_games g where not (p_map ? g.game_slug) returning 1
  ), put as (
    insert into public.catalog_games (game_slug, studio_slug, genre, platforms)
    select s.game, s.studio, s.genre, s.platforms from src s
    on conflict (game_slug) do update
      set studio_slug = excluded.studio_slug,
          genre = coalesce(excluded.genre, public.catalog_games.genre),
          platforms = coalesce(excluded.platforms, public.catalog_games.platforms),
          synced_at = now()
      where public.catalog_games.studio_slug <> excluded.studio_slug
         or (excluded.genre is not null and excluded.genre is distinct from public.catalog_games.genre)
         or (excluded.platforms is not null and excluded.platforms is distinct from public.catalog_games.platforms)
    returning 1
  )
  select (select count(*) from gone) + (select count(*) from put) into changed;
  if changed > 0 then
    insert into public.mod_log (actor_id, action, detail)
    values (auth.uid(), 'catalog_sync', jsonb_build_object('changed', changed, 'games', n));
  end if;
  return changed;
end $$;

-- თამაშის ჟანრი და პლატფორმები გამომცემლის სიტყვებით: genres = [ჟანრი] (+ Narrative, თუ Visual Novel-ია),
-- platforms = pc/console/mobile. ჯერ საიტის კატალოგი; რაც იქ აკლია, დამტკიცებული ბარათიდან (015).
create function public.pub_game_meta(p_game text, out genres text[], out platforms text[])
language plpgsql stable security definer set search_path = '' as $$
declare g text; plats text[]; cg text; cp text[];
begin
  select c.genre, c.platforms into g, plats from public.catalog_games c where c.game_slug = p_game;
  select x.card ->> 'genre', array(select jsonb_array_elements_text(x.card -> 'platforms')) into cg, cp
    from public.game_cards x where x.game_slug = p_game and x.status = 'approved' order by x.decided_at desc limit 1;
  if coalesce(g, '') = '' then g := cg; end if;
  if coalesce(cardinality(plats), 0) = 0 then plats := cp; end if;
  genres := case when coalesce(g, '') = '' then '{}'::text[]
                 when g = 'Visual Novel' then array[g, 'Narrative'] else array[g] end;
  platforms := coalesce((select array_agg(c order by o) from unnest(public.pub_platforms()) with ordinality t (c, o)
                          where c in (select public.pub_platform_code(x) from unnest(coalesce(plats, '{}'::text[])) x)), '{}');
end $$;
revoke execute on function public.pub_game_meta(text) from public, anon, authenticated;

-- ── გამომცემლები ──────────────────────────────────────────────────────────
create table public.publishers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  name text not null check (char_length(name) between 2 and 80),
  -- ქვეყანა ISO კოდით (GE = ქართული გამომცემელი), ქალაქი თავისუფალი ტექსტით.
  country text not null check (country ~ '^[A-Z]{2}$'),
  city text not null default '' check (char_length(city) <= 60),
  site text not null default '' check (site = '' or (site ~ '^https://[^[:space:]<>"''\\]+$' and char_length(site) <= 300)),
  -- საკონტაქტო: საჯარო არასდროს არის. დეველოპერი ხედავს მხოლოდ „მაინტერესებს“-ის შემდეგ (my_pitch_replies).
  contact_email text not null check (char_length(contact_email) between 6 and 254),
  contact_phone text not null default '' check (char_length(contact_phone) <= 40),
  about text not null default '' check (char_length(about) <= 1000),
  -- account = კაბინეტით (owner_id); email = მხოლოდ მეილით, ანგარიშის გარეშე.
  delivery text not null check (delivery in ('account', 'email')),
  owner_id uuid references public.profiles (id) on delete set null,
  applicant_id uuid references public.profiles (id) on delete set null,
  -- pending = განიხილება, approved = კატალოგშია, rejected = უარყოფილი, paused = გუნდმა შეაჩერა (კატალოგში არ ჩანს).
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paused')),
  reason text not null default '' check (char_length(reason) <= 300),
  -- გამომცემლის საკუთარი პაუზა („pitch-ებს ახლა არ ვიღებ“): კატალოგში ჩანს მკრთლად, ახალი pitch არ მიდის.
  -- paused_until = თარიღი, რომლიდანაც ისევ იღებს (ცარიელი = სანამ თვითონ არ გააგრძელებს).
  paused boolean not null default false,
  paused_until date,
  genres text[] not null,
  platforms text[] not null,
  stages text[] not null,
  offers text[] not null,
  budget text not null default '' check (char_length(budget) <= 80),
  pitch_wants text not null default '' check (char_length(pitch_wants) <= 400),
  response_days smallint check (response_days between 1 and 60),
  games_published smallint check (games_published between 0 and 5000),
  -- მეილის ენა და სიხშირე: weekly = კვირაში ერთხელ, each = ყოველ თამაშზე, never = არასოდეს (მხოლოდ კაბინეტი).
  lang text not null default 'ka' check (lang in ('ka', 'en')),
  email_freq text not null default 'weekly' check (email_freq in ('weekly', 'each', 'never')),
  -- დემო ჩანაწერი: საიტზე ჩანს ნიშნით „დემო“, მაგრამ ნამდვილ pitch-ს და მეილს არასდროს იღებს.
  is_demo boolean not null default false,
  consent_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  last_digest_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- ერთ წევრს ერთი ცოცხალი გამომცემლის კაბინეტი აქვს; ერთ მეილზე ერთი ცოცხალი გამომცემელი.
create unique index publishers_owner_idx on public.publishers (owner_id) where owner_id is not null and status in ('pending', 'approved', 'paused');
create unique index publishers_email_idx on public.publishers (lower(contact_email)) where status in ('pending', 'approved', 'paused') and not is_demo;
create index publishers_status_idx on public.publishers (status, created_at);

-- ── pitch ─────────────────────────────────────────────────────────────────
create table public.pitches (
  id uuid primary key default gen_random_uuid(),
  -- ავტორი. ანგარიშის წაშლისას null ხდება: pitch, მიწოდებები და „ერთხელ, სამუდამოდ“ რჩება.
  user_id uuid references public.profiles (id) on delete set null,
  game_slug text not null check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  studio_slug text not null check (studio_slug ~ '^[a-z0-9-]{1,80}$'),
  -- თამაშის ჟანრი და პლატფორმა გაგზავნის მომენტში (pub_game_meta): დამთხვევა ამით ითვლება.
  genres text[] not null,
  platforms text[] not null,
  stage text not null,
  needs text[] not null,
  -- PDF კალათაში pitch-decks (პირადი). ხედავს მხოლოდ ავტორი, გუნდი და გამომცემელი, ვისთანაც მივიდა.
  deck_path text,
  trailer_url text not null check (trailer_url ~ '^https://[^[:space:]<>"''\\]+$' and char_length(trailer_url) <= 300),
  build_url text not null default '' check (build_url = '' or (build_url ~ '^https://[^[:space:]<>"''\\]+$' and char_length(build_url) <= 300)),
  note text not null default '' check (char_length(note) <= 600),
  -- pending = განიხილება GGI-ში, returned = დაბრუნდა შენიშვნით, live = იგზავნება, paused = დეველოპერმა შეაჩერა
  -- (ახალს აღარ ეგზავნება), withdrawn = ამოღებულია (გამომცემლები მასალას ვეღარ ხედავენ).
  status text not null default 'pending' check (status in ('pending', 'returned', 'live', 'paused', 'withdrawn')),
  staff_note text not null default '' check (char_length(staff_note) <= 600),
  -- გუნდის მიერ მოხსნილი გამომცემლები: მათთან ეს pitch არასდროს მიდის.
  excluded uuid[] not null default '{}',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deck_path is not null or build_url <> '')
);
-- ერთ თამაშს ერთი ცოცხალი pitch აქვს.
create unique index pitches_game_idx on public.pitches (game_slug) where status <> 'withdrawn';
create index pitches_status_idx on public.pitches (status, updated_at);
create index pitches_user_idx on public.pitches (user_id, created_at);

-- ── მიწოდება: ერთი თამაში → ერთი გამომცემელი ─────────────────────────────
create table public.pitch_deliveries (
  id uuid primary key default gen_random_uuid(),
  pitch_id uuid not null references public.pitches (id) on delete cascade,
  publisher_id uuid not null references public.publishers (id) on delete cascade,
  game_slug text not null,
  -- sent = გაიგზავნა, interested = მაინტერესებს, more_info = მეტი ინფორმაცია მინდა, declined = არ მერგება.
  status text not null default 'sent' check (status in ('sent', 'interested', 'more_info', 'declined')),
  reason text not null default '' check (reason = '' or reason = any (public.pub_decline_reasons())),
  note text not null default '' check (char_length(note) <= 500),
  answered_via text check (answered_via in ('cabinet', 'email')),
  seen_at timestamptz,
  answered_at timestamptz,
  emailed_at timestamptz,
  -- ამოღებული pitch-ის მიწოდება: გამომცემელი მასალას ვეღარ ხედავს, მეილის ბმული აღარ მუშაობს.
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  -- ერთი თამაში ერთ გამომცემელთან ერთხელ, სამუდამოდ (ამოღების და ხელახლა გაგზავნის შემდეგაც).
  unique (game_slug, publisher_id)
);
create index pitch_deliveries_pitch_idx on public.pitch_deliveries (pitch_id);
create index pitch_deliveries_publisher_idx on public.pitch_deliveries (publisher_id, created_at);

-- ── მეილის ბმულების გასაღებები ─────────────────────────────────────────────
-- answer = ერთი მიწოდების პასუხი (30 დღე); manage = გამომცემლის პაუზა / გამოწერის გაუქმება (180 დღე).
-- ბაზაში ინახება მხოლოდ გასაღების sha256; თვითონ გასაღები მხოლოდ მეილშია.
create table public.pub_tokens (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('answer', 'manage')),
  delivery_id uuid references public.pitch_deliveries (id) on delete cascade,
  publisher_id uuid not null references public.publishers (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((kind = 'answer') = (delivery_id is not null))
);
create index pub_tokens_delivery_idx on public.pub_tokens (delivery_id);

-- ── შეტყობინებები საიტზე ───────────────────────────────────────────────────
-- ზოგადი: ახლა მხოლოდ pitch-ის ამბები იწერება (kind: pitch_approved, pitch_sent, pitch_returned, pitch_answer).
-- იგივე ამბავი მეილითაც მიდის (scripts/publisher-digest.mjs): email_state = sent | skipped.
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{2,40}$'),
  data jsonb not null default '{}',
  read_at timestamptz,
  email_state text check (email_state in ('sent', 'skipped')),
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, id desc);
create index notifications_email_idx on public.notifications (id) where email_state is null;

alter table public.publishers enable row level security;
alter table public.pitches enable row level security;
alter table public.pitch_deliveries enable row level security;
alter table public.pub_tokens enable row level security;
alter table public.notifications enable row level security;
revoke all on public.publishers, public.pitches, public.pitch_deliveries, public.pub_tokens, public.notifications from anon, authenticated;

-- ── შიდა ფუნქციები ────────────────────────────────────────────────────────
-- იღებს თუ არა ახლა pitch-ებს: დამტკიცებულია, საკუთარი პაუზა არ აქვს (ან პაუზის თარიღი გავიდა, თბილისის დროით)
-- და აქვს არხი, რომლითაც თამაშს ნახავს: მეილი (email_freq <> 'never') ან კაბინეტი (ანგარიშით, მფლობელი ჰყავს).
-- არხის გარეშე მიწოდება „დაიხარჯებოდა“: ერთხელ, სამუდამოდ წესის გამო თამაში მასთან მეორედ აღარ მივიდოდა.
create function public.pub_accepting(p public.publishers) returns boolean
language sql stable set search_path = '' as $$
  select p.status = 'approved'
     and not (p.paused and (p.paused_until is null or p.paused_until > (now() at time zone 'Asia/Tbilisi')::date))
     and (p.email_freq <> 'never' or (p.delivery = 'account' and p.owner_id is not null))
$$;

-- დამთხვევის წესი: ჟანრი ∩ ≠ ∅ და პლატფორმა ∩ ≠ ∅ და სტადია გამომცემლის სიაშია. იგივეა src/lib/publishers.js-ში (fits).
create function public.pub_fits(pg text[], pp text[], ps text[], gg text[], gp text[], stage text) returns boolean
language sql immutable set search_path = '' as $$
  select pg && gg and pp && gp and stage = any (ps)
$$;

create function public.pub_token_hash(t text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;
-- 64 თექვსმეტობითი სიმბოლო ორი შემთხვევითი uuid-დან (244 შემთხვევითი ბიტი).
create function public.pub_new_token() returns text
language sql volatile set search_path = '' as $$
  select encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex')
$$;

-- თავისუფალი მისამართი სახელიდან (/publishers/<slug>/). ქართული სახელი → 'publisher', გამეორებაზე -2, -3…
create function public.pub_free_slug(p_name text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare base text; cand text; i integer := 1;
begin
  base := btrim(left(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'), 50), '-');
  if char_length(base) < 2 then base := 'publisher'; end if;
  cand := base;
  while exists (select 1 from public.publishers p where p.slug = cand) loop
    i := i + 1;
    cand := base || '-' || i;
  end loop;
  return cand;
end $$;

-- გამომცემლის ველების შემოწმება და გასუფთავება. აბრუნებს მხოლოდ ნაცნობ ველებს; არასწორზე 'bad publisher'.
-- ერთხაზიან ტექსტში მართვის სიმბოლო (ახალი ხაზიც) არ შეიძლება; about და pitch_wants-ში ახალი ხაზი შეიძლება.
create function public.pub_clean(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare s jsonb := '{}'; k text; v text; n integer;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad publisher'; end if;
  foreach k in array array['name', 'country', 'city', 'site', 'contact_email', 'contact_phone', 'budget', 'lang', 'email_freq'] loop
    if p ? k and jsonb_typeof(p -> k) not in ('string', 'null') then raise exception 'bad publisher'; end if;
    v := btrim(coalesce(p ->> k, ''));
    if v ~ '[[:cntrl:]]' then raise exception 'bad publisher'; end if;
    s := s || jsonb_build_object(k, v);
  end loop;
  foreach k in array array['about', 'pitch_wants'] loop
    if p ? k and jsonb_typeof(p -> k) not in ('string', 'null') then raise exception 'bad publisher'; end if;
    v := btrim(replace(coalesce(p ->> k, ''), E'\r\n', E'\n'));
    if replace(v, E'\n', '') ~ '[[:cntrl:]]' then raise exception 'bad publisher'; end if;
    s := s || jsonb_build_object(k, v);
  end loop;
  s := s || jsonb_build_object('country', upper(s ->> 'country'), 'contact_email', lower(s ->> 'contact_email'));
  if char_length(s ->> 'name') not between 2 and 80
     or s ->> 'country' !~ '^[A-Z]{2}$'
     or char_length(s ->> 'city') > 60
     or (s ->> 'site' <> '' and (s ->> 'site' !~ '^https://[^[:space:]<>"''\\]+$' or char_length(s ->> 'site') not between 12 and 300))
     or s ->> 'contact_email' !~ '^[^[:space:]@<>,;"''\\]+@[^[:space:]@<>,;"''\\]+[.][^[:space:]@<>,;"''\\]+$'
     or char_length(s ->> 'contact_email') > 254
     or s ->> 'contact_phone' !~ '^[0-9 +().-]{0,40}$'
     or char_length(s ->> 'about') > 1000 or char_length(s ->> 'pitch_wants') > 400 or char_length(s ->> 'budget') > 80 then
    raise exception 'bad publisher';
  end if;
  if s ->> 'lang' = '' then s := s || jsonb_build_object('lang', case when s ->> 'country' = 'GE' then 'ka' else 'en' end); end if;
  if s ->> 'email_freq' = '' then s := s || '{"email_freq": "weekly"}'; end if;
  if s ->> 'lang' not in ('ka', 'en') or s ->> 'email_freq' not in ('weekly', 'each', 'never') then raise exception 'bad publisher'; end if;
  -- „არასოდეს“ მხოლოდ კაბინეტის მქონეს: მეილით მიმღებს (ან უმფლობელოს) სხვა არხი არ აქვს.
  -- p.owner_id აქ მხოლოდ მაშინაა, როცა არსებულ ჩანაწერს ვამოწმებთ (to_jsonb(old) || ...); განაცხადისას მფლობელი თვითონ განმცხადებელია.
  if s ->> 'email_freq' = 'never'
     and (coalesce(p ->> 'delivery', 'email') <> 'account' or (p ? 'owner_id' and jsonb_typeof(p -> 'owner_id') = 'null')) then
    raise exception 'bad publisher';
  end if;
  begin
    s := s || jsonb_build_object(
      'genres', to_jsonb(public.pub_codes(p -> 'genres', public.pub_genres(), 12)),
      'platforms', to_jsonb(public.pub_codes(p -> 'platforms', public.pub_platforms(), 3)),
      'stages', to_jsonb(public.pub_codes(p -> 'stages', public.pub_stages(), 4)),
      'offers', to_jsonb(public.pub_codes(p -> 'offers', public.pub_offers(), 7)));
  exception when raise_exception then raise exception 'bad publisher';
  end;
  foreach k in array array['response_days', 'games_published'] loop
    if p ? k and jsonb_typeof(p -> k) not in ('number', 'null') then raise exception 'bad publisher'; end if;
    if jsonb_typeof(p -> k) = 'number' then
      if (p ->> k) !~ '^[0-9]{1,5}$' then raise exception 'bad publisher'; end if;
      n := (p ->> k)::integer;
      if (k = 'response_days' and n not between 1 and 60) or (k = 'games_published' and n > 5000) then raise exception 'bad publisher'; end if;
      s := s || jsonb_build_object(k, n);
    else
      s := s || jsonb_build_object(k, null);
    end if;
  end loop;
  return s;
end $$;

-- ახალი მიწოდებები: ცოცხალი pitch × იღებს-ახლა გამომცემელი, თუ ემთხვევა, დემო არ არის, გუნდს არ მოუხსნია და ეს თამაში
-- მასთან ჯერ არ მისულა. p_pitch / p_publisher ზღუდავს, რომელი; null = ყველა. აბრუნებს, რამდენი შეიქმნა.
-- p_notify: დეველოპერს შეტყობინება „გაიგზავნა N გამომცემელთან“ (დამტკიცებისას ცალკე იწერება, ამიტომ იქ false).
create function public.pitch_fanout(p_pitch uuid default null, p_publisher uuid default null, p_notify boolean default true) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with ins as (
    insert into public.pitch_deliveries (pitch_id, publisher_id, game_slug)
    select x.id, p.id, x.game_slug
      from public.pitches x
      join public.publishers p on public.pub_fits(p.genres, p.platforms, p.stages, x.genres, x.platforms, x.stage)
     where x.status = 'live' and (p_pitch is null or x.id = p_pitch) and (p_publisher is null or p.id = p_publisher)
       and not p.is_demo and public.pub_accepting(p) and not (p.id = any (x.excluded))
    on conflict (game_slug, publisher_id) do nothing
    returning pitch_id
  ), agg as (
    select i.pitch_id, count(*)::integer as k from ins i group by i.pitch_id
  ), note as (
    insert into public.notifications (user_id, kind, data)
    select x.user_id, 'pitch_sent', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'count', a.k)
      from agg a join public.pitches x on x.id = a.pitch_id
     where p_notify and x.user_id is not null
    returning 1
  )
  select coalesce(sum(a.k), 0)::integer into n from agg a;
  return n;
end $$;

-- პასუხი ერთ მიწოდებაზე (კაბინეტიდან ან მეილის ბმულიდან). 'ok' | 'already' (უკვე უპასუხა; არაფერი შეიცვალა) |
-- 'invalid' (pitch ამოღებულია). „მეტი ინფორმაცია“-ს შემდეგ შეიძლება საბოლოო პასუხი; „მაინტერესებს“ და „არ მერგება“ საბოლოოა.
create function public.pub_answer(p_delivery uuid, p_answer text, p_reason text, p_note text, p_via text) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.pitch_deliveries; x public.pitches; pub public.publishers;
        why text := btrim(coalesce(p_reason, '')); txt text := btrim(replace(coalesce(p_note, ''), E'\r\n', E'\n'));
begin
  if p_answer is null or p_answer not in ('interested', 'more_info', 'declined') then raise exception 'bad answer'; end if;
  if p_answer <> 'declined' then why := ''; end if;
  if (why <> '' and not (why = any (public.pub_decline_reasons()))) or char_length(txt) > 500 or replace(txt, E'\n', '') ~ '[[:cntrl:]]' then
    raise exception 'bad answer';
  end if;
  select * into d from public.pitch_deliveries y where y.id = p_delivery for update;
  if not found then return 'invalid'; end if;
  select * into x from public.pitches y where y.id = d.pitch_id;
  if d.revoked_at is not null or x.status not in ('live', 'paused') then return 'invalid'; end if;
  if d.status in ('interested', 'declined') or d.status = p_answer then return 'already'; end if;
  update public.pitch_deliveries
     set status = p_answer, reason = why, note = txt, answered_at = now(), answered_via = p_via, seen_at = coalesce(seen_at, now())
   where id = p_delivery;
  select * into pub from public.publishers y where y.id = d.publisher_id;
  if x.user_id is not null then
    insert into public.notifications (user_id, kind, data)
    values (x.user_id, 'pitch_answer', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'publisher', pub.name,
            'publisher_slug', pub.slug, 'answer', p_answer, 'reason', why));
  end if;
  return 'ok';
end $$;

revoke execute on function public.pub_accepting(public.publishers), public.pub_fits(text[], text[], text[], text[], text[], text),
  public.pub_token_hash(text), public.pub_new_token(), public.pub_free_slug(text), public.pub_clean(jsonb),
  public.pitch_fanout(uuid, uuid, boolean), public.pub_answer(uuid, text, text, text, text)
  from public, anon, authenticated;

-- ── საჯარო: კატალოგი ───────────────────────────────────────────────────────
-- დამტკიცებული გამომცემლები (საკუთარი პაუზით მყოფიც: accepting = false, ბარათი მკრთალია). საკონტაქტო აქ არ არის.
-- დალაგება ფულით არ იცვლება: ჯერ ვინც ახლა იღებს, მერე ანბანით.
create function public.publisher_list()
returns table (id uuid, slug text, name text, country text, city text, site text, about text, delivery text, accepting boolean,
               paused_until date, genres text[], platforms text[], stages text[], offers text[], budget text, pitch_wants text,
               response_days smallint, games_published smallint, is_demo boolean, lang text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.name, p.country, p.city, p.site, p.about, p.delivery,
         public.pub_accepting(p),
         case when not public.pub_accepting(p) then p.paused_until end,
         p.genres, p.platforms, p.stages, p.offers, p.budget, p.pitch_wants, p.response_days, p.games_published, p.is_demo, p.lang, p.created_at
    from public.publishers p
   where p.status = 'approved'
   order by public.pub_accepting(p) desc, lower(p.name), p.id
$$;
revoke execute on function public.publisher_list() from public;
grant execute on function public.publisher_list() to anon, authenticated;

create function public.publisher_get(p_slug text)
returns table (id uuid, slug text, name text, country text, city text, site text, about text, delivery text, accepting boolean,
               paused_until date, genres text[], platforms text[], stages text[], offers text[], budget text, pitch_wants text,
               response_days smallint, games_published smallint, is_demo boolean, lang text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from public.publisher_list() l where l.slug = p_slug
$$;
revoke execute on function public.publisher_get(text) from public;
grant execute on function public.publisher_get(text) to anon, authenticated;

-- ── საჯარო: განაცხადი ──────────────────────────────────────────────────────
-- p: { name, site, country, city, contact_email, contact_phone, about, genres, platforms, stages, offers, budget,
--      pitch_wants, response_days, games_published, lang, delivery: 'account'|'email', consent: true }
-- სტუმარი მხოლოდ 'email' სახეობით; 'account' = შესული წევრი, ის ხდება მფლობელი. თანხმობა (consent) სავალდებულოა.
-- აბრუნებს: 'ok' (გაიგზავნა) ან 'exists' (შენ უკვე გაქვს გამომცემლის კაბინეტი ან განაცხადი).
-- ერთ მეილზე მეორე განაცხადი ჩუმად არ იქმნება ('ok'), რომ სხვამ ვერ გაიგოს, ვისი მეილია დარეგისტრირებული.
-- ლიმიტი: სტუმრებისგან 24 საათში მაქსიმუმ 30 განაცხადი (სულ); წევრისგან 2 განსახილველი და 30 დღეში 5.
-- ლიმიტის გადაჭარბებაზეც 'ok' ბრუნდება (ჩანაწერი არ იქმნება), რომ პასუხი არაფერს ამხელდეს.
create function public.apply_publisher(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c jsonb; mode text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad publisher'; end if;
  if (p -> 'consent') is distinct from 'true'::jsonb then raise exception 'consent required'; end if;
  if p ? 'delivery' and jsonb_typeof(p -> 'delivery') <> 'string' then raise exception 'bad publisher'; end if;
  mode := coalesce(p ->> 'delivery', 'email');
  if mode not in ('account', 'email') then raise exception 'bad publisher'; end if;
  if mode = 'account' and me is null then raise exception 'not signed in'; end if;
  c := public.pub_clean(p);
  -- ერთდროული განაცხადები რიგში დგება: ჯერ წევრი (ან ყველა სტუმარი ერთად), მერე მეილი. რიგი ყოველთვის ერთია, ჩიხი არ იქმნება.
  perform pg_advisory_xact_lock(hashtextextended('apply_publisher:' || coalesce(me::text, 'anon'), 0));
  perform pg_advisory_xact_lock(hashtextextended('apply_publisher:' || (c ->> 'contact_email'), 0));
  if me is not null and mode = 'account' and exists (
       select 1 from public.publishers x where x.owner_id = me and x.status in ('pending', 'approved', 'paused')) then
    return 'exists';
  end if;
  -- ლიმიტი მეილის შემოწმებამდე და ჩუმად ('ok'): პასუხით ვერ გაიგებ, ლიმიტი ამოიწურა თუ მეილი უკვე დარეგისტრირებულია.
  if me is null then
    if (select count(*) from public.publishers x where x.applicant_id is null and not x.is_demo and x.created_at > now() - interval '24 hours') >= 30 then
      return 'ok';
    end if;
  elsif (select count(*) from public.publishers x where x.applicant_id = me and x.status = 'pending') >= 2
     or (select count(*) from public.publishers x where x.applicant_id = me and x.created_at > now() - interval '30 days') >= 5 then
    return 'ok';
  end if;
  if exists (select 1 from public.publishers x
              where lower(x.contact_email) = c ->> 'contact_email' and x.status in ('pending', 'approved', 'paused') and not x.is_demo) then
    return case when me is not null and exists (select 1 from public.publishers x where x.applicant_id = me
                  and lower(x.contact_email) = c ->> 'contact_email' and x.status in ('pending', 'approved', 'paused')) then 'exists' else 'ok' end;
  end if;
  -- თავისუფალი მისამართის არჩევა და ჩაწერა ერთ რიგში, რომ ორმა ერთნაირმა სახელმა ერთი მისამართი არ აიღოს.
  perform pg_advisory_xact_lock(hashtext('publisher_slug'));
  insert into public.publishers (slug, name, country, city, site, contact_email, contact_phone, about, delivery, owner_id, applicant_id,
                                 genres, platforms, stages, offers, budget, pitch_wants, response_days, games_published, lang)
  values (public.pub_free_slug(c ->> 'name'), c ->> 'name', c ->> 'country', c ->> 'city', c ->> 'site', c ->> 'contact_email',
          c ->> 'contact_phone', c ->> 'about', mode, case when mode = 'account' then me end, me,
          array(select jsonb_array_elements_text(c -> 'genres')), array(select jsonb_array_elements_text(c -> 'platforms')),
          array(select jsonb_array_elements_text(c -> 'stages')), array(select jsonb_array_elements_text(c -> 'offers')),
          c ->> 'budget', c ->> 'pitch_wants', (c ->> 'response_days')::smallint, (c ->> 'games_published')::smallint, c ->> 'lang');
  return 'ok';
exception when unique_violation then
  -- ბაზის შეცდომა არაფერს ამხელს: იგივე პასუხი, რაც დაკავებულ მეილზე.
  return 'ok';
end $$;
revoke execute on function public.apply_publisher(jsonb) from public;
grant execute on function public.apply_publisher(jsonb) to anon, authenticated;

-- ── გამომცემლის კაბინეტი (ანგარიშით) ──────────────────────────────────────
-- საკუთარი გამომცემელი(ები) პირადი ველებით: ჯერ ცოცხალი, მერე ახალი.
create function public.my_publisher()
returns table (id uuid, slug text, name text, country text, city text, site text, contact_email text, contact_phone text, about text,
               delivery text, status text, reason text, paused boolean, paused_until date, accepting boolean,
               genres text[], platforms text[], stages text[], offers text[], budget text, pitch_wants text,
               response_days smallint, games_published smallint, lang text, email_freq text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.name, p.country, p.city, p.site, p.contact_email, p.contact_phone, p.about, p.delivery, p.status, p.reason,
         p.paused, p.paused_until, public.pub_accepting(p),
         p.genres, p.platforms, p.stages, p.offers, p.budget, p.pitch_wants, p.response_days, p.games_published, p.lang, p.email_freq,
         p.created_at, p.updated_at
    from public.publishers p
   where auth.uid() is not null and p.owner_id = auth.uid()
   order by (p.status in ('pending', 'approved', 'paused')) desc, p.created_at desc
$$;
revoke execute on function public.my_publisher() from public, anon;
grant execute on function public.my_publisher() to authenticated;

-- ველების შეცვლა (კრიტერიუმები, აღწერა, ტელეფონი, მეილის ენა და სიხშირე). სახელს, ქვეყანას და საკონტაქტო მეილს
-- მხოლოდ გუნდი ცვლის (staff_edit_publisher): ეს ველები აქ ჩუმად იგნორდება.
-- ხელახალ განხილვას არ საჭიროებს (დავალების მიხედვით კრიტერიუმი გამომცემლის საქმეა); ჟურნალში იწერება, რა შეიცვალა.
-- დამტკიცებულზე ახალი კრიტერიუმით დამთხვეული ცოცხალი pitch-ები მაშინვე მიდის.
create function public.update_my_publisher(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.publishers; c jsonb; fields text[];
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad publisher'; end if;
  select * into old from public.publishers x where x.owner_id = auth.uid() and x.status in ('pending', 'approved') for update;
  if not found then raise exception 'not found'; end if;
  c := public.pub_clean(to_jsonb(old) || (p - 'name' - 'country' - 'contact_email' - 'delivery' - 'owner_id'));
  select coalesce(array_agg(k order by k), '{}') into fields from jsonb_object_keys(c) k where (to_jsonb(old) -> k) is distinct from (c -> k);
  if cardinality(fields) = 0 then return; end if;
  update public.publishers
     set city = c ->> 'city', site = c ->> 'site', contact_phone = c ->> 'contact_phone',
         about = c ->> 'about', genres = array(select jsonb_array_elements_text(c -> 'genres')),
         platforms = array(select jsonb_array_elements_text(c -> 'platforms')), stages = array(select jsonb_array_elements_text(c -> 'stages')),
         offers = array(select jsonb_array_elements_text(c -> 'offers')), budget = c ->> 'budget', pitch_wants = c ->> 'pitch_wants',
         response_days = (c ->> 'response_days')::smallint, games_published = (c ->> 'games_published')::smallint,
         lang = c ->> 'lang', email_freq = c ->> 'email_freq', updated_at = now()
   where id = old.id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'publisher_edit', auth.uid(), jsonb_build_object('publisher', old.slug, 'name', old.name, 'fields', to_jsonb(fields), 'by', 'owner'));
  if old.status = 'approved' then perform public.pitch_fanout(null, old.id, true); end if;
exception when unique_violation then
  raise exception 'bad publisher';
end $$;
revoke execute on function public.update_my_publisher(jsonb) from public, anon;
grant execute on function public.update_my_publisher(jsonb) to authenticated;

-- საკუთარი პაუზა: p_paused = true (p_until = თარიღი, რომლიდანაც ისევ იღებს; null = სანამ თვითონ არ გააგრძელებს,
-- არაუმეტეს ერთი წლისა) ან false (გაგრძელება: დამთხვეული ცოცხალი pitch-ები მაშინვე მიდის).
create function public.set_my_pause(p_paused boolean, p_until date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.publishers; today date := (now() at time zone 'Asia/Tbilisi')::date;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_paused is null or (p_paused and p_until is not null and (p_until <= today or p_until > today + 366)) then raise exception 'bad date'; end if;
  select * into old from public.publishers x where x.owner_id = auth.uid() and x.status = 'approved' for update;
  if not found then raise exception 'not found'; end if;
  update public.publishers set paused = p_paused, paused_until = case when p_paused then p_until end, updated_at = now() where id = old.id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when p_paused then 'publisher_pause' else 'publisher_resume' end, auth.uid(),
          jsonb_build_object('publisher', old.slug, 'name', old.name, 'by', 'owner')
          || case when p_paused and p_until is not null then jsonb_build_object('until', p_until) else '{}'::jsonb end);
  if not p_paused then perform public.pitch_fanout(null, old.id, true); end if;
end $$;
revoke execute on function public.set_my_pause(boolean, date) from public, anon;
grant execute on function public.set_my_pause(boolean, date) to authenticated;

-- შემოსული თამაშები კაბინეტში: მხოლოდ საკუთარი დამტკიცებული გამომცემლის, ამოღებულის გარეშე. ჯერ ახალი (უნახავი).
-- deck_path-ით ფაილს ბრაუზერი თვითონ ხსნის (createSignedUrl; Storage-ის წესი ქვემოთ უშვებს).
create function public.my_deliveries()
returns table (id uuid, pitch_id uuid, game_slug text, studio_slug text, genres text[], platforms text[], stage text, needs text[],
               trailer_url text, build_url text, note text, deck_path text, status text, reason text, answer_note text,
               seen_at timestamptz, answered_at timestamptz, created_at timestamptz, pitch_status text)
language sql stable security definer set search_path = '' as $$
  select d.id, x.id, x.game_slug, x.studio_slug, x.genres, x.platforms, x.stage, x.needs, x.trailer_url, x.build_url, x.note, x.deck_path,
         d.status, d.reason, d.note, d.seen_at, d.answered_at, d.created_at, x.status
    from public.pitch_deliveries d
    join public.pitches x on x.id = d.pitch_id
    join public.publishers p on p.id = d.publisher_id
   where auth.uid() is not null and p.owner_id = auth.uid() and p.status = 'approved'
     and d.revoked_at is null and x.status in ('live', 'paused')
   order by (d.seen_at is null) desc, d.created_at desc
   limit 200
$$;
revoke execute on function public.my_deliveries() from public, anon;
grant execute on function public.my_deliveries() to authenticated;

-- „ნანახია“: დეველოპერი ხედავს, რომ გამომცემელმა გახსნა.
create function public.mark_delivery_seen(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.pitch_deliveries d set seen_at = now()
    from public.publishers p
   where d.id = p_id and p.id = d.publisher_id and p.owner_id = auth.uid() and d.seen_at is null and d.revoked_at is null;
end $$;
revoke execute on function public.mark_delivery_seen(uuid) from public, anon;
grant execute on function public.mark_delivery_seen(uuid) to authenticated;

-- პასუხი კაბინეტიდან. p_answer: 'interested' | 'more_info' | 'declined'; p_reason მხოლოდ 'declined'-ზე (pub_decline_reasons).
-- აბრუნებს 'ok' | 'already' | 'invalid' (pitch ამოღებულია).
create function public.answer_delivery(p_id uuid, p_answer text, p_reason text default '', p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.pitch_deliveries d join public.publishers p on p.id = d.publisher_id
                  where d.id = p_id and p.owner_id = auth.uid() and p.status = 'approved') then
    raise exception 'forbidden';
  end if;
  return public.pub_answer(p_id, p_answer, p_reason, p_note, 'cabinet');
end $$;
revoke execute on function public.answer_delivery(uuid, text, text, text) from public, anon;
grant execute on function public.answer_delivery(uuid, text, text, text) to authenticated;

-- ── მეილის ბმულები (შესვლის გარეშე) ───────────────────────────────────────
-- პასუხი მეილიდან. აბრუნებს: 'ok' | 'already' (უკვე უპასუხა, არაფერი შეიცვალა) | 'invalid' (უცნობი გასაღები ან
-- pitch ამოღებულია) | 'expired'. სხვა არაფერს ამბობს. არასწორ პასუხზე ან მიზეზზე: 'bad answer'.
create function public.answer_by_token(p_token text, p_answer text, p_reason text default '', p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare k public.pub_tokens;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select * into k from public.pub_tokens t where t.hash = public.pub_token_hash(p_token) and t.kind = 'answer';
  if not found then return 'invalid'; end if;
  if k.expires_at <= now() then return 'expired'; end if;
  if not exists (select 1 from public.publishers p where p.id = k.publisher_id and p.status = 'approved') then return 'invalid'; end if;
  return public.pub_answer(k.delivery_id, p_answer, p_reason, p_note, 'email');
end $$;
revoke execute on function public.answer_by_token(text, text, text, text) from public;
grant execute on function public.answer_by_token(text, text, text, text) to anon, authenticated;

-- მეილის ბმულის გვერდისთვის: რომელ თამაშზეა და რა პასუხია უკვე. გახსნა „ნანახად“ ითვლება.
-- { state: 'ok'|'invalid'|'expired', game, status } — სხვა მონაცემი არ ბრუნდება.
create function public.token_delivery(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.pub_tokens; d public.pitch_deliveries; st text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '{"state": "invalid"}'; end if;
  select * into k from public.pub_tokens t where t.hash = public.pub_token_hash(p_token) and t.kind = 'answer';
  if not found then return '{"state": "invalid"}'; end if;
  if k.expires_at <= now() then return '{"state": "expired"}'; end if;
  select * into d from public.pitch_deliveries y where y.id = k.delivery_id;
  select x.status into st from public.pitches x where x.id = d.pitch_id;
  if d.revoked_at is not null or st not in ('live', 'paused')
     or not exists (select 1 from public.publishers p where p.id = k.publisher_id and p.status = 'approved') then
    return '{"state": "invalid"}';
  end if;
  update public.pitch_deliveries set seen_at = now() where id = d.id and seen_at is null;
  return jsonb_build_object('state', 'ok', 'game', d.game_slug, 'status', d.status);
end $$;
revoke execute on function public.token_delivery(text) from public;
grant execute on function public.token_delivery(text) to anon, authenticated;

-- გამომცემლის მართვა მეილის ბმულით (ანგარიშის გარეშე). p_action:
--   'status' (მხოლოდ კითხვა), 'pause' (p_until: თარიღი ან null), 'resume', 'unsubscribe' (მეილი აღარ მოდის; მეილით
--   მიმღები გამომცემელი ამით პაუზაზეც დგება, რადგან სხვა არხი არ აქვს), 'subscribe' (ისევ კვირაში ერთხელ).
-- აბრუნებს { state: 'ok'|'invalid'|'expired', name, paused, paused_until, email_freq }.
create function public.manage_by_token(p_token text, p_action text default 'status', p_until date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.pub_tokens; p public.publishers; today date := (now() at time zone 'Asia/Tbilisi')::date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '{"state": "invalid"}'; end if;
  if p_action is null or p_action not in ('status', 'pause', 'resume', 'unsubscribe', 'subscribe') then raise exception 'bad action'; end if;
  if p_action = 'pause' and p_until is not null and (p_until <= today or p_until > today + 366) then raise exception 'bad date'; end if;
  select * into k from public.pub_tokens t where t.hash = public.pub_token_hash(p_token) and t.kind = 'manage';
  if not found then return '{"state": "invalid"}'; end if;
  if k.expires_at <= now() then return '{"state": "expired"}'; end if;
  select * into p from public.publishers x where x.id = k.publisher_id and x.status = 'approved' for update;
  if not found then return '{"state": "invalid"}'; end if;
  if p_action = 'pause' then
    update public.publishers set paused = true, paused_until = p_until, updated_at = now() where id = p.id;
  elsif p_action = 'resume' then
    -- გამოწერაგაუქმებული მეილით მიმღები გაგრძელებისას ისევ კვირაში ერთხელ იღებს მეილს (სხვა არხი არ აქვს).
    update public.publishers set paused = false, paused_until = null, updated_at = now(),
           email_freq = case when p.delivery = 'email' or p.owner_id is null then
                               case when p.email_freq = 'never' then 'weekly' else p.email_freq end
                             else p.email_freq end
     where id = p.id;
    perform public.pitch_fanout(null, p.id, true);
  elsif p_action = 'unsubscribe' then
    update public.publishers set email_freq = 'never', updated_at = now(),
           paused = case when p.delivery = 'email' or p.owner_id is null then true else p.paused end,
           paused_until = case when p.delivery = 'email' or p.owner_id is null then null else p.paused_until end
     where id = p.id;
  elsif p_action = 'subscribe' then
    update public.publishers set email_freq = 'weekly', updated_at = now() where id = p.id;
  end if;
  if p_action <> 'status' then
    insert into public.mod_log (actor_id, action, detail)
    values (null, case p_action when 'pause' then 'publisher_pause' when 'resume' then 'publisher_resume'
                                when 'unsubscribe' then 'publisher_unsubscribe' else 'publisher_subscribe' end,
            jsonb_build_object('publisher', p.slug, 'name', p.name, 'by', 'email'));
  end if;
  select * into p from public.publishers x where x.id = k.publisher_id;
  return jsonb_build_object('state', 'ok', 'name', p.name, 'paused', p.paused, 'paused_until', p.paused_until, 'email_freq', p.email_freq);
end $$;
revoke execute on function public.manage_by_token(text, text, date) from public;
grant execute on function public.manage_by_token(text, text, date) to anon, authenticated;

-- ── დეველოპერი ────────────────────────────────────────────────────────────
-- თამაშები, რომლებზეც წევრს pitch-ის გაგზავნა შეუძლია (დადასტურებული სტუდიის თამაშები), ჟანრით და პლატფორმით
-- გამომცემლის სიტყვებით და ცოცხალი pitch-ით, თუ აქვს. ცარიელი genres/platforms = კატალოგში ჯერ არ ჩანს: pitch ვერ გაიგზავნება.
create function public.my_pitchable_games()
returns table (game_slug text, studio_slug text, genres text[], platforms text[], pitch_id uuid, pitch_status text)
language sql stable security definer set search_path = '' as $$
  select g.slug, public.game_studio(g.slug), m.genres, m.platforms, x.id, x.status
    from (select distinct unnest(s.games) as slug from public.my_studios() s where s.status = 'approved') g
    cross join lateral public.pub_game_meta(g.slug) m
    left join public.pitches x on x.game_slug = g.slug and x.status <> 'withdrawn'
   order by g.slug
$$;
revoke execute on function public.my_pitchable_games() from public, anon;
grant execute on function public.my_pitchable_games() to authenticated;

-- „ვის მიუვა“: გამომცემლები, რომლებსაც ეს თამაში ამ სტადიით ახლა ემთხვევა (გაგზავნამდეც მუშაობს).
-- დემო გამომცემელიც ჩანს (is_demo), მაგრამ will_receive = false: ნამდვილ pitch-ს დემო არასდროს იღებს.
-- already_sent: ეს თამაში მასთან უკვე მივიდა (ერთხელ, სამუდამოდ), ამიტომ მეორედ აღარ მიუვა.
-- გამოძახება: თამაშის დეველოპერი ან გუნდი (ადმინი).
create function public.pitch_matches(p_game text, p_stage text, p_needs text[] default '{}')
returns table (publisher_id uuid, slug text, name text, country text, is_demo boolean, delivery text,
               genre_hits text[], platform_hits text[], offer_hits text[], already_sent boolean, will_receive boolean)
language plpgsql stable security definer set search_path = '' as $$
declare gg text[]; gp text[];
begin
  if p_game is null or not (public.my_rank() >= 2 or public.owns_game(p_game)) then raise exception 'forbidden'; end if;
  if p_stage is null or not (p_stage = any (public.pub_stages())) then raise exception 'bad pitch'; end if;
  select m.genres, m.platforms into gg, gp from public.pub_game_meta(p_game) m;
  return query
  select p.id, p.slug, p.name, p.country, p.is_demo, p.delivery,
         array(select v from unnest(p.genres) v where v = any (gg)),
         array(select v from unnest(p.platforms) v where v = any (gp)),
         array(select v from unnest(p.offers) v where v = any (coalesce(p_needs, '{}'::text[]))),
         exists (select 1 from public.pitch_deliveries d where d.game_slug = p_game and d.publisher_id = p.id),
         not p.is_demo and not exists (select 1 from public.pitch_deliveries d where d.game_slug = p_game and d.publisher_id = p.id)
    from public.publishers p
   where public.pub_accepting(p) and public.pub_fits(p.genres, p.platforms, p.stages, gg, gp, p_stage)
   order by p.is_demo, lower(p.name), p.id;
end $$;
revoke execute on function public.pitch_matches(text, text, text[]) from public, anon;
grant execute on function public.pitch_matches(text, text, text[]) to authenticated;

-- pitch-ის გაგზავნა განსახილველად (ან დაბრუნებულის/განსახილველის შესწორება: იგივე ჩანაწერი ისევ 'pending' ხდება).
-- p_stage: pub_stages; p_needs: pub_offers (1–7); p_deck: '<წევრის id>/<uuid>.pdf' კალათაში pitch-decks (ან null);
-- p_trailer: https (სავალდებულო); p_build: https ან ''; deck ან build ერთი მაინც; p_note: 600 სიმბოლომდე.
-- აბრუნებს pitch-ის id-ს. შეცდომები: forbidden, bad pitch, bad deck, game meta unknown, pitch exists, too many pitches.
create function public.submit_pitch(p_game text, p_stage text, p_needs text[], p_deck text, p_trailer text, p_build text, p_note text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_needs text[]; tr text := btrim(coalesce(p_trailer, '')); bu text := btrim(coalesce(p_build, ''));
        txt text := btrim(replace(coalesce(p_note, ''), E'\r\n', E'\n')); deck text := nullif(btrim(coalesce(p_deck, '')), '');
        gg text[]; gp text[]; old public.pitches; pid uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_game is null or not public.owns_game(p_game) then raise exception 'forbidden'; end if;
  if p_stage is null or not (p_stage = any (public.pub_stages())) then raise exception 'bad pitch'; end if;
  begin
    v_needs := public.pub_codes(to_jsonb(p_needs), public.pub_offers(), 7);
  exception when raise_exception then raise exception 'bad pitch';
  end;
  -- ერთდროული გაგზავნები რიგში: ჯერ წევრი (დღის ლიმიტი), მერე თამაში (ერთი ცოცხალი pitch).
  perform pg_advisory_xact_lock(hashtextextended('submit_pitch:user:' || me::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('submit_pitch:game:' || p_game, 0));
  if tr !~ '^https://[^[:space:]<>"''\\]+$' or char_length(tr) not between 12 and 300
     or (bu <> '' and (bu !~ '^https://[^[:space:]<>"''\\]+$' or char_length(bu) not between 12 and 300))
     or char_length(txt) > 600 or replace(txt, E'\n', '') ~ '[[:cntrl:]]' then
    raise exception 'bad pitch';
  end if;
  select * into old from public.pitches x where x.game_slug = p_game and x.status <> 'withdrawn' for update;
  if deck is not null and deck is distinct from old.deck_path and (
       deck !~ ('^' || me::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'pitch-decks' and o.name = deck and o.owner_id = me::text)) then
    raise exception 'bad deck';
  end if;
  if deck is null and bu = '' then raise exception 'deck or build required'; end if;
  select m.genres, m.platforms into gg, gp from public.pub_game_meta(p_game) m;
  if cardinality(gg) = 0 or cardinality(gp) = 0 then raise exception 'game meta unknown'; end if;
  if old.id is not null then
    if old.status in ('live', 'paused') then raise exception 'pitch exists'; end if;
    update public.pitches
       set user_id = me, studio_slug = public.game_studio(p_game), genres = gg, platforms = gp, stage = p_stage, needs = v_needs,
           deck_path = deck, trailer_url = tr, build_url = bu, note = txt, status = 'pending', staff_note = '', updated_at = now()
     where id = old.id;
    return old.id;
  end if;
  if (select count(*) from public.pitches x where x.user_id = me and x.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'too many pitches';
  end if;
  insert into public.pitches (user_id, game_slug, studio_slug, genres, platforms, stage, needs, deck_path, trailer_url, build_url, note)
  values (me, p_game, public.game_studio(p_game), gg, gp, p_stage, v_needs, deck, tr, bu, txt)
  returning id into pid;
  return pid;
exception when unique_violation then
  raise exception 'pitch exists';
end $$;
revoke execute on function public.submit_pitch(text, text, text[], text, text, text, text) from public, anon;
grant execute on function public.submit_pitch(text, text, text[], text, text, text, text) to authenticated;

-- წევრის pitch-ები: ყველა, რაც მის თამაშებზეა (თანაგუნდელის გაგზავნილიც); ამოღებული ბოლო 90 დღის.
-- sent/seen/interested/more_info/declined: მიწოდებების რაოდენობა (ამოღებულის გარეშე).
create function public.my_pitches()
returns table (id uuid, game_slug text, studio_slug text, stage text, needs text[], deck_path text, trailer_url text, build_url text,
               note text, status text, staff_note text, created_at timestamptz, updated_at timestamptz, reviewed_at timestamptz,
               mine boolean, sent integer, seen integer, interested integer, more_info integer, declined integer)
language sql stable security definer set search_path = '' as $$
  select x.id, x.game_slug, x.studio_slug, x.stage, x.needs, x.deck_path, x.trailer_url, x.build_url, x.note, x.status, x.staff_note,
         x.created_at, x.updated_at, x.reviewed_at, x.user_id = auth.uid(),
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id and d.revoked_at is null)::integer,
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id and d.revoked_at is null and d.seen_at is not null)::integer,
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id and d.revoked_at is null and d.status = 'interested')::integer,
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id and d.revoked_at is null and d.status = 'more_info')::integer,
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id and d.revoked_at is null and d.status = 'declined')::integer
    from public.pitches x
   where auth.uid() is not null and public.owns_game(x.game_slug)
     and (x.status <> 'withdrawn' or x.updated_at > now() - interval '90 days')
   order by (x.status <> 'withdrawn') desc, x.updated_at desc
$$;
revoke execute on function public.my_pitches() from public, anon;
grant execute on function public.my_pitches() to authenticated;

-- ვის გაეგზავნა და რა უპასუხეს. საკონტაქტო (მეილი, ტელეფონი) ჩანს მხოლოდ „მაინტერესებს“-ის შემდეგ და მხოლოდ
-- თამაშის დეველოპერს (დადასტურებული სტუდიის წევრს). seen: გამომცემელმა გახსნა.
create function public.my_pitch_replies(p_pitch uuid)
returns table (delivery_id uuid, publisher_slug text, publisher_name text, country text, site text, status text, reason text, note text,
               seen boolean, created_at timestamptz, answered_at timestamptz, contact_email text, contact_phone text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.pitches x where x.id = p_pitch and public.owns_game(x.game_slug)) then raise exception 'forbidden'; end if;
  return query
  select d.id, p.slug, p.name, p.country, p.site, d.status, d.reason, d.note, d.seen_at is not null, d.created_at, d.answered_at,
         case when d.status = 'interested' then p.contact_email end,
         case when d.status = 'interested' then nullif(p.contact_phone, '') end
    from public.pitch_deliveries d join public.publishers p on p.id = d.publisher_id
   where d.pitch_id = p_pitch and d.revoked_at is null
   order by (d.status = 'interested') desc, d.answered_at desc nulls last, d.created_at desc, lower(p.name);
end $$;
revoke execute on function public.my_pitch_replies(uuid) from public, anon;
grant execute on function public.my_pitch_replies(uuid) to authenticated;

-- შეჩერება (ახალ გამომცემლებთან აღარ მიდის; უკვე გაგზავნილი რჩება და პასუხი შეიძლება) და გაგრძელება.
create function public.pause_pitch(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.pitches x where x.id = p_id and public.owns_game(x.game_slug)) then raise exception 'forbidden'; end if;
  update public.pitches set status = 'paused', updated_at = now() where id = p_id and status = 'live';
  if not found then raise exception 'bad state'; end if;
end $$;
revoke execute on function public.pause_pitch(uuid) from public, anon;
grant execute on function public.pause_pitch(uuid) to authenticated;

-- აბრუნებს, რამდენ ახალ გამომცემელთან წავიდა გაგრძელებისას.
create function public.resume_pitch(p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.pitches x where x.id = p_id and public.owns_game(x.game_slug)) then raise exception 'forbidden'; end if;
  update public.pitches set status = 'live', updated_at = now() where id = p_id and status = 'paused';
  if not found then raise exception 'bad state'; end if;
  return public.pitch_fanout(p_id, null, true);
end $$;
revoke execute on function public.resume_pitch(uuid) from public, anon;
grant execute on function public.resume_pitch(uuid) to authenticated;

-- ამოღება: pitch უქმდება; ყველა მიწოდება ამოღებულია (გამომცემელი მასალას ვეღარ ხედავს, მეილის ბმულები აღარ მუშაობს).
-- „ერთხელ, სამუდამოდ“ რჩება: ამ თამაშის ახალი pitch იმავე გამომცემლებთან აღარ მივა.
create function public.withdraw_pitch(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.pitches;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into x from public.pitches y where y.id = p_id for update;
  if not found or not public.owns_game(x.game_slug) then raise exception 'forbidden'; end if;
  if x.status = 'withdrawn' then raise exception 'bad state'; end if;
  update public.pitches set status = 'withdrawn', updated_at = now() where id = p_id;
  update public.pitch_deliveries set revoked_at = now() where pitch_id = p_id and revoked_at is null;
  delete from public.pub_tokens t where t.delivery_id in (select d.id from public.pitch_deliveries d where d.pitch_id = p_id);
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'pitch_withdraw', x.user_id, jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'by', 'dev'));
end $$;
revoke execute on function public.withdraw_pitch(uuid) from public, anon;
grant execute on function public.withdraw_pitch(uuid) to authenticated;

-- ── გუნდი: რიგი ───────────────────────────────────────────────────────────
-- გამომცემლის განაცხადები და ყველა ჩანაწერი (პირადი ველებით). ჯერ განსახილველი (ძველიდან), მერე სხვები ანბანით.
create function public.staff_publishers()
returns table (id uuid, slug text, name text, country text, city text, site text, contact_email text, contact_phone text, about text,
               delivery text, owner_id uuid, owner_username text, applicant_username text, status text, reason text,
               paused boolean, paused_until date, accepting boolean, genres text[], platforms text[], stages text[], offers text[],
               budget text, pitch_wants text, response_days smallint, games_published smallint, lang text, email_freq text,
               is_demo boolean, created_at timestamptz, updated_at timestamptz, decided_at timestamptz, deliveries integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select p.id, p.slug, p.name, p.country, p.city, p.site, p.contact_email, p.contact_phone, p.about, p.delivery, p.owner_id,
         o.username, a.username, p.status, p.reason, p.paused, p.paused_until, public.pub_accepting(p),
         p.genres, p.platforms, p.stages, p.offers, p.budget, p.pitch_wants, p.response_days, p.games_published, p.lang, p.email_freq,
         p.is_demo, p.created_at, p.updated_at, p.decided_at,
         (select count(*) from public.pitch_deliveries d where d.publisher_id = p.id)::integer
    from public.publishers p
    left join public.profiles o on o.id = p.owner_id
    left join public.profiles a on a.id = p.applicant_id
   where p.status in ('pending', 'approved', 'paused') or p.decided_at > now() - interval '30 days'
   order by (p.status = 'pending') desc, case when p.status = 'pending' then p.created_at end, lower(p.name);
end $$;
revoke execute on function public.staff_publishers() from public, anon;
grant execute on function public.staff_publishers() to authenticated;

-- verdict: 'approved' (განსახილველზე ან შეჩერებულზე), 'rejected' (განსახილველზე), 'paused' (დამტკიცებულის შეჩერება:
-- კატალოგიდან ქრება და აღარაფერს იღებს). უარსა და შეჩერებას მიზეზი სჭირდება. საკუთარ განაცხადს ვერავინ წყვეტს.
-- დამტკიცებისას დამთხვეული ცოცხალი pitch-ები მაშინვე მიდის.
create function public.decide_publisher(p_id uuid, p_verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare p public.publishers; why text := btrim(coalesce(p_reason, ''));
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_verdict is null or p_verdict not in ('approved', 'rejected', 'paused') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if p_verdict <> 'approved' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into p from public.publishers x where x.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if p.applicant_id = auth.uid() or p.owner_id = auth.uid() then raise exception 'not yourself'; end if;
  if (p_verdict = 'approved' and p.status not in ('pending', 'paused')) or (p_verdict = 'rejected' and p.status <> 'pending')
     or (p_verdict = 'paused' and p.status <> 'approved') then
    raise exception 'already decided';
  end if;
  update public.publishers set status = p_verdict, reason = case when p_verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = p_id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'publisher_' || case p_verdict when 'approved' then 'approve' when 'rejected' then 'reject' else 'suspend' end,
          coalesce(p.owner_id, p.applicant_id),
          jsonb_build_object('publisher', p.slug, 'name', p.name) || case when p_verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end);
  if p_verdict = 'approved' then perform public.pitch_fanout(null, p_id, true); end if;
end $$;
revoke execute on function public.decide_publisher(uuid, text, text) from public, anon;
grant execute on function public.decide_publisher(uuid, text, text) to authenticated;

-- გუნდის შესწორება (ნებისმიერი ველი, სახელიც, ქვეყანაც და მეილიც; მისამართი და სახეობა არ იცვლება). ჟურნალში იწერება.
-- საკუთარ (მფლობელი ან განმცხადებელი) ჩანაწერს ვერავინ ასწორებს. მეილი უკვე სხვას აქვს: 'email in use'.
create function public.staff_edit_publisher(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.publishers; c jsonb; fields text[];
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad publisher'; end if;
  select * into old from public.publishers x where x.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if old.owner_id = auth.uid() or old.applicant_id = auth.uid() then raise exception 'not yourself'; end if;
  -- გამოწერაგაუქმებული მეილით მიმღები (email_freq = 'never') გუნდს მაინც უნდა შეეძლოს შეასწოროს: შემოწმებისას
  -- 'never' დროებით 'weekly'-ით იცვლება და მერე ბრუნდება. ახლად დაყენებული 'never' ჩვეულებრივ მოწმდება.
  if old.email_freq = 'never' and coalesce(p ->> 'email_freq', 'never') = 'never' then
    c := public.pub_clean(to_jsonb(old) || (p - 'delivery' - 'owner_id') || '{"email_freq": "weekly"}') || '{"email_freq": "never"}';
  else
    c := public.pub_clean(to_jsonb(old) || (p - 'delivery' - 'owner_id'));
  end if;
  select coalesce(array_agg(k order by k), '{}') into fields from jsonb_object_keys(c) k where (to_jsonb(old) -> k) is distinct from (c -> k);
  if cardinality(fields) = 0 then return; end if;
  update public.publishers
     set name = c ->> 'name', country = c ->> 'country', city = c ->> 'city', site = c ->> 'site', contact_email = c ->> 'contact_email',
         contact_phone = c ->> 'contact_phone', about = c ->> 'about', genres = array(select jsonb_array_elements_text(c -> 'genres')),
         platforms = array(select jsonb_array_elements_text(c -> 'platforms')), stages = array(select jsonb_array_elements_text(c -> 'stages')),
         offers = array(select jsonb_array_elements_text(c -> 'offers')), budget = c ->> 'budget', pitch_wants = c ->> 'pitch_wants',
         response_days = (c ->> 'response_days')::smallint, games_published = (c ->> 'games_published')::smallint,
         lang = c ->> 'lang', email_freq = c ->> 'email_freq', updated_at = now()
   where id = p_id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'publisher_edit', old.owner_id, jsonb_build_object('publisher', old.slug, 'name', c ->> 'name', 'fields', to_jsonb(fields), 'by', 'staff'));
  if old.status = 'approved' then perform public.pitch_fanout(null, p_id, true); end if;
exception when unique_violation then
  raise exception 'email in use';
end $$;
revoke execute on function public.staff_edit_publisher(uuid, jsonb) from public, anon;
grant execute on function public.staff_edit_publisher(uuid, jsonb) to authenticated;

-- pitch-ები გუნდისთვის: განსახილველი (ძველიდან) და ბოლო 30 დღეში გადაწყვეტილი. matches: ვის ემთხვევა ახლა
-- [{ id, slug, name, is_demo, delivery, excluded, already_sent }] — დემო ჩანს, მაგრამ მასთან არაფერი მიდის.
create function public.staff_pitches()
returns table (id uuid, user_id uuid, username text, display_name text, game_slug text, studio_slug text, genres text[], platforms text[],
               stage text, needs text[], deck_path text, trailer_url text, build_url text, note text, status text, staff_note text,
               excluded uuid[], created_at timestamptz, updated_at timestamptz, reviewed_at timestamptz, matches jsonb, deliveries integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select x.id, x.user_id, u.username, u.display_name, x.game_slug, x.studio_slug, x.genres, x.platforms, x.stage, x.needs, x.deck_path,
         x.trailer_url, x.build_url, x.note, x.status, x.staff_note, x.excluded, x.created_at, x.updated_at, x.reviewed_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.name, 'is_demo', p.is_demo, 'delivery', p.delivery,
                                   'excluded', p.id = any (x.excluded),
                                   'already_sent', exists (select 1 from public.pitch_deliveries d where d.game_slug = x.game_slug and d.publisher_id = p.id))
                   order by p.is_demo, lower(p.name))
                     from public.publishers p
                    where public.pub_accepting(p)
                      and public.pub_fits(p.genres, p.platforms, p.stages, x.genres, x.platforms, x.stage)), '[]'::jsonb),
         (select count(*) from public.pitch_deliveries d where d.pitch_id = x.id)::integer
    from public.pitches x left join public.profiles u on u.id = x.user_id
   where x.status = 'pending' or x.reviewed_at > now() - interval '30 days'
   order by (x.status = 'pending') desc, case when x.status = 'pending' then x.updated_at end, x.reviewed_at desc
   limit 100;
end $$;
revoke execute on function public.staff_pitches() from public, anon;
grant execute on function public.staff_pitches() to authenticated;

-- verdict: 'approved' (იგზავნება ყველასთან, ვისაც ემთხვევა, p_exclude-ის გარდა) ან 'returned' (უბრუნდება დეველოპერს
-- შენიშვნით; შენიშვნა სავალდებულოა). საკუთარს ვერავინ წყვეტს. აბრუნებს, რამდენ გამომცემელთან წავიდა.
create function public.decide_pitch(p_id uuid, p_verdict text, p_note text default '', p_exclude uuid[] default '{}') returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.pitches; txt text := btrim(coalesce(p_note, '')); n integer := 0;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_verdict is null or p_verdict not in ('approved', 'returned') or char_length(txt) > 600 then raise exception 'bad decision'; end if;
  if p_verdict = 'returned' and char_length(txt) < 3 then raise exception 'reason required'; end if;
  if cardinality(coalesce(p_exclude, '{}'::uuid[])) > 200 then raise exception 'bad decision'; end if;
  select * into x from public.pitches y where y.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  -- საკუთარ სტუდიის თამაშს ვერავინ წყვეტს (ავტორი ან სტუდიის დადასტურებული წევრი).
  if x.user_id = auth.uid() or public.owns_game(x.game_slug) then raise exception 'not yourself'; end if;
  if x.status <> 'pending' then raise exception 'already decided'; end if;
  if p_verdict = 'approved' then
    update public.pitches set status = 'live', staff_note = txt, excluded = coalesce(p_exclude, '{}'::uuid[]),
           reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = p_id;
    n := public.pitch_fanout(p_id, null, false);
    insert into public.notifications (user_id, kind, data)
    select x.user_id, 'pitch_approved', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'count', n) where x.user_id is not null;
  else
    update public.pitches set status = 'returned', staff_note = txt, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = p_id;
    insert into public.notifications (user_id, kind, data)
    select x.user_id, 'pitch_returned', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'note', txt) where x.user_id is not null;
  end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when p_verdict = 'approved' then 'pitch_approve' else 'pitch_return' end, x.user_id,
          jsonb_build_object('pitch', x.id, 'game', x.game_slug)
          || case when p_verdict = 'approved' then jsonb_build_object('count', n, 'excluded', cardinality(coalesce(p_exclude, '{}'::uuid[])))
                  else jsonb_build_object('reason', txt) end);
  return n;
end $$;
revoke execute on function public.decide_pitch(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.decide_pitch(uuid, text, text, uuid[]) to authenticated;

-- ── შეტყობინებები ─────────────────────────────────────────────────────────
-- ბოლო შეტყობინებები (ახლიდან ძველისკენ). data-ს ფორმა kind-ზეა დამოკიდებული (იხ. src/lib/publishers.js → noticeText).
create function public.my_notifications(p_limit integer default 30)
returns table (id bigint, kind text, data jsonb, created_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, n.data, n.created_at, n.read_at
    from public.notifications n
   where auth.uid() is not null and n.user_id = auth.uid()
   order by n.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke execute on function public.my_notifications(integer) from public, anon;
grant execute on function public.my_notifications(integer) to authenticated;

create function public.unread_notifications() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.notifications n where auth.uid() is not null and n.user_id = auth.uid() and n.read_at is null
$$;
revoke execute on function public.unread_notifications() from public, anon;
grant execute on function public.unread_notifications() to authenticated;

-- წაკითხულად მონიშვნა: p_ids = რომლები (null = ყველა). აბრუნებს, რამდენი მოინიშნა.
create function public.mark_notifications_read(p_ids bigint[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

-- ── სკრიპტი (მხოლოდ სერვერის გასაღებით, service_role) ──────────────────────
-- ახალი დამთხვევები ყველა ცოცხალ pitch-ზე (მაგ. გამომცემლის პაუზის თარიღი გავიდა). ყოველ გაშვებაზე ერთხელ.
-- იქვე იშლება ვადაგასული მეილის ბმულების გასაღებები.
create function public.publisher_sweep() returns integer
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.pub_tokens where expires_at <= now();
  return public.pitch_fanout(null, null, true);
end $$;
revoke execute on function public.publisher_sweep() from public, anon, authenticated;
grant execute on function public.publisher_sweep() to service_role;

-- ვის რა მეილი ეკუთვნის: დამტკიცებული, არა-დემო გამომცემელი, რომელსაც მეილი არ გამოურთავს და აქვს ჯერ გაუგზავნელი
-- (და ჯერ უპასუხო) მიწოდება. weekly = ბოლო მეილიდან 6,5 დღის შემდეგ; each = ყოველ გაშვებაზე (დღეში ერთხელ მაქსიმუმ).
-- ახალი მართვის გასაღები ძველებს შლის: მოქმედებს მხოლოდ ბოლო მეილის „დააპაუზე“ / „გააუქმე გამოწერა“.
-- p_issue = true: თითო მიწოდებაზე ახალი პასუხის გასაღები (30 დღე) და ერთი მართვის გასაღები (180 დღე); ბრუნდება მხოლოდ აქ.
-- p_issue = false: იგივე სია გასაღებების გარეშე და ბაზის შეცვლის გარეშე (როცა მეილი არ იგზავნება).
-- items: [{ delivery, game, studio, genres, platforms, stage, needs, trailer, build, note, deck, token }]
create function public.digest_due(p_issue boolean default true)
returns table (publisher_id uuid, name text, email text, lang text, delivery text, has_owner boolean, manage_token text, items jsonb)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare r public.publishers; d record; tok text; list jsonb;
begin
  for r in
    select p.* from public.publishers p
     where p.status = 'approved' and not p.is_demo and p.email_freq <> 'never'
       and (p.last_digest_at is null or p.last_digest_at < now() - case when p.email_freq = 'each' then interval '20 hours' else interval '6 days 12 hours' end)
       and exists (select 1 from public.pitch_deliveries y join public.pitches x on x.id = y.pitch_id
                    where y.publisher_id = p.id and y.emailed_at is null and y.revoked_at is null and y.status = 'sent'
                      and x.status in ('live', 'paused'))
     order by p.created_at
  loop
    list := '[]';
    for d in
      select y.id as did, x.game_slug, x.studio_slug, x.genres, x.platforms, x.stage, x.needs, x.trailer_url, x.build_url, x.note, x.deck_path
        from public.pitch_deliveries y join public.pitches x on x.id = y.pitch_id
       where y.publisher_id = r.id and y.emailed_at is null and y.revoked_at is null and y.status = 'sent' and x.status in ('live', 'paused')
       order by y.created_at
       limit 20
    loop
      tok := null;
      if p_issue then
        tok := public.pub_new_token();
        insert into public.pub_tokens (hash, kind, delivery_id, publisher_id, expires_at)
        values (public.pub_token_hash(tok), 'answer', d.did, r.id, now() + interval '30 days');
      end if;
      list := list || jsonb_build_array(jsonb_build_object('delivery', d.did, 'game', d.game_slug, 'studio', d.studio_slug,
        'genres', to_jsonb(d.genres), 'platforms', to_jsonb(d.platforms), 'stage', d.stage, 'needs', to_jsonb(d.needs),
        'trailer', d.trailer_url, 'build', d.build_url, 'note', d.note, 'deck', d.deck_path, 'token', tok));
    end loop;
    tok := null;
    if p_issue then
      tok := public.pub_new_token();
      delete from public.pub_tokens t where t.publisher_id = r.id and t.kind = 'manage';
      insert into public.pub_tokens (hash, kind, publisher_id, expires_at) values (public.pub_token_hash(tok), 'manage', r.id, now() + interval '180 days');
    end if;
    publisher_id := r.id; name := r.name; email := r.contact_email; lang := r.lang; delivery := r.delivery;
    has_owner := r.owner_id is not null; manage_token := tok; items := list;
    return next;
  end loop;
end $$;
revoke execute on function public.digest_due(boolean) from public, anon, authenticated;
grant execute on function public.digest_due(boolean) to service_role;

-- მეილი გაიგზავნა: მიწოდებები მოინიშნება და გამომცემლის შემდეგი კვირის ათვლა იწყება.
create function public.digest_mark(p_publisher uuid, p_deliveries uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.pitch_deliveries set emailed_at = now()
   where publisher_id = p_publisher and id = any (coalesce(p_deliveries, '{}'::uuid[])) and emailed_at is null;
  get diagnostics n = row_count;
  update public.publishers set last_digest_at = now() where id = p_publisher;
  return n;
end $$;
revoke execute on function public.digest_mark(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.digest_mark(uuid, uuid[]) to service_role;

-- სკრიპტმა მეილი ვერ ააწყო (მაგ. მისამართი უვარგისია): ახლახან გაცემული, გაუგზავნელი მიწოდებების პასუხის გასაღებები
-- იშლება და გამომცემლის ათვლა იწყება, რომ ყოველ გაშვებაზე ახალი გასაღებები არ გაიცეს. მიწოდებები გაუგზავნელად რჩება.
create function public.digest_drop(p_publisher uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.pub_tokens t
   using public.pitch_deliveries d
   where t.delivery_id = d.id and d.publisher_id = p_publisher and d.emailed_at is null and t.kind = 'answer';
  get diagnostics n = row_count;
  update public.publishers set last_digest_at = now() where id = p_publisher;
  return n;
end $$;
revoke execute on function public.digest_drop(uuid) from public, anon, authenticated;
grant execute on function public.digest_drop(uuid) to service_role;

-- დეველოპერის შეტყობინებები მეილისთვის: ჯერ დაუმუშავებელი, ბოლო 14 დღის, მისამართით.
create function public.digest_notifications()
returns table (id bigint, email text, kind text, data jsonb, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, u.email::text, n.kind, n.data, n.created_at
    from public.notifications n join auth.users u on u.id = n.user_id
   where n.email_state is null and n.created_at > now() - interval '14 days' and u.email is not null
     and n.kind in ('pitch_approved', 'pitch_sent', 'pitch_returned', 'pitch_answer')
   order by n.id
   limit 500
$$;
revoke execute on function public.digest_notifications() from public, anon, authenticated;
grant execute on function public.digest_notifications() to service_role;

-- p_state: 'sent' (გაიგზავნა) ან 'skipped' (გასაღებების გარეშე გაშვება: მეილი აღარ გაიგზავნება, საიტზე რჩება).
create function public.digest_notifications_mark(p_ids bigint[], p_state text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_state is null or p_state not in ('sent', 'skipped') then raise exception 'bad state'; end if;
  update public.notifications set email_state = p_state, emailed_at = case when p_state = 'sent' then now() end
   where id = any (coalesce(p_ids, '{}'::bigint[])) and email_state is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.digest_notifications_mark(bigint[], text) from public, anon, authenticated;
grant execute on function public.digest_notifications_mark(bigint[], text) to service_role;

-- ── pitch deck-ის კალათა ──────────────────────────────────────────────────
-- პირადი (public = false), 10 MB, მხოლოდ PDF. ბმული ყოველთვის დროებითია (signed URL).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pitch-decks', 'pitch-decks', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- ატვირთვა: მხოლოდ დადასტურებულ დეველოპერს, საკუთარ საქაღალდეში შემთხვევითი სახელით, დღეში მაქსიმუმ 10 ფაილი.
create function public.can_put_deck(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ ('^' || auth.uid()::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$') then false
    when not exists (select 1 from public.studio_claims c where c.user_id = auth.uid() and c.status = 'approved') then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'pitch-decks' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 10
  end
$$;
revoke execute on function public.can_put_deck(text) from public, anon;
grant execute on function public.can_put_deck(text) to authenticated;

-- წაკითხვა: გუნდი (ადმინი), ამტვირთავი, თამაშის სტუდიის დადასტურებული წევრები (ფაილი ამ თამაშის pitch-შია)
-- და ანგარიშით მიმღები გამომცემელი, ვისთანაც ეს pitch მივიდა და არ არის ამოღებული.
-- მეილით მიმღებს ფაილის დროებით ბმულს სკრიპტი უქმნის სერვერის გასაღებით.
create function public.can_read_deck(obj text, owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 2
      or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false))
      or (auth.uid() is not null and exists (select 1 from public.pitches x where x.deck_path = obj and public.owns_game(x.game_slug)))
      or (auth.uid() is not null and exists (
            select 1 from public.pitches x
              join public.pitch_deliveries d on d.pitch_id = x.id
              join public.publishers p on p.id = d.publisher_id
             where x.deck_path = obj and x.status in ('live', 'paused') and d.revoked_at is null
               and p.owner_id = auth.uid() and p.status = 'approved'))
$$;
revoke execute on function public.can_read_deck(text, text) from public, anon;
grant execute on function public.can_read_deck(text, text) to authenticated;

-- წაშლა: გუნდი ნებისმიერს; ამტვირთავი საკუთარს, თუ ის ცოცხალ (ამოუღებელ) pitch-ში არ არის.
create function public.can_drop_deck(obj text, owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 2
      or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false)
          and not exists (select 1 from public.pitches x where x.deck_path = obj and x.status <> 'withdrawn'))
$$;
revoke execute on function public.can_drop_deck(text, text) from public, anon;
grant execute on function public.can_drop_deck(text, text) to authenticated;

create policy "pitch decks: developer uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'pitch-decks' and public.can_put_deck(name));
create policy "pitch decks: readers" on storage.objects for select to authenticated
  using (bucket_id = 'pitch-decks' and public.can_read_deck(name, owner_id));
create policy "pitch decks: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'pitch-decks' and public.can_drop_deck(name, owner_id));

-- ── დემო გამომცემლები ─────────────────────────────────────────────────────
-- ექვსი გამოგონილი გამომცემელი დავალებიდან (ყველა იწყება „Demo“-თი). ქვეყნები, კრიტერიუმები და ციფრები დაფებიდანაა.
-- საიტები და მეილები .example დომენზეა (არარსებული). „ანგარიშით“ დემოს ნამდვილი მფლობელი არ ჰყავს.
-- დემო ნამდვილ pitch-ს და მეილს არასდროს იღებს (pitch_fanout და digest_due მას გამორიცხავს).
-- როცა ნამდვილი გამომცემლები დაემატება, დემოს გუნდი აჩერებს: decide_publisher(id, 'paused', 'დემო ჩანაწერი').
insert into public.publishers (slug, name, country, city, site, contact_email, about, delivery, status, paused, paused_until,
                               genres, platforms, stages, offers, budget, pitch_wants, response_days, games_published, lang, is_demo, decided_at)
values
  ('demo-mtsvane-kva-games', 'Demo Mtsvane Kva Games', 'GE', 'Tbilisi', 'https://mtsvane-kva.example', 'hello@mtsvane-kva.example',
   'დემო აღწერა: თბილისელი გამომცემელი. ვეძებთ მშვიდ თავსატეხებს და ნარატიულ თამაშებს; ვეხმარებით მარკეტინგით, ლოკალიზაციით და ფესტივალებით.',
   'account', 'approved', false, null, array['Casual', 'Puzzle', 'Narrative'], array['pc', 'mobile'], array['demo', 'nearly_done'],
   array['marketing', 'localization', 'festivals'], '', 'დემოს ბმული და მოკლე ვიდეო გეიმპლეიდან.', 5, 12, 'ka', true, now()),
  ('demo-rkinis-kari', 'Demo Rkinis Kari', 'GE', 'Batumi', 'https://rkinis-kari.example', 'pitch@rkinis-kari.example',
   'დემო აღწერა: ბათუმელი გამომცემელი. მცირე გრანტები და QA ადრეულ ეტაპზე მყოფი action და horror თამაშებისთვის.',
   'email', 'approved', false, null, array['Action', 'Horror'], array['pc'], array['prototype', 'demo'],
   array['funding', 'qa'], '₾5 000-მდე', 'პროტოტიპიც გამოდგება, თუ მთავარი მექანიკა ჩანს.', 3, 3, 'ka', true, now()),
  ('demo-quietfox-publishing', 'Demo Quietfox Publishing', 'PL', '', 'https://quietfox.example', 'pitches@quietfox.example',
   'Demo description: we look for small, distinctive PC and console games from Europe and the Caucasus. We love strategy and simulation; we help with funding, marketing and console ports.',
   'account', 'approved', false, null, array['Indie', 'Simulation', 'Strategy'], array['pc', 'console'], array['demo', 'vertical_slice'],
   array['funding', 'marketing', 'porting'], '$20k–$150k', 'ტრეილერი სავალდებულოა; pitch deck 10 სლაიდამდე.', 7, 24, 'en', true, now()),
  ('demo-pixelharbor', 'Demo Pixelharbor', 'NL', '', 'https://pixelharbor.example', 'games@pixelharbor.example',
   'Demo description: marketing-first publisher for roguelikes and platformers: Steam page, wishlists and creator outreach.',
   'email', 'approved', false, null, array['Action', 'Platformer', 'Roguelike'], array['pc'], array['demo', 'nearly_done'],
   array['marketing'], '', 'A playable demo and a Steam page draft.', 10, 17, 'en', true, now()),
  ('demo-saturn-lane-interactive', 'Demo Saturn Lane Interactive', 'US', '', 'https://saturn-lane.example', 'submissions@saturn-lane.example',
   'Demo description: full-service publisher for story-driven RPGs and adventures on PC and console.',
   'account', 'approved', true, date '2027-02-01', array['Adventure', 'RPG'], array['pc', 'console'], array['vertical_slice'],
   array['funding', 'marketing', 'porting'], '', 'A vertical slice build and a production plan.', 14, 40, 'en', true, now()),
  ('demo-orbit-pear-mobile', 'Demo Orbit Pear Mobile', 'TR', '', 'https://orbit-pear.example', 'hello@orbit-pear.example',
   'Demo description: mobile publisher for casual and hyper-casual games: user acquisition, monetization and soft launch.',
   'email', 'approved', false, null, array['Casual', 'Puzzle', 'Hyper-casual'], array['mobile'], array['prototype', 'demo'],
   array['marketing', 'user_acquisition'], '', 'A short gameplay video and early retention numbers, if you have them.', 4, 31, 'en', true, now());
