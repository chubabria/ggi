-- GGI — 010: კომენტარების ხე. პასუხი კომენტარზე, შესწორება, მოწონება და არმოწონება, წაშლა პასუხების დაუკარგავად.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 009-ის შემდეგ.
-- წესები ერთნაირია პოსტის და ივენთის ქვეშ:
--   პასუხი: კომენტარს შეიძლება ჰქონდეს მშობელი იმავე პოსტზე ან ივენთზე. სიღრმეს ბაზა არ ზღუდავს, გვერდი კი შეწევას ზღუდავს.
--   ხმა: +1 ან −1, ერთი წევრი ერთ კომენტარზე ერთხელ; საკუთარზე არა. ხმა ქულას არ იძლევა.
--   შესწორება: მხოლოდ ავტორი; ჩანს, რომ შესწორდა.
--   წაშლა: თუ კომენტარს პასუხები აქვს, ტექსტი და ავტორი იშლება და რჩება ცარიელი ადგილი („წაშლილია“), რომ სხვების
--   პასუხები არ დაიკარგოს; თუ არ აქვს, იშლება მთლიანად. იგივე ხდება ანგარიშის წაშლისას.
--   დამალული ან წაშლილი კომენტარი სხვებს უჩანს მხოლოდ ცარიელ ადგილად და მხოლოდ მაშინ, როცა ქვეშ პასუხებია.
-- რიცხვები იგივეა, რაც src/lib/posts.js-ში.

alter table public.post_comments add column parent_id uuid references public.post_comments (id) on delete set null;
alter table public.post_comments add column edited_at timestamptz;
create index post_comments_parent_idx on public.post_comments (parent_id) where parent_id is not null;
create index post_comments_deleted_idx on public.post_comments (id) where status = 'deleted';

-- წაშლილი კომენტარი, რომელსაც პასუხები აქვს: სტატუსი 'deleted', ტექსტი ცარიელი.
alter table public.post_comments drop constraint post_comments_status_check;
alter table public.post_comments add constraint post_comments_status_check check (status in ('published', 'hidden', 'deleted'));
alter table public.post_comments drop constraint post_comments_body_check;
alter table public.post_comments add constraint post_comments_body_check
  check ((status = 'deleted' and body = '') or (status <> 'deleted' and char_length(body) between 2 and 2000));

-- ავტორის ანგარიშის წაშლისას ცარიელი ადგილი რჩება, ამიტომ ავტორი შეიძლება აღარ არსებობდეს.
alter table public.post_comments alter column user_id drop not null;
alter table public.post_comments drop constraint post_comments_user_id_fkey;
alter table public.post_comments add constraint post_comments_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete set null;

