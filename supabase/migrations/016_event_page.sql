-- ივენთის გვერდი: ყდა, ფოტოები, ბილეთი და ბმულები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთელი ფაილი → Run. ერთხელ, 015_game_cards.sql-ის შემდეგ.
--
-- ბილეთს GGI არ ყიდის: ორგანიზატორი უთითებს ფასს (ტექსტად) და ბმულს გამყიდველის საიტზე.
-- ყდა და ფოტოები საჯარო კალათაშია (event-media), სახელით <ივენთის ნომერი>/<შემთხვევითი ნომერი>.<გაფართოება>.
-- ატვირთავს მხოლოდ ივენთის ორგანიზატორი; გუნდს (მოდერატორი და ზემოთ) შეუძლია მოხსნა მიზეზით.

alter table public.events
  add column cover text check (cover is null or cover ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$'),
  add column ticket_url text check (ticket_url is null or (ticket_url ~ '^https://[^[:space:]<>"'']+$' and char_length(ticket_url) between 12 and 300)),
  add column ticket_price text check (ticket_price is null or (char_length(ticket_price) between 1 and 40 and ticket_price !~ '[[:cntrl:]]')),
  -- დამატებითი ბმულები: [{ "label": "...", "url": "https://..." }], მაქსიმუმ 6.
  add column links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array');

create table public.event_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$'),
  created_at timestamptz not null default now()
);
create index event_photos_event_idx on public.event_photos (event_id, created_at, id);
alter table public.event_photos enable row level security;
revoke all on public.event_photos from anon, authenticated;

-- ── შიდა დამხმარეები ──────────────────────────────────────────────────────
-- ბმულების სია მოწესრიგებული სახით; არასწორზე 'bad links'.
create function public.event_links_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  res jsonb := '[]'::jsonb;
  item jsonb;
  lbl text;
  lnk text;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then raise exception 'bad links'; end if;
  for item in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(item) <> 'object' or jsonb_typeof(item -> 'label') is distinct from 'string'
       or jsonb_typeof(item -> 'url') is distinct from 'string' then
      raise exception 'bad links';
    end if;
    lbl := btrim(item ->> 'label', E' \n\r\t');
    lnk := btrim(item ->> 'url', E' \n\r\t');
    if char_length(lbl) not between 2 and 40 or lbl ~ '[[:cntrl:]]'
       or lnk !~ '^https://[^[:space:]<>"'']+$' or char_length(lnk) not between 12 and 300 then
      raise exception 'bad links';
    end if;
    res := res || jsonb_build_array(jsonb_build_object('label', lbl, 'url', lnk));
  end loop;
  return res;
end $$;
revoke execute on function public.event_links_clean(jsonb) from public, anon, authenticated;

-- ── კალათა და მისი წესები ─────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-media', 'event-media', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ატვირთვა: მხოლოდ საკუთარი ივენთის საქაღალდეში, სანამ ივენთი დამალული არ არის; დღეში 60 ფაილამდე.
create function public.can_put_event_media(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$' then false
    else exists (select 1 from public.events e
                  where e.id = split_part(obj, '/', 1)::uuid and e.user_id = auth.uid() and e.status <> 'hidden')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'event-media' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 60
  end
$$;
revoke execute on function public.can_put_event_media(text) from public, anon;
grant execute on function public.can_put_event_media(text) to authenticated;

-- წაშლა: გუნდი ნებისმიერს; ამტვირთავი მხოლოდ იმას, რაც ივენთზე (ყდად ან ფოტოდ) აღარ არის მიბმული.
create function public.can_drop_event_media(obj text, owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 1
      or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false)
          and not exists (select 1 from public.events e where e.cover = obj)
          and not exists (select 1 from public.event_photos p where p.path = obj))
$$;
revoke execute on function public.can_drop_event_media(text, text) from public, anon;
grant execute on function public.can_drop_event_media(text, text) to authenticated;

