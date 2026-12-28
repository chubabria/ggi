-- GGI — 026: ფოტოები პოსტში.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 025-ის შემდეგ, საიტის ახალ ვერსიამდე
-- (ძველი გვერდი ამის შემდეგაც მუშაობს: ახალი არგუმენტები სავალდებულო არ არის).
--   ერთ პოსტს მაქსიმუმ 4 ფოტო (JPG ან WebP). ბრაუზერი ფოტოს ატვირთვამდე ამცირებს (src/lib/media.js, shrinkPhoto);
--   კალათა 1 MB-ზე დიდ ფაილს არ იღებს, ამიტომ შეუმცირებელი ფოტო აქ ვერ მოხვდება. დღეში მაქსიმუმ 30 ფაილი.
--   სახელი შემთხვევითია (<შემთხვევითი ნომერი>.<გაფართოება>); ვისია ფაილი, Storage თვითონ ინახავს (owner_id).
--   პირველი ფოტო ლენტის ბარათზეც ჩანს.
--   წესების დამრღვევ ფოტოებს გუნდი ხსნის: ჯერ ფაილები იშლება, მერე პოსტზე რჩება მიზეზი.
-- რიცხვები იგივეა, რაც src/lib/media.js-ში (PHOTO_LIMITS).

alter table public.posts add column media text[] not null default '{}';
alter table public.posts add column media_removed text;
alter table public.posts add constraint posts_media_check check (
  cardinality(media) <= 4 and array_position(media, null) is null
  and array_to_string(media, ',') ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|webp)(,|$))*$');
alter table public.posts add constraint posts_media_removed_check
  check (media_removed is null or (media = '{}' and char_length(media_removed) between 3 and 300));

-- ── კალათა და მისი წესები ──────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', true, 1048576, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create function public.can_put_post_media(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|webp)$' then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'post-media' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 30
  end
$$;
revoke execute on function public.can_put_post_media(text) from public, anon;
grant execute on function public.can_put_post_media(text) to authenticated;

-- წაშლის წესი იგივეა, რაც კომენტარის სურათზე (011): ამტვირთავი საკუთარს, გუნდი ნებისმიერს.
create policy "post media: member uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and public.can_put_post_media(name));
create policy "post media: cleanup reads" on storage.objects for select to authenticated
  using (bucket_id = 'post-media' and public.can_drop_comment_media(owner_id));
create policy "post media: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and public.can_drop_comment_media(owner_id));

-- წევრის საკუთარი ფაილების სია: ანგარიშის წაშლამდე გვერდი მათ კალათიდან შლის.
create function public.my_post_media() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where auth.uid() is not null and o.bucket_id = 'post-media' and o.owner_id = auth.uid()::text
   order by o.created_at
$$;
revoke execute on function public.my_post_media() from public, anon;
grant execute on function public.my_post_media() to authenticated;

-- ფოტოების სიის შემოწმება დაწერამდე. p_keep = რაც ამ პოსტზე უკვე იყო: ის თავიდან აღარ მოწმდება.
-- ახალი ფაილი ამ წევრის ატვირთული უნდა იყოს და მის სხვა პოსტზე არ ეწეროს.
create function public.check_post_media(p_media text[], p_keep text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare f text;
begin
  if cardinality(p_media) > 4 or (select count(distinct x) from unnest(p_media) x) <> cardinality(p_media) then
    raise exception 'bad media';
  end if;
  foreach f in array p_media loop
    continue when f = any (p_keep);
    if f !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|webp)$'
       or exists (select 1 from public.posts p where p.user_id = auth.uid() and f = any (p.media)) then
      raise exception 'bad media';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'post-media' and o.name = f and o.owner_id = auth.uid()::text) then
      raise exception 'no file';
    end if;
  end loop;
end $$;
revoke execute on function public.check_post_media(text[], text[]) from public, anon, authenticated;

