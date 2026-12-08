-- GGI — ბაზის სქემა, ეტაპი 1.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ცარიელ პროექტზე ერთხელ ეშვება.

-- ── პროფილები ─────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text check (char_length(display_name) <= 40),
  bio text check (char_length(bio) <= 300),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- ახალი ანგარიშისთვის პროფილი თავისით იქმნება.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 40)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
create policy "profiles: everyone reads" on public.profiles for select using (true);
create policy "profiles: owner updates" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- მომხმარებელი ცვლის მხოლოდ ამ სვეტებს. is_admin-ს ვერ შეცვლის.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, display_name, bio) on public.profiles to authenticated;

-- ── რევიუები ──────────────────────────────────────────────────────────────
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  game_slug text not null check (game_slug ~ '^[a-z0-9-]{1,80}$'),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 30 and 4000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_slug, user_id)
);
create index reviews_game_idx on public.reviews (game_slug);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

alter table public.reviews enable row level security;
create policy "reviews: published are public" on public.reviews for select
  using (status = 'published' or user_id = auth.uid());
create policy "reviews: author inserts" on public.reviews for insert
  with check (user_id = auth.uid() and status = 'published');
create policy "reviews: author updates" on public.reviews for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reviews: author deletes" on public.reviews for delete
  using (user_id = auth.uid());

-- ავტორი ცვლის მხოლოდ შეფასებას და ტექსტს. status-ს (დამალვა) მხოლოდ ადმინი ცვლის პანელიდან.
revoke insert, update on public.reviews from anon, authenticated;
grant insert (game_slug, rating, body) on public.reviews to authenticated;
grant update (rating, body) on public.reviews to authenticated;

-- ── „სასარგებლოა“ ─────────────────────────────────────────────────────────
create table public.review_votes (
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

alter table public.review_votes enable row level security;
create policy "votes: everyone reads" on public.review_votes for select using (true);
-- საკუთარ რევიუს ვერ შეაფასებ.
create policy "votes: member votes on others" on public.review_votes for insert
  with check (
    user_id = auth.uid()
    and not exists (select 1 from public.reviews r where r.id = review_id and r.user_id = auth.uid())
  );
create policy "votes: member removes own" on public.review_votes for delete
  using (user_id = auth.uid());
revoke update on public.review_votes from anon, authenticated;
revoke insert, delete on public.review_votes from anon;

-- ── ხელით დარიცხული ქულები და ბეჯები (ამატებს ადმინი Supabase-ის პანელიდან) ──
create table public.point_awards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  points integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.point_awards enable row level security;
create policy "awards: everyone reads" on public.point_awards for select using (true);
revoke insert, update, delete on public.point_awards from anon, authenticated;

create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge text not null,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge)
);
alter table public.user_badges enable row level security;
create policy "badges: everyone reads" on public.user_badges for select using (true);
revoke insert, update, delete on public.user_badges from anon, authenticated;

-- პირველ რევიუზე ბეჯი თავისით ირიცხება.
create function public.award_first_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_badges (user_id, badge) values (new.user_id, 'first_review')
  on conflict do nothing;
  return new;
end $$;
create trigger reviews_first_badge after insert on public.reviews
  for each row execute function public.award_first_review();

-- ── ხედები ────────────────────────────────────────────────────────────────
-- ქულები: 5 რევიუზე, 3 ყოველ „სასარგებლოზე“, პლუს ხელით დარიცხული.
-- ფორმულა იგივეა, რაც src/lib/levels.js-ში. დამალული რევიუ არ ითვლება.
create view public.profile_stats with (security_invoker = true) as
select
  p.id, p.username, p.display_name, p.bio, p.created_at,
  s.reviews, s.helpful,
  (5 * s.reviews + 3 * s.helpful + s.awarded)::integer as points
from public.profiles p
cross join lateral (
  select
    (select count(*) from public.reviews r where r.user_id = p.id and r.status = 'published') as reviews,
    (select count(*) from public.review_votes v
       join public.reviews r on r.id = v.review_id
      where r.user_id = p.id and r.status = 'published') as helpful,
    (select coalesce(sum(a.points), 0) from public.point_awards a where a.user_id = p.id) as awarded
) s;

create view public.review_feed with (security_invoker = true) as
select
  r.id, r.game_slug, r.user_id, r.rating, r.body, r.created_at, r.updated_at,
  p.username, p.display_name,
  (select count(*) from public.review_votes v where v.review_id = r.id)::integer as helpful
from public.reviews r
join public.profiles p on p.id = r.user_id
where r.status = 'published';

grant select on public.profile_stats, public.review_feed to anon, authenticated;

-- ── ანგარიშის წაშლა ───────────────────────────────────────────────────────
-- შლის მომხმარებელს; პროფილი, რევიუები და შეფასებები კასკადით იშლება.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ── სტუდიის სიახლეების გამოწერა ───────────────────────────────────────────
-- წევრი იწერს სტუდიას; როცა სტუდიაზე ახალი თამაში, ვაკანსია ან ვიდეო ჩნდება, მეილი მისდის
-- (scripts/notify-subscribers.mjs). სია პირადია: ვინ რას იწერს, მხოლოდ თვითონ ხედავს.
create table public.studio_follows (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  studio_slug text not null check (studio_slug ~ '^[a-z0-9-]{1,80}$'),
  -- მეილში ჩასმული გაუქმების ბმულის გასაღები: გაუქმებას შესვლა არ სჭირდება.
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  primary key (user_id, studio_slug)
);
create index studio_follows_studio_idx on public.studio_follows (studio_slug);

-- ერთი წევრი მაქსიმუმ 200 სტუდიას იწერს (ცხრილის გავსებისგან დაცვა).
create function public.limit_studio_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.studio_follows f where f.user_id = new.user_id) >= 200 then
    raise exception 'too many subscriptions';
  end if;
  return new;
end $$;
create trigger studio_follows_limit before insert on public.studio_follows
  for each row execute function public.limit_studio_follows();

alter table public.studio_follows enable row level security;
create policy "follows: owner reads" on public.studio_follows for select
  using (user_id = auth.uid());
create policy "follows: owner subscribes" on public.studio_follows for insert
  with check (user_id = auth.uid());
create policy "follows: owner unsubscribes" on public.studio_follows for delete
  using (user_id = auth.uid());
revoke all on public.studio_follows from anon, authenticated;
grant select, delete on public.studio_follows to authenticated;
grant insert (studio_slug) on public.studio_follows to authenticated;

-- გაუქმება მეილის ბმულიდან, შესვლის გარეშე: ვინც გასაღები იცის, მხოლოდ იმ ერთ გამოწერას აუქმებს.
create function public.unsubscribe(t uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.studio_follows where token = t;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.unsubscribe(uuid) from public;
grant execute on function public.unsubscribe(uuid) to anon, authenticated;

-- მისამართების სია მეილის გამგზავნი სკრიპტისთვის. მხოლოდ სერვერის გასაღებით (service_role);
-- საიტიდან და წევრის სახელით არ იხსნება.
create function public.studio_subscribers() returns table (studio_slug text, email text, token uuid)
language sql stable security definer set search_path = '' as $$
  select f.studio_slug, u.email::text, f.token
  from public.studio_follows f
  join auth.users u on u.id = f.user_id
  where u.email is not null
$$;
revoke execute on function public.studio_subscribers() from public, anon, authenticated;
grant execute on function public.studio_subscribers() to service_role;