create policy "event media: organizer uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'event-media' and public.can_put_event_media(name));
create policy "event media: cleanup reads" on storage.objects for select to authenticated
  using (bucket_id = 'event-media' and public.can_drop_event_media(name, owner_id));
create policy "event media: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'event-media' and public.can_drop_event_media(name, owner_id));

-- ატვირთული ფაილი ამ ივენთისაა და ამ წევრისაა? (ყდისა და ფოტოს მიბმამდე)
create function public.event_media_ok(eid uuid, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path is not null
     and p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$'
     and split_part(p_path, '/', 1) = eid::text
     and exists (select 1 from storage.objects o
                  where o.bucket_id = 'event-media' and o.name = p_path and o.owner_id = auth.uid()::text)
$$;
revoke execute on function public.event_media_ok(uuid, text) from public, anon, authenticated;

-- ── ორგანიზატორი ──────────────────────────────────────────────────────────
-- ბილეთი და ბმულები. ფასი ტექსტია („25 ₾-დან“, „უფასო“); ბმული გამყიდველის საიტზე მიდის.
create function public.set_event_extras(eid uuid, p_ticket_url text, p_ticket_price text, p_links jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  turl text := nullif(btrim(coalesce(p_ticket_url, ''), E' \n\r\t'), '');
  price text := nullif(btrim(coalesce(p_ticket_price, ''), E' \n\r\t'), '');
  lnks jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (turl is not null and (turl !~ '^https://[^[:space:]<>"'']+$' or char_length(turl) not between 12 and 300))
     or (price is not null and (char_length(price) > 40 or price ~ '[[:cntrl:]]')) then
    raise exception 'bad ticket';
  end if;
  lnks := public.event_links_clean(coalesce(p_links, '[]'::jsonb));
  select * into ev from public.events x where x.id = eid and x.user_id = auth.uid() for update;
  if not found or ev.status = 'hidden' then raise exception 'not found'; end if;
  update public.events set ticket_url = turl, ticket_price = price, links = lnks, edited_at = now() where id = eid;
end $$;
revoke execute on function public.set_event_extras(uuid, text, text, jsonb) from public, anon;
grant execute on function public.set_event_extras(uuid, text, text, jsonb) to authenticated;

-- ყდის მიბმა (p_path = null: მოხსნა). აბრუნებს წინა ყდის ფაილს, რომ გვერდმა ის წაშალოს.
create function public.set_event_cover(eid uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare ev public.events;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = auth.uid() for update;
  if not found or ev.status = 'hidden' then raise exception 'not found'; end if;
  if p_path is not null then
    if not public.event_media_ok(eid, p_path) or exists (select 1 from public.event_photos p where p.path = p_path) then
      raise exception 'bad media';
    end if;
  end if;
  update public.events set cover = p_path where id = eid;
  return case when ev.cover is distinct from p_path then ev.cover end;
end $$;
revoke execute on function public.set_event_cover(uuid, text) from public, anon;
grant execute on function public.set_event_cover(uuid, text) to authenticated;

-- ფოტოს დამატება: მაქსიმუმ 12 ერთ ივენთზე.
create function public.add_event_photo(eid uuid, p_path text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  pid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = auth.uid() for update;
  if not found or ev.status = 'hidden' then raise exception 'not found'; end if;
  if not public.event_media_ok(eid, p_path) or ev.cover is not distinct from p_path
     or exists (select 1 from public.event_photos p where p.path = p_path) then
    raise exception 'bad media';
  end if;
  if (select count(*) from public.event_photos p where p.event_id = eid) >= 12 then raise exception 'too many photos'; end if;
  insert into public.event_photos (event_id, path) values (eid, p_path) returning id into pid;
  return pid;
end $$;
revoke execute on function public.add_event_photo(uuid, text) from public, anon;
grant execute on function public.add_event_photo(uuid, text) to authenticated;

-- ფოტოს მოხსნა ორგანიზატორის მიერ. აბრუნებს ფაილის სახელს, რომ გვერდმა ის წაშალოს.
create function public.drop_event_photo(pid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare gone text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.event_photos p using public.events e
   where p.id = pid and e.id = p.event_id and e.user_id = auth.uid()
  returning p.path into gone;
  if gone is null then raise exception 'not found'; end if;
  return gone;
end $$;
revoke execute on function public.drop_event_photo(uuid) from public, anon;
grant execute on function public.drop_event_photo(uuid) to authenticated;

-- ── გუნდი: ყდის ან ფოტოს მოხსნა მიზეზით ───────────────────────────────────
create function public.remove_event_media(eid uuid, p_path text, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
  what text;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select * into ev from public.events x where x.id = eid for update;
  if not found or p_path is null then raise exception 'not found'; end if;
  if ev.cover = p_path then
    update public.events set cover = null where id = eid;
    what := 'cover';
  else
    delete from public.event_photos p where p.event_id = eid and p.path = p_path;
    if not found then raise exception 'not found'; end if;
    what := 'photo';
  end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'event_media_remove', ev.user_id, jsonb_build_object('event', eid, 'title', ev.title, 'what', what, 'reason', why));
end $$;
revoke execute on function public.remove_event_media(uuid, text, text) from public, anon;
grant execute on function public.remove_event_media(uuid, text, text) to authenticated;

-- ── კითხვა: იგივე ფუნქციები, ახალი ველებით ────────────────────────────────
drop function public.event_list(integer);
create function public.event_list(p_limit integer default 200)
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text,
               open_books boolean, report_at timestamptz, cover text, ticket_url text, ticket_price text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.open_books, e.report_at,
         e.cover, e.ticket_url, e.ticket_price
    from public.events e
   where e.status = 'published'
   order by e.starts_on desc, e.id
   limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;
revoke execute on function public.event_list(integer) from public;
grant execute on function public.event_list(integer) to anon, authenticated;

drop function public.event_get(uuid);
create function public.event_get(eid uuid)
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text, about text, link text,
               open_books boolean, status text, status_reason text, report_at timestamptz, report_note text,
               report_edited_at timestamptz, created_at timestamptz, edited_at timestamptz,
               username text, display_name text, mine boolean, comments integer,
               cover text, ticket_url text, ticket_price text, links jsonb, photos jsonb)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.about, e.link,
         e.open_books, e.status, e.status_reason, e.report_at, e.report_note,
         e.report_edited_at, e.created_at, e.edited_at,
         u.username, u.display_name, e.user_id = auth.uid() is true,
         (select count(*) from public.post_comments c where c.event_id = e.id and c.status = 'published')::integer,
         e.cover, e.ticket_url, e.ticket_price, e.links,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path) order by p.created_at, p.id)
                     from public.event_photos p where p.event_id = e.id), '[]'::jsonb)
    from public.events e left join public.profiles u on u.id = e.user_id
   where e.id = eid and public.event_visible(e.status, e.user_id)
$$;
revoke execute on function public.event_get(uuid) from public;
grant execute on function public.event_get(uuid) to anon, authenticated;

drop function public.staff_events();
create function public.staff_events()
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text, about text, link text,
               open_books boolean, status text, status_reason text, username text, display_name text, created_at timestamptz,
               cover text, ticket_url text, ticket_price text, links jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.about, e.link,
         e.open_books, e.status, e.status_reason, u.username, u.display_name, e.created_at,
         e.cover, e.ticket_url, e.ticket_price, e.links
    from public.events e left join public.profiles u on u.id = e.user_id
   where e.status in ('pending', 'hidden')
   order by (e.status = 'pending') desc, e.created_at
   limit 100;
end $$;
revoke execute on function public.staff_events() from public, anon;
grant execute on function public.staff_events() to authenticated;
