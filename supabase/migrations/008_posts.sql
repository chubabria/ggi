-- GGI — 008: პოსტები და კომენტარები. წევრების თავისუფალი ნაწერი: განხილვა, კითხვა, დევლოგი, „ვეძებ გუნდს“.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 007-ის შემდეგ.
-- პოსტი მაშინვე ქვეყნდება (წინასწარი მოდერაცია არ არის). წევრი აგზავნის შეტყობინებას („შეატყობინე“),
-- გუნდი მალავს მიზეზით და აბრუნებს; ყველაფერი ჟურნალში იწერება. ავტორი საკუთარს ასწორებს და შლის.
-- ქულა: პოსტის გამოქვეყნებაზე არაფერი; ავტორს 1 ქულა ყოველ „მომწონს“-ზე, ერთ პოსტზე მაქსიმუმ 20.
-- რიცხვები იგივეა, რაც src/lib/levels.js-ში (POINTS.like, POINTS.likeCap) და src/lib/posts.js-ში (LIMITS).
-- ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('talk', 'question', 'devlog', 'team')),
  title text not null check (char_length(title) between 5 and 120 and title !~ '[[:cntrl:]]'),
  body text not null check (char_length(body) between 30 and 8000),
  -- თამაში კატალოგიდან, თუ პოსტი კონკრეტულ თამაშზეა.
  game_slug text check (game_slug is null or game_slug ~ '^[a-z0-9-]{1,80}$'),
  status text not null default 'published' check (status in ('published', 'hidden')),
  hidden_reason text,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index posts_feed_idx on public.posts (created_at desc) where status = 'published';
create index posts_user_idx on public.posts (user_id, created_at desc);
create index posts_game_idx on public.posts (game_slug, created_at desc) where game_slug is not null;

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 2 and 2000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  hidden_reason text,
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);
create index post_comments_user_idx on public.post_comments (user_id, created_at desc);

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_likes_user_idx on public.post_likes (user_id);

-- „შეატყობინე“: წევრი ეუბნება გუნდს, რომ პოსტი ან კომენტარი წესებს არღვევს. ერთ რამეზე ერთი წევრი ერთხელ.
create table public.content_flags (
  id bigint generated always as identity primary key,
  post_id uuid references public.posts (id) on delete cascade,
  comment_id uuid references public.post_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 300),
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (comment_id is null))
);
create unique index content_flags_post_once on public.content_flags (post_id, user_id) where post_id is not null;
create unique index content_flags_comment_once on public.content_flags (comment_id, user_id) where comment_id is not null;
create index content_flags_user_idx on public.content_flags (user_id, created_at desc);

alter table public.posts enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.content_flags enable row level security;
revoke all on public.posts, public.post_comments, public.post_likes, public.content_flags from anon, authenticated;