create table public.comment_votes (
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_votes_user_idx on public.comment_votes (user_id);
alter table public.comment_votes enable row level security;
revoke all on public.comment_votes from anon, authenticated;

-- ── შიდა დამხმარეები ──────────────────────────────────────────────────────
-- ღიაა თუ არა ის, რის ქვეშაც კომენტარი წერია (გამოქვეყნებული პოსტი ან ივენთი).
create function public.comment_place_open(p_post uuid, p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_post is not null then exists (select 1 from public.posts p where p.id = p_post and p.status = 'published')
    when p_event is not null then exists (select 1 from public.events e where e.id = p_event and e.status = 'published')
    else false end
$$;
revoke execute on function public.comment_place_open(uuid, uuid) from public, anon, authenticated;

-- წაშლილი კომენტარის ცარიელი ადგილი აღარ არის საჭირო, როცა ქვეშ პასუხი აღარ დარჩა.
create function public.sweep_deleted_comments() returns void
language plpgsql security definer set search_path = '' as $$
begin
  loop
    delete from public.post_comments c
     where c.status = 'deleted' and not exists (select 1 from public.post_comments r where r.parent_id = c.id);
    exit when not found;
  end loop;
end $$;
revoke execute on function public.sweep_deleted_comments() from public, anon, authenticated;

-- ახალი კომენტარი ან პასუხი. დღეში მაქსიმუმ 50, პოსტებსა და ივენთებზე ერთად.
create function public.insert_comment(p_post uuid, p_event uuid, p_body text, p_parent uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cid uuid;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(bod) not between 2 and 2000 then raise exception 'bad comment'; end if;
  if (p_post is null) = (p_event is null) or not public.comment_place_open(p_post, p_event) then raise exception 'not found'; end if;
  if p_parent is not null and not exists (
       select 1 from public.post_comments x
        where x.id = p_parent and x.status = 'published'
          and x.post_id is not distinct from p_post and x.event_id is not distinct from p_event) then
    raise exception 'not found';
  end if;
  if (select count(*) from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.post_comments (post_id, event_id, parent_id, user_id, body)
  values (p_post, p_event, p_parent, me, bod) returning id into cid;
  return cid;
end $$;
revoke execute on function public.insert_comment(uuid, uuid, text, uuid) from public, anon, authenticated;

-- კომენტარების სია ერთი პოსტის ან ივენთის ქვეშ, ძველიდან ახლისკენ; ხეს გვერდი აწყობს parent_id-ით.
-- დამალულს სრულად ხედავს ავტორი და გუნდი (მიზეზთან ერთად). სხვებს დამალული და წაშლილი უჩანს ტექსტისა და
-- ავტორის გარეშე, და მხოლოდ მაშინ, როცა ქვეშ პასუხია.
create function public.thread_rows(p_post uuid, p_event uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer)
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
         coalesce((select w.value from public.comment_votes w where w.comment_id = c.id and w.user_id = auth.uid()), 0)::integer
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

-- ── დაწერა ────────────────────────────────────────────────────────────────
drop function public.add_comment(uuid, text);
create function public.add_comment(pid uuid, p_body text, p_parent uuid default null) returns uuid
language sql security definer set search_path = '' as $$
  select public.insert_comment(pid, null, p_body, p_parent)
$$;
revoke execute on function public.add_comment(uuid, text, uuid) from public, anon;
grant execute on function public.add_comment(uuid, text, uuid) to authenticated;

drop function public.add_event_comment(uuid, text);
create function public.add_event_comment(eid uuid, p_body text, p_parent uuid default null) returns uuid
language sql security definer set search_path = '' as $$
  select public.insert_comment(null, eid, p_body, p_parent)
$$;
revoke execute on function public.add_event_comment(uuid, text, uuid) from public, anon;
grant execute on function public.add_event_comment(uuid, text, uuid) to authenticated;

-- ── სია ───────────────────────────────────────────────────────────────────
drop function public.comment_list(uuid);
create function public.comment_list(pid uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer)
language sql stable security definer set search_path = '' as $$
  select t.* from public.thread_rows(pid, null) t
   where pid is not null
     and exists (select 1 from public.posts p where p.id = pid and public.post_visible(p.status, p.user_id))
$$;
revoke execute on function public.comment_list(uuid) from public;
grant execute on function public.comment_list(uuid) to anon, authenticated;

drop function public.event_comment_list(uuid);
create function public.event_comment_list(eid uuid)
returns table (id uuid, parent_id uuid, body text, username text, display_name text, created_at timestamptz, edited_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean, score integer, my_vote integer)
language sql stable security definer set search_path = '' as $$
  select t.* from public.thread_rows(null, eid) t
   where eid is not null
     and exists (select 1 from public.events e where e.id = eid and public.event_visible(e.status, e.user_id))
$$;
revoke execute on function public.event_comment_list(uuid) from public;
grant execute on function public.event_comment_list(uuid) to anon, authenticated;

-- ── შესწორება ─────────────────────────────────────────────────────────────
create function public.edit_comment(cid uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.post_comments;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if char_length(bod) not between 2 and 2000 then raise exception 'bad comment'; end if;
  select * into c from public.post_comments x where x.id = cid and x.user_id = auth.uid() and x.status = 'published' for update;
  if not found or not public.comment_place_open(c.post_id, c.event_id) then raise exception 'not found'; end if;
  if c.body is distinct from bod then
    update public.post_comments set body = bod, edited_at = now() where id = cid;
  end if;
end $$;
revoke execute on function public.edit_comment(uuid, text) from public, anon;
grant execute on function public.edit_comment(uuid, text) to authenticated;

-- ── წაშლა ─────────────────────────────────────────────────────────────────
-- ავტორი შლის საკუთარს. პასუხებიანი კომენტარი ცარიელ ადგილად რჩება; ხმები და შეტყობინებები მასზე იშლება.
create or replace function public.delete_comment(cid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform 1 from public.post_comments c where c.id = cid and c.user_id = auth.uid() and c.status <> 'deleted' for update;
  if not found then return false; end if;
  if exists (select 1 from public.post_comments r where r.parent_id = cid) then
    update public.post_comments set status = 'deleted', body = '', hidden_reason = null, edited_at = null where id = cid;
    delete from public.comment_votes v where v.comment_id = cid;
    delete from public.content_flags f where f.comment_id = cid;
  else
    delete from public.post_comments c where c.id = cid;
  end if;
  perform public.sweep_deleted_comments();
  return true;
end $$;

-- ანგარიშის წაშლა: წევრის კომენტარები იშლება, მაგრამ სხვების პასუხები რჩება ცარიელი ადგილის ქვეშ.
create function public.comments_on_account_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  loop
    delete from public.post_comments c
     where c.user_id = old.id and not exists (select 1 from public.post_comments r where r.parent_id = c.id);
    exit when not found;
  end loop;
  delete from public.comment_votes v using public.post_comments c where v.comment_id = c.id and c.user_id = old.id;
  delete from public.content_flags f using public.post_comments c where f.comment_id = c.id and c.user_id = old.id;
  update public.post_comments set status = 'deleted', body = '', hidden_reason = null, edited_at = null where user_id = old.id;
  perform public.sweep_deleted_comments();
  return old;
end $$;
revoke execute on function public.comments_on_account_delete() from public, anon, authenticated;
create trigger comments_keep_threads before delete on public.profiles
  for each row execute function public.comments_on_account_delete();

-- ── ხმა ───────────────────────────────────────────────────────────────────
-- p_value: 1 (მომწონს), -1 (არ მომწონს), 0 (ხმის მოხსნა). აბრუნებს კომენტარის ახალ ჯამს.
create function public.vote_comment(cid uuid, p_value integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.post_comments;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_value is null or p_value not in (-1, 0, 1) then raise exception 'bad vote'; end if;
  select * into c from public.post_comments x where x.id = cid and x.status = 'published';
  if not found or not public.comment_place_open(c.post_id, c.event_id) then raise exception 'not found'; end if;
  if c.user_id = me then raise exception 'not yourself'; end if;
  if p_value = 0 then
    delete from public.comment_votes v where v.comment_id = cid and v.user_id = me;
  else
    insert into public.comment_votes (comment_id, user_id, value) values (cid, me, p_value)
    on conflict (comment_id, user_id) do update set value = excluded.value, created_at = now();
  end if;
  return coalesce((select sum(v.value) from public.comment_votes v where v.comment_id = cid), 0)::integer;
end $$;
revoke execute on function public.vote_comment(uuid, integer) from public, anon;
grant execute on function public.vote_comment(uuid, integer) to authenticated;

-- ── მოდერაცია: წაშლილ კომენტარზე აღარ მოქმედებს (დანარჩენი იგივეა, რაც 009-ში) ─────
create or replace function public.moderate_comment(cid uuid, hide boolean, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.post_comments;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if hide is null then raise exception 'bad request'; end if;
  if hide and (reason is null or char_length(btrim(reason, E' \n\r\t')) not between 3 and 300) then raise exception 'reason required'; end if;
  select * into c from public.post_comments x where x.id = cid and x.status <> 'deleted' for update;
  if not found then raise exception 'not found'; end if;
  if not hide and c.user_id = auth.uid() then raise exception 'not yourself'; end if;
  update public.post_comments set status = case when hide then 'hidden' else 'published' end,
                                  hidden_reason = case when hide then btrim(reason, E' \n\r\t') end
   where id = cid;
  if hide then delete from public.content_flags f where f.comment_id = cid; end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when hide then 'comment_hide' else 'comment_restore' end, c.user_id,
          jsonb_strip_nulls(jsonb_build_object('post', c.post_id, 'event', c.event_id, 'comment', cid))
            || case when hide then jsonb_build_object('reason', btrim(reason, E' \n\r\t')) else '{}'::jsonb end);
end $$;