-- ── დაწერა და შესწორება ────────────────────────────────────────────────────
drop function public.create_post(text, text, text, text);
create function public.create_post(p_kind text, p_title text, p_body text, p_game text default null, p_media text[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pid uuid;
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
  gam text := nullif(btrim(coalesce(p_game, '')), '');
  med text[] := coalesce(p_media, '{}');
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
  perform public.check_post_media(med, '{}');
  insert into public.posts (user_id, kind, title, body, game_slug, media) values (me, p_kind, ttl, bod, gam, med) returning id into pid;
  return pid;
end $$;
revoke execute on function public.create_post(text, text, text, text, text[]) from public, anon;
grant execute on function public.create_post(text, text, text, text, text[]) to authenticated;

-- p_media = null: ფოტოები უცვლელი რჩება. მოხსნილ ფაილს კალათიდან გვერდი შლის.
drop function public.edit_post(uuid, text, text, text, text);
create function public.edit_post(pid uuid, p_kind text, p_title text, p_body text, p_game text default null, p_media text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old public.posts;
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
  gam text := nullif(btrim(coalesce(p_game, '')), '');
  med text[];
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_kind is null or p_kind not in ('talk', 'question', 'devlog', 'team')
     or char_length(ttl) not between 5 and 120 or ttl ~ '[[:cntrl:]]'
     or char_length(bod) not between 30 and 8000
     or (gam is not null and gam !~ '^[a-z0-9-]{1,80}$') then
    raise exception 'bad post';
  end if;
  select * into old from public.posts p where p.id = pid and p.user_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  med := coalesce(p_media, old.media);
  perform public.check_post_media(med, old.media);
  update public.posts set kind = p_kind, title = ttl, body = bod, game_slug = gam, media = med, edited_at = now(),
                          media_removed = case when med = '{}' then old.media_removed end
   where id = pid;
end $$;
revoke execute on function public.edit_post(uuid, text, text, text, text, text[]) from public, anon;
grant execute on function public.edit_post(uuid, text, text, text, text, text[]) to authenticated;

-- ── სიები: ლენტას ემატება cover (პირველი ფოტო), პოსტს media და media_removed ─────
drop function public.post_feed(text, text, text, timestamptz, integer);
create function public.post_feed(p_kind text default null, p_game text default null, p_author text default null,
                                 p_before timestamptz default null, p_limit integer default 20)
returns table (id uuid, kind text, title text, excerpt text, game_slug text, username text, display_name text,
               created_at timestamptz, edited boolean, comments integer, likes integer, liked boolean, cover text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.kind, p.title, left(p.body, 300), p.game_slug, u.username, u.display_name,
         p.created_at, p.edited_at is not null,
         (select count(*) from public.post_comments c where c.post_id = p.id and c.status = 'published')::integer,
         (select count(*) from public.post_likes l where l.post_id = p.id)::integer,
         exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         p.media[1]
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

drop function public.post_get(uuid);
create function public.post_get(pid uuid)
returns table (id uuid, kind text, title text, body text, game_slug text, username text, display_name text,
               created_at timestamptz, edited_at timestamptz, status text, hidden_reason text,
               comments integer, likes integer, liked boolean, mine boolean, flagged boolean, media text[], media_removed text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.kind, p.title, p.body, p.game_slug, u.username, u.display_name,
         p.created_at, p.edited_at, p.status, p.hidden_reason,
         (select count(*) from public.post_comments c where c.post_id = p.id and c.status = 'published')::integer,
         (select count(*) from public.post_likes l where l.post_id = p.id)::integer,
         exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         p.user_id = auth.uid() is true,
         exists (select 1 from public.content_flags f where f.post_id = p.id and f.user_id = auth.uid()),
         p.media, p.media_removed
    from public.posts p join public.profiles u on u.id = p.user_id
   where p.id = pid and public.post_visible(p.status, p.user_id)
$$;
revoke execute on function public.post_get(uuid) from public;
grant execute on function public.post_get(uuid) to anon, authenticated;

-- ── გუნდი ხსნის ფოტოებს ───────────────────────────────────────────────────
-- ჯერ ფაილები უნდა წაიშალოს კალათიდან (გვერდი ამას Storage-ით აკეთებს); მერე პოსტზე რჩება მიზეზი. ტექსტი რჩება.
create function public.remove_post_media(pid uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.posts;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select * into p from public.posts x where x.id = pid and x.media <> '{}' for update;
  if not found then raise exception 'not found'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'post-media' and o.name = any (p.media)) then
    raise exception 'file not removed';
  end if;
  update public.posts set media = '{}', media_removed = why where id = pid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'post_media_remove', p.user_id, jsonb_build_object('post', pid, 'title', p.title, 'reason', why));
end $$;
revoke execute on function public.remove_post_media(uuid, text) from public, anon;
grant execute on function public.remove_post_media(uuid, text) to authenticated;
