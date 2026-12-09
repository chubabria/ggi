-- GGI — 011: სურათი და გიფი კომენტარში.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 010-ის შემდეგ.
-- წესები ერთნაირია პოსტის და ივენთის ქვეშ:
--   ერთ კომენტარს ერთი სურათი (JPG, PNG, WebP ან GIF, მაქსიმუმ 5 MB). ფაილს წევრი ტვირთავს Storage-ის კალათაში
--   comment-media შემთხვევითი სახელით (<შემთხვევითი ნომერი>.<გაფართოება>), დღეში მაქსიმუმ 60 ფაილს. სახელში წევრის
--   ნომერი არ წერია: ვისია ფაილი, Storage თვითონ ინახავს (owner_id) და საჯარო ბმულში არ ჩანს.
--   სურათიანი კომენტარი ტექსტის გარეშეც შეიძლება. ემოჯი ჩვეულებრივი ტექსტია და ბაზას არაფერი სჭირდება.
--   საკუთარ ფაილს წევრი ყოველთვის შლის (კომენტარის ან ანგარიშის წაშლისას გვერდი ამას თვითონ აკეთებს).
--   სურათს, რომელიც წესებს არღვევს, გუნდი ხსნის: ჯერ ფაილი იშლება, მერე კომენტარზე რჩება მიზეზი.
--   დამალულ ან წაშლილ კომენტარზე სურათი სხვებს არ უჩანს.
-- რიცხვები იგივეა, რაც src/lib/media.js-ში.