-- ხედავს თუ არა მიმდინარე მომხმარებელი ამ პოსტს: გამოქვეყნებულს ყველა, დამალულს ავტორი და გუნდი.
create function public.post_visible(st text, author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select st = 'published' or author = auth.uid() or public.my_rank() >= 1
$$;
revoke execute on function public.post_visible(text, uuid) from public, anon, authenticated;

-- ── წევრი: პოსტი ──────────────────────────────────────────────────────────
-- დღეში (ბოლო 24 საათში) მაქსიმუმ 5 პოსტი.
create function public.create_post(p_kind text, p_title text, p_body text, p_game text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pid uuid;
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
  gam text := nullif(btrim(coalesce(p_game, '')), '');
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_kind is null or p_kind not in ('talk', 'question', 'devlog', 'team')
     or char_length(ttl) not between 5 and 120 or ttl ~ '[[:cntrl:]]'
     or char_length(bod) not between 30 and 8000
     or (gam is not null and gam !~ '^[a-z0-9-]{1,80}$') then
    raise exception 'bad post';
  end if;
  if (select count(*) from public.posts p where p.user_id = me and p.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'too many posts';
  end if;
  insert into public.posts (user_id, kind, title, body, game_slug) values (me, p_kind, ttl, bod, gam) returning id into pid;
  return pid;
end $$;
revoke execute on function public.create_post(text, text, text, text) from public, anon;
grant execute on function public.create_post(text, text, text, text) to authenticated;

-- ავტორი ასწორებს საკუთარს. დამალული პოსტი შესწორებით არ ბრუნდება: სტატუსს მხოლოდ გუნდი ცვლის.
create function public.edit_post(pid uuid, p_kind text, p_title text, p_body text, p_game text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
  gam text := nullif(btrim(coalesce(p_game, '')), '');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_kind is null or p_kind not in ('talk', 'question', 'devlog', 'team')
     or char_length(ttl) not between 5 and 120 or ttl ~ '[[:cntrl:]]'
     or char_length(bod) not between 30 and 8000
     or (gam is not null and gam !~ '^[a-z0-9-]{1,80}$') then
    raise exception 'bad post';
  end if;
  update public.posts set kind = p_kind, title = ttl, body = bod, game_slug = gam, edited_at = now()
   where id = pid and user_id = auth.uid();
  if not found then raise exception 'not found'; end if;
end $$;
revoke execute on function public.edit_post(uuid, text, text, text, text) from public, anon;
grant execute on function public.edit_post(uuid, text, text, text, text) to authenticated;

-- ავტორი შლის საკუთარს; კომენტარები და მოწონებები მასთან ერთად იშლება.
create function public.delete_post(pid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.posts p where p.id = pid and p.user_id = auth.uid();
  return found;
end $$;
revoke execute on function public.delete_post(uuid) from public, anon;
grant execute on function public.delete_post(uuid) to authenticated;

-- ── წევრი: კომენტარი ──────────────────────────────────────────────────────
-- მხოლოდ გამოქვეყნებულ პოსტზე. დღეში მაქსიმუმ 50.
create function public.add_comment(pid uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cid uuid;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(bod) not between 2 and 2000 then raise exception 'bad comment'; end if;
  if not exists (select 1 from public.posts p where p.id = pid and p.status = 'published') then raise exception 'not found'; end if;
  if (select count(*) from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.post_comments (post_id, user_id, body) values (pid, me, bod) returning id into cid;
  return cid;
end $$;
revoke execute on function public.add_comment(uuid, text) from public, anon;
grant execute on function public.add_comment(uuid, text) to authenticated;

create function public.delete_comment(cid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.post_comments c where c.id = cid and c.user_id = auth.uid();
  return found;
end $$;
revoke execute on function public.delete_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid) to authenticated;

-- ── წევრი: „მომწონს“ ──────────────────────────────────────────────────────
-- საკუთარ პოსტს ვერ მოიწონებ. აბრუნებს მოწონებების ახალ რაოდენობას.
create function public.like_post(pid uuid, p_on boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); author uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_on is null then raise exception 'bad like'; end if;
  select p.user_id into author from public.posts p where p.id = pid and p.status = 'published';
  if not found then raise exception 'not found'; end if;
  if author = me then raise exception 'not yourself'; end if;
  if p_on then
    insert into public.post_likes (post_id, user_id) values (pid, me) on conflict do nothing;
  else
    delete from public.post_likes l where l.post_id = pid and l.user_id = me;
  end if;
  return (select count(*) from public.post_likes l where l.post_id = pid)::integer;
end $$;
revoke execute on function public.like_post(uuid, boolean) from public, anon;
grant execute on function public.like_post(uuid, boolean) to authenticated;

-- ── წევრი: „შეატყობინე“ ───────────────────────────────────────────────────
-- აბრუნებს 'ok' ან 'already' (ეს უკვე შეატყობინე). საკუთარზე არ შეიძლება. დღეში მაქსიმუმ 20.
create function public.flag_content(p_post uuid, p_comment uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); author uuid; why text := btrim(coalesce(p_reason, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  if (p_post is null) = (p_comment is null) then raise exception 'bad flag'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  if p_post is not null then
    select p.user_id into author from public.posts p where p.id = p_post and p.status = 'published';
  else
    select c.user_id into author from public.post_comments c join public.posts p on p.id = c.post_id
     where c.id = p_comment and c.status = 'published' and p.status = 'published';
  end if;
  if not found then raise exception 'not found'; end if;
  if author = me then raise exception 'not yourself'; end if;
  if exists (select 1 from public.content_flags f where f.user_id = me
              and ((p_post is not null and f.post_id = p_post) or (p_comment is not null and f.comment_id = p_comment))) then
    return 'already';
  end if;
  if (select count(*) from public.content_flags f where f.user_id = me and f.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many flags';
  end if;
  insert into public.content_flags (post_id, comment_id, user_id, reason) values (p_post, p_comment, me, why);
  return 'ok';
end $$;
revoke execute on function public.flag_content(uuid, uuid, text) from public, anon;
grant execute on function public.flag_content(uuid, uuid, text) to authenticated;

-- ── გუნდი: დამალვა, დაბრუნება, შეტყობინებების დახურვა ─────────────────────
-- მოდერატორი და ზემოთ. დამალვას მიზეზი სჭირდება (ავტორი ხედავს). საკუთარ დამალულ ნაწერს ვერავინ აბრუნებს.
-- დამალვისას ამ ნაწერზე დაგროვილი შეტყობინებები იხურება.
create function public.moderate_post(pid uuid, hide boolean, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if hide is null then raise exception 'bad request'; end if;
  if hide and (reason is null or char_length(btrim(reason, E' \n\r\t')) not between 3 and 300) then raise exception 'reason required'; end if;
  select * into p from public.posts x where x.id = pid for update;
  if not found then raise exception 'not found'; end if;
  if not hide and p.user_id = auth.uid() then raise exception 'not yourself'; end if;
  update public.posts set status = case when hide then 'hidden' else 'published' end,
                          hidden_reason = case when hide then btrim(reason, E' \n\r\t') end
   where id = pid;
  if hide then delete from public.content_flags f where f.post_id = pid; end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when hide then 'post_hide' else 'post_restore' end, p.user_id,
          jsonb_build_object('post', pid, 'title', p.title) || case when hide then jsonb_build_object('reason', btrim(reason, E' \n\r\t')) else '{}'::jsonb end);
end $$;
revoke execute on function public.moderate_post(uuid, boolean, text) from public, anon;
grant execute on function public.moderate_post(uuid, boolean, text) to authenticated;

create function public.moderate_comment(cid uuid, hide boolean, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.post_comments;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if hide is null then raise exception 'bad request'; end if;
  if hide and (reason is null or char_length(btrim(reason, E' \n\r\t')) not between 3 and 300) then raise exception 'reason required'; end if;
  select * into c from public.post_comments x where x.id = cid for update;
  if not found then raise exception 'not found'; end if;
  if not hide and c.user_id = auth.uid() then raise exception 'not yourself'; end if;
  update public.post_comments set status = case when hide then 'hidden' else 'published' end,
                                  hidden_reason = case when hide then btrim(reason, E' \n\r\t') end
   where id = cid;
  if hide then delete from public.content_flags f where f.comment_id = cid; end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when hide then 'comment_hide' else 'comment_restore' end, c.user_id,
          jsonb_build_object('post', c.post_id, 'comment', cid) || case when hide then jsonb_build_object('reason', btrim(reason, E' \n\r\t')) else '{}'::jsonb end);
end $$;
revoke execute on function public.moderate_comment(uuid, boolean, text) from public, anon;
grant execute on function public.moderate_comment(uuid, boolean, text) to authenticated;

-- შეტყობინებები გადაიხედა და ნაწერი რჩება: შეტყობინებები იშლება.
create function public.dismiss_flags(p_post uuid, p_comment uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if (p_post is null) = (p_comment is null) then raise exception 'bad flag'; end if;
  delete from public.content_flags f
   where (p_post is not null and f.post_id = p_post) or (p_comment is not null and f.comment_id = p_comment);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not found'; end if;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'flags_dismiss', jsonb_strip_nulls(jsonb_build_object('post', p_post, 'comment', p_comment, 'count', n)));
  return n;
end $$;
revoke execute on function public.dismiss_flags(uuid, uuid) from public, anon;
grant execute on function public.dismiss_flags(uuid, uuid) to authenticated;

-- ── სიები ─────────────────────────────────────────────────────────────────
-- ლენტა: გამოქვეყნებული პოსტები, ახლიდან ძველისკენ. ფილტრები: კატეგორია, თამაში, ავტორი (username).
-- შემდეგი გვერდი: p_before = წინა გვერდის ბოლო პოსტის created_at. ერთ ჯერზე მაქსიმუმ 50.
create function public.post_feed(p_kind text default null, p_game text default null, p_author text default null,
                                 p_before timestamptz default null, p_limit integer default 20)
returns table (id uuid, kind text, title text, excerpt text, game_slug text, username text, display_name text,
               created_at timestamptz, edited boolean, comments integer, likes integer, liked boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.kind, p.title, left(p.body, 300), p.game_slug, u.username, u.display_name,
         p.created_at, p.edited_at is not null,
         (select count(*) from public.post_comments c where c.post_id = p.id and c.status = 'published')::integer,
         (select count(*) from public.post_likes l where l.post_id = p.id)::integer,
         exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid())
    from public.posts p join public.profiles u on u.id = p.user_id
   where p.status = 'published'
     and (p_kind is null or p.kind = p_kind)
     and (p_game is null or p.game_slug = p_game)
     and (p_author is null or u.username = p_author)
     and (p_before is null or p.created_at < p_before)
   order by p.created_at desc, p.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;
revoke execute on function public.post_feed(text, text, text, timestamptz, integer) from public;
grant execute on function public.post_feed(text, text, text, timestamptz, integer) to anon, authenticated;

-- ერთი პოსტი სრული ტექსტით. დამალულს ხედავს მხოლოდ ავტორი და გუნდი (მიზეზთან ერთად).
-- mine: ჩემი პოსტია; flagged: უკვე შევატყობინე.
create function public.post_get(pid uuid)
returns table (id uuid, kind text, title text, body text, game_slug text, username text, display_name text,
               created_at timestamptz, edited_at timestamptz, status text, hidden_reason text,
               comments integer, likes integer, liked boolean, mine boolean, flagged boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.kind, p.title, p.body, p.game_slug, u.username, u.display_name,
         p.created_at, p.edited_at, p.status, p.hidden_reason,
         (select count(*) from public.post_comments c where c.post_id = p.id and c.status = 'published')::integer,
         (select count(*) from public.post_likes l where l.post_id = p.id)::integer,
         exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         p.user_id = auth.uid() is true,
         exists (select 1 from public.content_flags f where f.post_id = p.id and f.user_id = auth.uid())
    from public.posts p join public.profiles u on u.id = p.user_id
   where p.id = pid and public.post_visible(p.status, p.user_id)
$$;
revoke execute on function public.post_get(uuid) from public;
grant execute on function public.post_get(uuid) to anon, authenticated;

-- პოსტის კომენტარები, ძველიდან ახლისკენ (მაქსიმუმ 500). დამალულ კომენტარს ხედავს ავტორი და გუნდი.
create function public.comment_list(pid uuid)
returns table (id uuid, body text, username text, display_name text, created_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.body, u.username, u.display_name, c.created_at, c.status, c.hidden_reason,
         c.user_id = auth.uid() is true,
         exists (select 1 from public.content_flags f where f.comment_id = c.id and f.user_id = auth.uid())
    from public.post_comments c
    join public.posts p on p.id = c.post_id
    join public.profiles u on u.id = c.user_id
   where c.post_id = pid
     and public.post_visible(p.status, p.user_id)
     and (c.status = 'published' or c.user_id = auth.uid() or public.my_rank() >= 1)
   order by c.created_at, c.id
   limit 500
$$;
revoke execute on function public.comment_list(uuid) from public;
grant execute on function public.comment_list(uuid) to anon, authenticated;

-- გუნდის რიგი: ნაწერები, რომლებზეც შეტყობინებაა, და დამალული ნაწერები (დასაბრუნებლად). მაქსიმუმ 100.
create function public.staff_content()
returns table (kind text, post_id uuid, comment_id uuid, title text, excerpt text, username text, display_name text,
               status text, hidden_reason text, flags integer, reasons text[], at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  return query
  select x.kind, x.post_id, x.comment_id, x.title, x.excerpt, u.username, u.display_name,
         x.status, x.hidden_reason, x.flags, x.reasons, x.at
    from (
      select 'post'::text as kind, p.id as post_id, null::uuid as comment_id, p.title, left(p.body, 300) as excerpt, p.user_id,
             p.status, p.hidden_reason, f.n as flags, f.reasons, coalesce(f.at, p.edited_at, p.created_at) as at
        from public.posts p
        left join lateral (select count(*)::integer as n, array_agg(g.reason order by g.created_at) as reasons, max(g.created_at) as at
                             from public.content_flags g where g.post_id = p.id) f on true
       where p.status = 'hidden' or f.n > 0
      union all
      select 'comment', c.post_id, c.id, p.title, left(c.body, 300), c.user_id,
             c.status, c.hidden_reason, f.n, f.reasons, coalesce(f.at, c.created_at)
        from public.post_comments c
        join public.posts p on p.id = c.post_id
        left join lateral (select count(*)::integer as n, array_agg(g.reason order by g.created_at) as reasons, max(g.created_at) as at
                             from public.content_flags g where g.comment_id = c.id) f on true
       where c.status = 'hidden' or f.n > 0
    ) x
    join public.profiles u on u.id = x.user_id
   order by (x.status = 'published') desc, x.at desc
   limit 100;
end $$;
revoke execute on function public.staff_content() from public, anon;
grant execute on function public.staff_content() to authenticated;

-- ── ქულების ჯამი ──────────────────────────────────────────────────────────
-- პროფილის ქულა (profile_stats ხედი ამ ფუნქციას იყენებს): ემატება 1 ყოველ „მომწონს“-ზე გამოქვეყნებულ პოსტზე,
-- ერთ პოსტზე მაქსიმუმ 20.
create or replace function public.private_points(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(a.points) from public.activity a where a.user_id = uid), 0)
        + 15 * (select count(*) from public.game_claims c where c.user_id = uid and c.status = 'approved')
        + 10 * (select count(*) from public.invites i where i.inviter = uid and public.active_since(i.invitee) is not null)
        + 15 * (select count(*) from public.playtest_reports t where t.user_id = uid and t.status = 'useful')
        + coalesce((select sum(least(x.n, 20)) from (
            select count(*) as n from public.post_likes l join public.posts p on p.id = l.post_id
             where p.user_id = uid and p.status = 'published' group by p.id) x), 0))::integer
$$;

-- ლიდერბორდი (004, 005, 007): იგივე, პლუს პოსტების მოწონებები. თვის სიაში ითვლება ამ თვეში მიღებული.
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
    union all
    select x.uid, sum(least(x.n, 20)) from (
      select p.user_id as uid, count(*) as n from public.post_likes l join public.posts p on p.id = l.post_id
       where p.status = 'published' and (s is null or l.created_at >= s) group by p.id, p.user_id) x
     group by x.uid
  ), tot as (
    select pts.uid, sum(pts.n)::integer as total from pts group by pts.uid having sum(pts.n) > 0
  )
  select (rank() over (order by t.total desc))::integer, p.id, p.username, p.display_name, t.total
    from tot t join public.profiles p on p.id = t.uid
   order by t.total desc, p.username;
end $$;
