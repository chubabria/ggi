-- GGI — 028: ფოტოების ავტომატური ფილტრი (OpenAI Moderation).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 026-ის შემდეგ (027-ზე არ არის დამოკიდებული).
-- გაშვების მერე ფილტრი გამორთულია და არაფერი იცვლება. ირთვება მაშინ, როცა ფუნქცია check-media დადებულია, OPENAI_API_KEY
-- ჩაწერილია და საიტის ახალი ვერსია გამოქვეყნებულია:  update public.media_filter set enabled = true;
-- გამორთვა (თუ OpenAI დიდხანს არ მუშაობს):          update public.media_filter set enabled = false;
--   ჩართულ ფილტრზე პოსტს და კომენტარს მხოლოდ შემოწმებული ფაილი ებმება. შემოწმებას აკეთებს supabase/functions/check-media.
--   ერთხელ შემოწმებული სახელი მეორედ ვერ აიტვირთება: სუფთა ფოტოს სხვით ვერავინ ჩაანაცვლებს.

create table public.media_filter (one boolean primary key default true check (one), enabled boolean not null default false);
insert into public.media_filter default values;

create table public.media_checks (
  bucket text not null check (bucket in ('post-media', 'comment-media')),
  name text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  verdict text not null default 'pending' check (verdict in ('pending', 'ok', 'blocked')),
  tries integer not null default 1,
  scores jsonb,
  created_at timestamptz not null default now(),
  primary key (bucket, name)
);
create index media_checks_user_idx on public.media_checks (user_id, created_at desc);
alter table public.media_filter enable row level security;
alter table public.media_checks enable row level security;
revoke all on public.media_filter, public.media_checks from anon, authenticated;

-- წევრი იწყებს საკუთარი ფაილის შემოწმებას → 'check' (საჭიროა), 'ok' ან 'blocked' (უკვე შემოწმდა).
-- ერთ ფაილზე მაქსიმუმ 5 ცდა, დღეში მაქსიმუმ 100 ფაილი: OpenAI-ის ლიმიტი ერთმა წევრმა რომ არ ამოწუროს.
create function public.begin_media_check(p_bucket text, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.media_checks;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into c from public.media_checks m where m.bucket = p_bucket and m.name = p_name and m.user_id = me for update;
  if found and c.verdict <> 'pending' then return c.verdict; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = p_name and o.owner_id = me::text
                   and o.bucket_id in ('post-media', 'comment-media')) then
    raise exception 'no file';
  end if;
  if c.name is not null then
    if c.tries >= 5 then raise exception 'not checked'; end if;
    update public.media_checks m set tries = m.tries + 1 where m.bucket = p_bucket and m.name = p_name;
    return 'check';
  end if;
  if (select count(*) from public.media_checks m where m.user_id = me and m.created_at > now() - interval '24 hours') >= 100 then
    raise exception 'not checked';
  end if;
  insert into public.media_checks (bucket, name, user_id) values (p_bucket, p_name, me);
  return 'check';
end $$;
revoke execute on function public.begin_media_check(text, text) from public, anon;
grant execute on function public.begin_media_check(text, text) to authenticated;

-- შედეგს მხოლოდ სერვერული ფუნქცია წერს (service_role).
create function public.finish_media_check(p_bucket text, p_name text, p_verdict text, p_scores jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_verdict is null or p_verdict not in ('ok', 'blocked') then raise exception 'bad request'; end if;
  update public.media_checks m set verdict = p_verdict, scores = p_scores
   where m.bucket = p_bucket and m.name = p_name and m.verdict = 'pending';
  if not found then raise exception 'not found'; end if;
end $$;
revoke execute on function public.finish_media_check(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.finish_media_check(text, text, text, jsonb) to service_role;

create function public.require_checked(p_bucket text, p_name text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select f.enabled from public.media_filter f)
     and not exists (select 1 from public.media_checks m where m.bucket = p_bucket and m.name = p_name and m.verdict = 'ok') then
    raise exception 'not checked';
  end if;
end $$;
revoke execute on function public.require_checked(text, text) from public, anon, authenticated;

-- ── არსებული ფუნქციები: ემატება მხოლოდ შემოწმების მოთხოვნა ──────────────────────
create or replace function public.can_put_comment_media(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$' then false
    when exists (select 1 from public.media_checks m where m.bucket = 'comment-media' and m.name = obj) then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'comment-media' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 60
  end
$$;

create or replace function public.can_put_post_media(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|webp)$' then false
    when exists (select 1 from public.media_checks m where m.bucket = 'post-media' and m.name = obj) then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'post-media' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 30
  end
$$;

create or replace function public.check_post_media(p_media text[], p_keep text[]) returns void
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
    perform public.require_checked('post-media', f);
  end loop;
end $$;

create or replace function public.insert_comment(p_post uuid, p_event uuid, p_body text, p_parent uuid, p_media text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cid uuid;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
  med text := nullif(btrim(coalesce(p_media, ''), E' \n\r\t'), '');
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(bod) > 2000 or (char_length(bod) < 2 and (med is null or bod <> '')) then raise exception 'bad comment'; end if;
  if (p_post is null) = (p_event is null) or not public.comment_place_open(p_post, p_event) then raise exception 'not found'; end if;
  if p_parent is not null and not exists (
       select 1 from public.post_comments x
        where x.id = p_parent and x.status = 'published'
          and x.post_id is not distinct from p_post and x.event_id is not distinct from p_event) then
    raise exception 'not found';
  end if;
  if med is not null then
    if med !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$'
       or exists (select 1 from public.post_comments x where x.media = med) then
      raise exception 'bad media';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'comment-media' and o.name = med and o.owner_id = me::text) then
      raise exception 'no file';
    end if;
    perform public.require_checked('comment-media', med);
  end if;
  if (select count(*) from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.post_comments (post_id, event_id, parent_id, user_id, body, media)
  values (p_post, p_event, p_parent, me, bod, med) returning id into cid;
  return cid;
end $$;