alter table public.post_comments add column media text;
alter table public.post_comments add column media_removed text;
alter table public.post_comments add constraint post_comments_media_check check (media is null
  or media ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$');
alter table public.post_comments add constraint post_comments_media_removed_check
  check (media_removed is null or (media is null and char_length(media_removed) between 3 and 300));
-- ერთი ფაილი ერთ კომენტარს ეკუთვნის.
create unique index post_comments_media_idx on public.post_comments (media) where media is not null;

-- სურათიან კომენტარს (ან კომენტარს, რომლის სურათიც გუნდმა მოხსნა) ტექსტი შეიძლება არ ჰქონდეს.
alter table public.post_comments drop constraint post_comments_body_check;
alter table public.post_comments add constraint post_comments_body_check check (
  (status = 'deleted' and body = '' and media is null and media_removed is null)
  or (status <> 'deleted' and char_length(body) <= 2000
      and (char_length(body) >= 2 or (body = '' and (media is not null or media_removed is not null)))));

-- ── კალათა და მისი წესები ──────────────────────────────────────────────────
-- საჯაროდ იკითხება; ზომასა და ტიპს Storage თვითონ ამოწმებს.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comment-media', 'comment-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- შეუძლია თუ არა შესულ წევრს ამ სახელით ატვირთვა: მხოლოდ შემთხვევითი სახელით, დღეში მაქსიმუმ 60 ფაილი.
create function public.can_put_comment_media(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$' then false
    else (select count(*) from storage.objects o
           where o.bucket_id = 'comment-media' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 60
  end
$$;
revoke execute on function public.can_put_comment_media(text) from public, anon;
grant execute on function public.can_put_comment_media(text) to authenticated;

-- ფაილის ნახვა სიაში და წაშლა: ამტვირთავი საკუთარს, გუნდი ნებისმიერს.
create function public.can_drop_comment_media(owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 1 or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false))
$$;
revoke execute on function public.can_drop_comment_media(text) from public, anon;
grant execute on function public.can_drop_comment_media(text) to authenticated;

create policy "comment media: member uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'comment-media' and public.can_put_comment_media(name));
create policy "comment media: cleanup reads" on storage.objects for select to authenticated
  using (bucket_id = 'comment-media' and public.can_drop_comment_media(owner_id));
create policy "comment media: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'comment-media' and public.can_drop_comment_media(owner_id));

-- წევრის საკუთარი ფაილების სია: ანგარიშის წაშლამდე გვერდი მათ კალათიდან შლის.
create function public.my_comment_media() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where auth.uid() is not null and o.bucket_id = 'comment-media' and o.owner_id = auth.uid()::text
   order by o.created_at
$$;
revoke execute on function public.my_comment_media() from public, anon;
grant execute on function public.my_comment_media() to authenticated;

-- ── დაწერა ────────────────────────────────────────────────────────────────
-- p_media = ატვირთული ფაილის სახელი კალათაში ან null. ფაილი ამ წევრის ატვირთული უნდა იყოს და სხვა კომენტარზე არ ეწეროს.
drop function public.add_comment(uuid, text, uuid);
drop function public.add_event_comment(uuid, text, uuid);
drop function public.insert_comment(uuid, uuid, text, uuid);

create function public.insert_comment(p_post uuid, p_event uuid, p_body text, p_parent uuid, p_media text) returns uuid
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
  end if;
  if (select count(*) from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.post_comments (post_id, event_id, parent_id, user_id, body, media)
  values (p_post, p_event, p_parent, me, bod, med) returning id into cid;
  return cid;
end $$;
revoke execute on function public.insert_comment(uuid, uuid, text, uuid, text) from public, anon, authenticated;

create function public.add_comment(pid uuid, p_body text, p_parent uuid default null, p_media text default null) returns uuid
language sql security definer set search_path = '' as $$
  select public.insert_comment(pid, null, p_body, p_parent, p_media)
$$;
revoke execute on function public.add_comment(uuid, text, uuid, text) from public, anon;
grant execute on function public.add_comment(uuid, text, uuid, text) to authenticated;

create function public.add_event_comment(eid uuid, p_body text, p_parent uuid default null, p_media text default null) returns uuid
language sql security definer set search_path = '' as $$
  select public.insert_comment(null, eid, p_body, p_parent, p_media)
$$;
revoke execute on function public.add_event_comment(uuid, text, uuid, text) from public, anon;
grant execute on function public.add_event_comment(uuid, text, uuid, text) to authenticated;

-- ── სია: ემატება media (ფაილის სახელი) და media_removed (რატომ მოხსნა გუნდმა) ─────
drop function public.comment_list(uuid);
drop function public.event_comment_list(uuid);
drop function public.thread_rows(uuid, uuid);

create function public.thread_rows(p_post uuid, p_event uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer,
               media text, media_removed text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.parent_id,
         case when v.shown then c.body end,
         case when v.shown then u.username end,
         case when v.shown then u.display_name end,
         c.created_at,
         case when v.shown then c.edited_at end,
         c.status,
         case when v.shown then c.hidden_reason end,
         v.own,
         exists (select 1 from public.content_flags f where f.comment_id = c.id and f.user_id = auth.uid()),
         case when c.status = 'published'
              then coalesce((select sum(w.value) from public.comment_votes w where w.comment_id = c.id), 0)::integer else 0 end,
         coalesce((select w.value from public.comment_votes w where w.comment_id = c.id and w.user_id = auth.uid()), 0)::integer,
         case when v.shown then c.media end,
         case when v.shown then c.media_removed end
    from public.post_comments c
    left join public.profiles u on u.id = c.user_id
    cross join lateral (
      select coalesce(c.user_id = auth.uid(), false) as own,
             (c.status = 'published'
               or (c.status = 'hidden' and (coalesce(c.user_id = auth.uid(), false) or public.my_rank() >= 1))) as shown
    ) v
   where ((p_post is not null and c.post_id = p_post) or (p_event is not null and c.event_id = p_event))
     and (v.shown or exists (select 1 from public.post_comments r where r.parent_id = c.id))
   order by c.created_at, c.id
   limit 500
$$;
revoke execute on function public.thread_rows(uuid, uuid) from public, anon, authenticated;

create function public.comment_list(pid uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer,
               media text, media_removed text)
language sql stable security definer set search_path = '' as $$
  select t.* from public.thread_rows(pid, null) t
   where pid is not null
     and exists (select 1 from public.posts p where p.id = pid and public.post_visible(p.status, p.user_id))
$$;
revoke execute on function public.comment_list(uuid) from public;
grant execute on function public.comment_list(uuid) to anon, authenticated;

create function public.event_comment_list(eid uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer,
               media text, media_removed text)
language sql stable security definer set search_path = '' as $$
  select t.* from public.thread_rows(null, eid) t
   where eid is not null
     and exists (select 1 from public.events e where e.id = eid and public.event_visible(e.status, e.user_id))
$$;
revoke execute on function public.event_comment_list(uuid) from public;
grant execute on function public.event_comment_list(uuid) to anon, authenticated;

-- ── შესწორება: სურათი რჩება; სურათიან კომენტარს ტექსტი შეიძლება მოეხსნას ─────────
create or replace function public.edit_comment(cid uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.post_comments;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into c from public.post_comments x where x.id = cid and x.user_id = auth.uid() and x.status = 'published' for update;
  if not found or not public.comment_place_open(c.post_id, c.event_id) then raise exception 'not found'; end if;
  if char_length(bod) > 2000
     or (char_length(bod) < 2 and (bod <> '' or (c.media is null and c.media_removed is null))) then
    raise exception 'bad comment';
  end if;
  if c.body is distinct from bod then
    update public.post_comments set body = bod, edited_at = now() where id = cid;
  end if;
end $$;

-- ── წაშლა: ცარიელ ადგილზე სურათიც აღარ რჩება (ფაილს გვერდი შლის კალათიდან) ───────
create or replace function public.delete_comment(cid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform 1 from public.post_comments c where c.id = cid and c.user_id = auth.uid() and c.status <> 'deleted' for update;
  if not found then return false; end if;
  if exists (select 1 from public.post_comments r where r.parent_id = cid) then
    update public.post_comments set status = 'deleted', body = '', hidden_reason = null, edited_at = null, media = null, media_removed = null
     where id = cid;
    delete from public.comment_votes v where v.comment_id = cid;
    delete from public.content_flags f where f.comment_id = cid;
  else
    delete from public.post_comments c where c.id = cid;
  end if;
  perform public.sweep_deleted_comments();
  return true;
end $$;

create or replace function public.comments_on_account_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  loop
    delete from public.post_comments c
     where c.user_id = old.id and not exists (select 1 from public.post_comments r where r.parent_id = c.id);
    exit when not found;
  end loop;
  delete from public.comment_votes v using public.post_comments c where v.comment_id = c.id and c.user_id = old.id;
  delete from public.content_flags f using public.post_comments c where f.comment_id = c.id and c.user_id = old.id;
  update public.post_comments set status = 'deleted', body = '', hidden_reason = null, edited_at = null, media = null, media_removed = null
   where user_id = old.id;
  perform public.sweep_deleted_comments();
  return old;
end $$;

-- ── გუნდი ხსნის სურათს ────────────────────────────────────────────────────
-- ჯერ ფაილი უნდა წაიშალოს კალათიდან (გვერდი ამას Storage-ით აკეთებს); მერე კომენტარზე რჩება მიზეზი. ტექსტი რჩება.
create function public.remove_comment_media(cid uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.post_comments;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select * into c from public.post_comments x where x.id = cid and x.media is not null for update;
  if not found then raise exception 'not found'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'comment-media' and o.name = c.media) then
    raise exception 'file not removed';
  end if;
  update public.post_comments set media = null, media_removed = why where id = cid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'media_remove', c.user_id,
          jsonb_strip_nulls(jsonb_build_object('post', c.post_id, 'event', c.event_id, 'comment', cid)) || jsonb_build_object('reason', why));
end $$;
revoke execute on function public.remove_comment_media(uuid, text) from public, anon;
grant execute on function public.remove_comment_media(uuid, text) to authenticated;
