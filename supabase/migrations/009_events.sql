-- GGI — 009: ივენთები და ღია ანგარიშები (ჯემი, მითაფი, ტურნირი…).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 008-ის შემდეგ.
-- ივენთს ამატებს წევრი; საჯარო ხდება ადმინის დადასტურების შემდეგ (ადმინის საკუთარი ივენთი მაშინვე ქვეყნდება).
-- დადასტურებული ივენთის ორგანიზატორი წერს ანგარიშს: შემოსავალი და ხარჯი სტრიქონებად, ჩეკები და ამონაწერები ფაილებად.
-- ანგარიში ორგანიზატორისაა: GGI მას არ ამოწმებს და არ ასწორებს. გამოქვეყნებამდე ის მხოლოდ ორგანიზატორსა და გუნდს უჩანს.
-- გამოქვეყნების შემდეგ სტრიქონი და დოკუმენტი აღარ იშლება: სტრიქონი უქმდება მიზეზით (და ჩანს გადახაზული), ახალი ემატება.
-- დოკუმენტს, რომელზეც პირადი მონაცემი დარჩა, ხსნის გუნდი მიზეზით; ჩანაწერი რჩება, ფაილი იშლება.
-- კითხვები ანგარიშის ქვეშ იგივე კომენტარებია, რაც პოსტებზე (post_comments): იგივე ლიმიტი, „შეატყობინე“ და მოდერაცია.
-- ფაილები ინახება Supabase Storage-ის საჯარო კალათაში event-docs (მხოლოდ JPG, PNG, WEBP, PDF; მაქსიმუმ 5 მბ).
-- ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები. რიცხვები იგივეა, რაც src/lib/events.js-ში.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  -- წევრი, რომელმაც ივენთი დაამატა და ანგარიშს მართავს. ანგარიშის წაშლისას ივენთი და მისი საჯარო ანგარიში რჩება.
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('jam', 'meetup', 'tournament', 'conference', 'other')),
  title text not null check (char_length(title) between 5 and 120 and title !~ '[[:cntrl:]]'),
  -- ვინ ატარებს (ორგანიზაცია ან ადამიანი), როგორც საჯაროდ უნდა ეწეროს.
  organizer text not null check (char_length(organizer) between 2 and 120 and organizer !~ '[[:cntrl:]]'),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on >= starts_on),
  place text not null check (char_length(place) between 2 and 120 and place !~ '[[:cntrl:]]'),
  about text not null check (char_length(about) between 30 and 4000),
  link text check (link is null or (link ~ '^https://[^[:space:]<>"'']+$' and char_length(link) between 12 and 300)),
  -- ორგანიზატორი პირდება, რომ ივენთიდან 30 დღეში ღია ანგარიშს დადებს.
  open_books boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected', 'hidden')),
  status_reason text,
  report_at timestamptz,
  report_note text check (report_note is null or char_length(report_note) <= 1000),
  report_edited_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index events_list_idx on public.events (starts_on desc) where status = 'published';
create index events_user_idx on public.events (user_id, created_at desc);

create table public.event_lines (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0 and amount <= 100000000),
  currency text not null check (currency in ('GEL', 'USD', 'EUR')),
  -- ვისგან ან ვისთვის. ცარიელი = სახელი არ ქვეყნდება (დონორი თანხმობის გარეშე, კერძო პირი).
  party text check (party is null or (char_length(party) between 2 and 120 and party !~ '[[:cntrl:]]')),
  purpose text not null check (char_length(purpose) between 3 and 200 and purpose !~ '[[:cntrl:]]'),
  on_date date not null,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now()
);
create index event_lines_event_idx on public.event_lines (event_id, on_date, id);

create table public.event_docs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- რომელ სტრიქონს ეკუთვნის; ცარიელი = საერთო დოკუმენტი (მაგ. ბანკის ამონაწერი).
  line_id bigint references public.event_lines (id) on delete cascade,
  -- ფაილის სახელი კალათაში: <ივენთის ნომერი>/<შემთხვევითი ნომერი>.<გაფართოება>
  path text not null unique check (path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$'),
  label text not null check (char_length(label) between 2 and 120 and label !~ '[[:cntrl:]]'),
  status text not null default 'published' check (status in ('published', 'removed')),
  removed_reason text,
  created_at timestamptz not null default now()
);
create index event_docs_event_idx on public.event_docs (event_id, created_at);

-- კითხვები ივენთის ქვეშ იგივე ცხრილშია, რაც პოსტის კომენტარები: კომენტარი ეკუთვნის ან პოსტს, ან ივენთს.
alter table public.post_comments alter column post_id drop not null;
alter table public.post_comments add column event_id uuid references public.events (id) on delete cascade;
alter table public.post_comments add constraint post_comments_parent check ((post_id is null) <> (event_id is null));
create index post_comments_event_idx on public.post_comments (event_id, created_at) where event_id is not null;

alter table public.events enable row level security;
alter table public.event_lines enable row level security;
alter table public.event_docs enable row level security;
revoke all on public.events, public.event_lines, public.event_docs from anon, authenticated;

-- ── შიდა დამხმარეები ──────────────────────────────────────────────────────
-- ვის უჩანს ივენთი: გამოქვეყნებული ყველას; დანარჩენი მხოლოდ ორგანიზატორს და გუნდს.
create function public.event_visible(st text, owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select st = 'published' or coalesce(owner = auth.uid(), false) or public.my_rank() >= 1
$$;
revoke execute on function public.event_visible(text, uuid) from public, anon, authenticated;

-- ვის უჩანს ანგარიშის სტრიქონები და დოკუმენტები: გამოქვეყნებული ანგარიში ყველას, ვისაც ივენთი უჩანს; მონახაზი ორგანიზატორს და გუნდს.
create function public.event_books_visible(st text, owner uuid, published timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(owner = auth.uid(), false) or public.my_rank() >= 1 or (st = 'published' and published is not null)
$$;
revoke execute on function public.event_books_visible(text, uuid, timestamptz) from public, anon, authenticated;

-- დღევანდელი თარიღი თბილისის დროით.
create function public.today_tbilisi() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Tbilisi')::date
$$;
revoke execute on function public.today_tbilisi() from public, anon, authenticated;

-- ივენთის ველების შემოწმება (უკვე მოჭრილი მნიშვნელობებით).
create function public.event_fields_ok(k text, ttl text, org text, s date, e date, plc text, abt text, lnk text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
        k in ('jam', 'meetup', 'tournament', 'conference', 'other')
    and char_length(ttl) between 5 and 120 and ttl !~ '[[:cntrl:]]'
    and char_length(org) between 2 and 120 and org !~ '[[:cntrl:]]'
    and s between date '2010-01-01' and public.today_tbilisi() + 1100
    and (e is null or (e >= s and e <= s + 60))
    and char_length(plc) between 2 and 120 and plc !~ '[[:cntrl:]]'
    and char_length(abt) between 30 and 4000
    and (lnk is null or (lnk ~ '^https://[^[:space:]<>"'']+$' and char_length(lnk) between 12 and 300)),
    false)
$$;
revoke execute on function public.event_fields_ok(text, text, text, date, date, text, text, text) from public, anon, authenticated;

-- ── წევრი: ივენთის დამატება, შესწორება, გაუქმება ───────────────────────────
-- ერთ წევრს ერთდროულად მაქსიმუმ 3 განსახილველი ივენთი აქვს. ადმინის ივენთი მაშინვე ქვეყნდება.
create function public.submit_event(p_kind text, p_title text, p_organizer text, p_starts date, p_ends date, p_place text,
                                    p_about text, p_link text default null, p_open_books boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  eid uuid;
  staff boolean := public.my_rank() >= 2;
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  org text := btrim(coalesce(p_organizer, ''), E' \n\r\t');
  plc text := btrim(coalesce(p_place, ''), E' \n\r\t');
  abt text := btrim(coalesce(p_about, ''), E' \n\r\t');
  lnk text := nullif(btrim(coalesce(p_link, ''), E' \n\r\t'), '');
begin
  if me is null then raise exception 'not signed in'; end if;
  if not public.event_fields_ok(p_kind, ttl, org, p_starts, p_ends, plc, abt, lnk) then raise exception 'bad event'; end if;
  if not staff and (select count(*) from public.events e where e.user_id = me and e.status = 'pending') >= 3 then
    raise exception 'too many events';
  end if;
  insert into public.events (user_id, kind, title, organizer, starts_on, ends_on, place, about, link, open_books, status, decided_by, decided_at)
  values (me, p_kind, ttl, org, p_starts, p_ends, plc, abt, lnk, coalesce(p_open_books, false),
          case when staff then 'published' else 'pending' end, case when staff then me end, case when staff then now() end)
  returning id into eid;
  if staff then
    insert into public.mod_log (actor_id, action, target_user, detail)
    values (me, 'event_approve', me, jsonb_build_object('event', eid, 'title', ttl));
  end if;
  return eid;
end $$;
revoke execute on function public.submit_event(text, text, text, date, date, text, text, text, boolean) from public, anon;
grant execute on function public.submit_event(text, text, text, date, date, text, text, text, boolean) to authenticated;

-- შესწორება: ორგანიზატორი, სანამ ივენთი დამალული არ არის. უარყოფილი ივენთი შესწორებით ისევ განსახილველი ხდება.
-- გამოქვეყნებულ ივენთზე ღია ანგარიშის დაპირება უკან აღარ მიდის.
create function public.edit_event(eid uuid, p_kind text, p_title text, p_organizer text, p_starts date, p_ends date, p_place text,
                                  p_about text, p_link text default null, p_open_books boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ev public.events;
  ttl text := btrim(coalesce(p_title, ''), E' \n\r\t');
  org text := btrim(coalesce(p_organizer, ''), E' \n\r\t');
  plc text := btrim(coalesce(p_place, ''), E' \n\r\t');
  abt text := btrim(coalesce(p_about, ''), E' \n\r\t');
  lnk text := nullif(btrim(coalesce(p_link, ''), E' \n\r\t'), '');
begin
  if me is null then raise exception 'not signed in'; end if;
  if not public.event_fields_ok(p_kind, ttl, org, p_starts, p_ends, plc, abt, lnk) then raise exception 'bad event'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = me for update;
  if not found or ev.status = 'hidden' then raise exception 'not found'; end if;
  update public.events
     set kind = p_kind, title = ttl, organizer = org, starts_on = p_starts, ends_on = p_ends, place = plc, about = abt, link = lnk,
         open_books = coalesce(p_open_books, false) or (ev.status = 'published' and ev.open_books) or ev.report_at is not null,
         status = case when ev.status = 'rejected' then 'pending' else ev.status end,
         status_reason = case when ev.status = 'rejected' then null else ev.status_reason end,
         edited_at = now()
   where id = eid;
end $$;
revoke execute on function public.edit_event(uuid, text, text, text, date, date, text, text, text, boolean) from public, anon;
grant execute on function public.edit_event(uuid, text, text, text, date, date, text, text, text, boolean) to authenticated;

-- გაუქმება: მხოლოდ სანამ ივენთი საჯარო არ გამხდარა (განსახილველი ან უარყოფილი).
create function public.delete_event(eid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.events e where e.id = eid and e.user_id = auth.uid() and e.status in ('pending', 'rejected');
  return found;
end $$;
revoke execute on function public.delete_event(uuid) from public, anon;
grant execute on function public.delete_event(uuid) to authenticated;

-- ── ადმინი: დადასტურება, უარყოფა, დამალვა, დაბრუნება ──────────────────────
-- p_status: 'published' (დადასტურება ან დაბრუნება), 'rejected' (მხოლოდ განსახილველი), 'hidden' (მხოლოდ გამოქვეყნებული).
create function public.decide_event(eid uuid, p_status text, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_status is null or p_status not in ('published', 'rejected', 'hidden') then raise exception 'bad decision'; end if;
  if p_status <> 'published' and char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select * into ev from public.events x where x.id = eid for update;
  if not found then raise exception 'not found'; end if;
  if ev.status = p_status or (p_status = 'rejected' and ev.status <> 'pending') or (p_status = 'hidden' and ev.status <> 'published') then
    raise exception 'bad decision';
  end if;
  update public.events
     set status = p_status, status_reason = case when p_status = 'published' then null else why end,
         decided_by = auth.uid(), decided_at = now()
   where id = eid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(),
          case p_status when 'rejected' then 'event_reject' when 'hidden' then 'event_hide'
                        else case when ev.status = 'hidden' then 'event_restore' else 'event_approve' end end,
          ev.user_id,
          jsonb_build_object('event', eid, 'title', ev.title) || case when p_status = 'published' then '{}'::jsonb else jsonb_build_object('reason', why) end);
end $$;
revoke execute on function public.decide_event(uuid, text, text) from public, anon;
grant execute on function public.decide_event(uuid, text, text) to authenticated;

-- ── ორგანიზატორი: ანგარიშის სტრიქონები ────────────────────────────────────
create function public.add_event_line(eid uuid, p_type text, p_amount numeric, p_currency text, p_party text, p_purpose text, p_date date)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ev public.events;
  lid bigint;
  who text := nullif(btrim(coalesce(p_party, ''), E' \n\r\t'), '');
  what text := btrim(coalesce(p_purpose, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = me for update;
  if not found then raise exception 'not found'; end if;
  if ev.status <> 'published' then raise exception 'not approved'; end if;
  if p_type is null or p_type not in ('income', 'expense')
     or p_amount is null or p_amount <= 0 or p_amount > 100000000 or p_amount <> round(p_amount, 2)
     or p_currency is null or p_currency not in ('GEL', 'USD', 'EUR')
     or (who is not null and (char_length(who) not between 2 and 120 or who ~ '[[:cntrl:]]'))
     or char_length(what) not between 3 and 200 or what ~ '[[:cntrl:]]'
     or p_date is null or p_date not between date '2010-01-01' and public.today_tbilisi() + 1 then
    raise exception 'bad line';
  end if;
  if (select count(*) from public.event_lines l where l.event_id = eid) >= 300 then raise exception 'too many lines'; end if;
  insert into public.event_lines (event_id, type, amount, currency, party, purpose, on_date)
  values (eid, p_type, p_amount, p_currency, who, what, p_date) returning id into lid;
  return lid;
end $$;
revoke execute on function public.add_event_line(uuid, text, numeric, text, text, text, date) from public, anon;
grant execute on function public.add_event_line(uuid, text, numeric, text, text, text, date) to authenticated;

-- მონახაზში სტრიქონი იშლება (თუ დოკუმენტი არ აქვს მიბმული). გამოქვეყნების შემდეგ აღარ: მხოლოდ გაუქმება მიზეზით.
create function public.drop_event_line(lid bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ev public.events;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select e.* into ev from public.event_lines l join public.events e on e.id = l.event_id
   where l.id = lid and e.user_id = auth.uid() for update of e;
  if not found then raise exception 'not found'; end if;
  if ev.report_at is not null then raise exception 'report published'; end if;
  if exists (select 1 from public.event_docs d where d.line_id = lid) then raise exception 'has docs'; end if;
  delete from public.event_lines l where l.id = lid;
  return found;
end $$;
revoke execute on function public.drop_event_line(bigint) from public, anon;
grant execute on function public.drop_event_line(bigint) to authenticated;

-- გაუქმება მიზეზით: სტრიქონი რჩება და ჩანს გადახაზული, ჯამში აღარ ითვლება.
create function public.void_event_line(lid bigint, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  gone timestamptz;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select e.* into ev from public.event_lines l join public.events e on e.id = l.event_id
   where l.id = lid and e.user_id = auth.uid() for update of e;
  if not found then raise exception 'not found'; end if;
  if ev.status <> 'published' then raise exception 'not approved'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select l.voided_at into gone from public.event_lines l where l.id = lid;
  if gone is not null then raise exception 'already voided'; end if;
  update public.event_lines set voided_at = now(), void_reason = why where id = lid;
end $$;
revoke execute on function public.void_event_line(bigint, text) from public, anon;
grant execute on function public.void_event_line(bigint, text) to authenticated;

-- ── დოკუმენტები ───────────────────────────────────────────────────────────
-- კალათა: საჯაროდ იკითხება; ზომასა და ტიპს Storage თვითონ ამოწმებს.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-docs', 'event-docs', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- შეუძლია თუ არა შესულ წევრს ამ სახელით ფაილის ატვირთვა: მხოლოდ საკუთარ დადასტურებულ ივენთზე, დღეში მაქსიმუმ 40 ფაილი.
create function public.can_put_event_doc(obj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or obj is null then false
    when obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$' then false
    else exists (select 1 from public.events e
                  where e.id = split_part(obj, '/', 1)::uuid and e.user_id = auth.uid() and e.status = 'published')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'event-docs' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '24 hours') < 40
  end
$$;
revoke execute on function public.can_put_event_doc(text) from public, anon;
grant execute on function public.can_put_event_doc(text) to authenticated;

-- ფაილის წაშლა: გუნდი ნებისმიერს; ამტვირთავი მხოლოდ იმას, რომელიც ანგარიშში (ჯერ ან უკვე) არ წერია.
create function public.can_drop_event_doc(obj text, owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 1
      or (auth.uid() is not null and coalesce(owner = auth.uid()::text, false)
          and not exists (select 1 from public.event_docs d where d.path = obj))
$$;
revoke execute on function public.can_drop_event_doc(text, text) from public, anon;
grant execute on function public.can_drop_event_doc(text, text) to authenticated;

create policy "event docs: organizer uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'event-docs' and public.can_put_event_doc(name));
create policy "event docs: cleanup reads" on storage.objects for select to authenticated
  using (bucket_id = 'event-docs' and public.can_drop_event_doc(name, owner_id));
create policy "event docs: cleanup deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'event-docs' and public.can_drop_event_doc(name, owner_id));

-- ატვირთული ფაილის ჩაწერა ანგარიშში. ფაილი ჯერ კალათაში უნდა იდოს და ამ წევრის ატვირთული იყოს.
create function public.add_event_doc(eid uuid, p_line bigint, p_path text, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ev public.events;
  did uuid;
  lbl text := btrim(coalesce(p_label, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = me for update;
  if not found then raise exception 'not found'; end if;
  if ev.status <> 'published' then raise exception 'not approved'; end if;
  if p_path is null
     or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$'
     or split_part(p_path, '/', 1) <> eid::text
     or char_length(lbl) not between 2 and 120 or lbl ~ '[[:cntrl:]]'
     or (p_line is not null and not exists (select 1 from public.event_lines l where l.id = p_line and l.event_id = eid))
     or exists (select 1 from public.event_docs d where d.path = p_path) then
    raise exception 'bad doc';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'event-docs' and o.name = p_path and o.owner_id = me::text) then
    raise exception 'no file';
  end if;
  if (select count(*) from public.event_docs d where d.event_id = eid) >= 100 then raise exception 'too many docs'; end if;
  insert into public.event_docs (event_id, line_id, path, label) values (eid, p_line, p_path, lbl) returning id into did;
  return did;
end $$;
revoke execute on function public.add_event_doc(uuid, bigint, text, text) from public, anon;
grant execute on function public.add_event_doc(uuid, bigint, text, text) to authenticated;

-- მონახაზში დოკუმენტი იშლება; აბრუნებს ფაილის სახელს, რომ გვერდმა ის კალათიდანაც წაშალოს. გამოქვეყნების შემდეგ აღარ.
create function public.drop_event_doc(did uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  gone text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select e.* into ev from public.event_docs d join public.events e on e.id = d.event_id
   where d.id = did and e.user_id = auth.uid() for update of e;
  if not found then raise exception 'not found'; end if;
  if ev.report_at is not null then raise exception 'report published'; end if;
  delete from public.event_docs d where d.id = did returning d.path into gone;
  return gone;
end $$;
revoke execute on function public.drop_event_doc(uuid) from public, anon;
grant execute on function public.drop_event_doc(uuid) to authenticated;

-- გუნდი ხსნის დოკუმენტს მიზეზით (მაგ. პირადი მონაცემი დარჩა). ფაილი ჯერ კალათიდან უნდა წაიშალოს; ჩანაწერი რჩება.
create function public.remove_event_doc(did uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.event_docs;
  ev public.events;
  why text := btrim(coalesce(reason, ''), E' \n\r\t');
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  select * into d from public.event_docs x where x.id = did for update;
  if not found or d.status <> 'published' then raise exception 'not found'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'event-docs' and o.name = d.path) then
    raise exception 'file not removed';
  end if;
  select * into ev from public.events x where x.id = d.event_id;
  update public.event_docs set status = 'removed', removed_reason = why where id = did;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'doc_remove', ev.user_id,
          jsonb_build_object('event', ev.id, 'title', ev.title, 'label', d.label, 'reason', why));
end $$;
revoke execute on function public.remove_event_doc(uuid, text) from public, anon;
grant execute on function public.remove_event_doc(uuid, text) to authenticated;

-- ── ანგარიშის გამოქვეყნება ────────────────────────────────────────────────
-- პირველად: აქვეყნებს (ივენთი დაწყებული უნდა იყოს და ერთი მოქმედი სტრიქონი მაინც ეწეროს) → 'ok'.
-- მერე: მხოლოდ შენიშვნას ცვლის (მაგ. სად წავიდა ნაშთი) და იწერება, როდის → 'updated'.
create function public.publish_event_report(eid uuid, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events;
  note text := btrim(coalesce(p_note, ''), E' \n\r\t');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into ev from public.events x where x.id = eid and x.user_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  if ev.status <> 'published' then raise exception 'not approved'; end if;
  if char_length(note) > 1000 then raise exception 'bad report'; end if;
  if ev.report_at is not null then
    update public.events set report_note = nullif(note, ''), report_edited_at = now() where id = eid;
    return 'updated';
  end if;
  if ev.starts_on > public.today_tbilisi() then raise exception 'too early'; end if;
  if not exists (select 1 from public.event_lines l where l.event_id = eid and l.voided_at is null) then
    raise exception 'empty report';
  end if;
  update public.events set report_at = now(), report_note = nullif(note, ''), open_books = true where id = eid;
  return 'ok';
end $$;
revoke execute on function public.publish_event_report(uuid, text) from public, anon;
grant execute on function public.publish_event_report(uuid, text) to authenticated;

-- ── კითხვა ────────────────────────────────────────────────────────────────
create function public.event_list(p_limit integer default 200)
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text,
               open_books boolean, report_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.open_books, e.report_at
    from public.events e
   where e.status = 'published'
   order by e.starts_on desc, e.id
   limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;
revoke execute on function public.event_list(integer) from public;
grant execute on function public.event_list(integer) to anon, authenticated;

create function public.event_get(eid uuid)
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text, about text, link text,
               open_books boolean, status text, status_reason text, report_at timestamptz, report_note text,
               report_edited_at timestamptz, created_at timestamptz, edited_at timestamptz,
               username text, display_name text, mine boolean, comments integer)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.about, e.link,
         e.open_books, e.status, e.status_reason, e.report_at, e.report_note,
         e.report_edited_at, e.created_at, e.edited_at,
         u.username, u.display_name, e.user_id = auth.uid() is true,
         (select count(*) from public.post_comments c where c.event_id = e.id and c.status = 'published')::integer
    from public.events e left join public.profiles u on u.id = e.user_id
   where e.id = eid and public.event_visible(e.status, e.user_id)
$$;
revoke execute on function public.event_get(uuid) from public;
grant execute on function public.event_get(uuid) to anon, authenticated;

-- ანგარიშის სტრიქონები. late = დაემატა ანგარიშის გამოქვეყნების შემდეგ.
create function public.event_report(eid uuid)
returns table (id bigint, type text, amount numeric, currency text, party text, purpose text, on_date date,
               voided_at timestamptz, void_reason text, created_at timestamptz, late boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.type, l.amount, l.currency, l.party, l.purpose, l.on_date,
         l.voided_at, l.void_reason, l.created_at, (e.report_at is not null and l.created_at > e.report_at)
    from public.event_lines l join public.events e on e.id = l.event_id
   where l.event_id = eid
     and public.event_visible(e.status, e.user_id)
     and public.event_books_visible(e.status, e.user_id, e.report_at)
   order by l.on_date, l.id
$$;
revoke execute on function public.event_report(uuid) from public;
grant execute on function public.event_report(uuid) to anon, authenticated;

-- დოკუმენტები. მოხსნილი დოკუმენტის ფაილის სახელი აღარ ბრუნდება, მიზეზი კი ჩანს.
create function public.event_doc_list(eid uuid)
returns table (id uuid, line_id bigint, path text, label text, status text, removed_reason text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, d.line_id, case when d.status = 'published' then d.path end, d.label, d.status, d.removed_reason, d.created_at
    from public.event_docs d join public.events e on e.id = d.event_id
   where d.event_id = eid
     and public.event_visible(e.status, e.user_id)
     and public.event_books_visible(e.status, e.user_id, e.report_at)
   order by d.created_at, d.id
$$;
revoke execute on function public.event_doc_list(uuid) from public;
grant execute on function public.event_doc_list(uuid) to anon, authenticated;

-- ჩემი ივენთები, ნებისმიერ სტატუსში.
create function public.my_events()
returns table (id uuid, kind text, title text, starts_on date, ends_on date, status text, status_reason text,
               open_books boolean, report_at timestamptz, lines integer)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.title, e.starts_on, e.ends_on, e.status, e.status_reason, e.open_books, e.report_at,
         (select count(*) from public.event_lines l where l.event_id = e.id)::integer
    from public.events e
   where e.user_id = auth.uid()
   order by e.created_at desc
   limit 100
$$;
revoke execute on function public.my_events() from public, anon;
grant execute on function public.my_events() to authenticated;

-- ადმინის რიგი: ჯერ განსახილველი (ძველიდან), მერე დამალული.
create function public.staff_events()
returns table (id uuid, kind text, title text, organizer text, starts_on date, ends_on date, place text, about text, link text,
               open_books boolean, status text, status_reason text, username text, display_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select e.id, e.kind, e.title, e.organizer, e.starts_on, e.ends_on, e.place, e.about, e.link,
         e.open_books, e.status, e.status_reason, u.username, u.display_name, e.created_at
    from public.events e left join public.profiles u on u.id = e.user_id
   where e.status in ('pending', 'hidden')
   order by (e.status = 'pending') desc, e.created_at
   limit 100;
end $$;
revoke execute on function public.staff_events() from public, anon;
grant execute on function public.staff_events() to authenticated;

-- ── კითხვები და კომენტარები ივენთზე ───────────────────────────────────────

create function public.add_event_comment(eid uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cid uuid;
  bod text := btrim(coalesce(p_body, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(bod) not between 2 and 2000 then raise exception 'bad comment'; end if;
  if not exists (select 1 from public.events e where e.id = eid and e.status = 'published') then raise exception 'not found'; end if;
  if (select count(*) from public.post_comments c where c.user_id = me and c.created_at > now() - interval '24 hours') >= 50 then
    raise exception 'too many comments';
  end if;
  insert into public.post_comments (event_id, user_id, body) values (eid, me, bod) returning id into cid;
  return cid;
end $$;
revoke execute on function public.add_event_comment(uuid, text) from public, anon;
grant execute on function public.add_event_comment(uuid, text) to authenticated;

create function public.event_comment_list(eid uuid)
returns table (id uuid, body text, username text, display_name text, created_at timestamptz,
               status text, hidden_reason text, mine boolean, flagged boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.body, u.username, u.display_name, c.created_at, c.status, c.hidden_reason,
         c.user_id = auth.uid() is true,
         exists (select 1 from public.content_flags f where f.comment_id = c.id and f.user_id = auth.uid())
    from public.post_comments c
    join public.events e on e.id = c.event_id
    join public.profiles u on u.id = c.user_id
   where c.event_id = eid
     and public.event_visible(e.status, e.user_id)
     and (c.status = 'published' or c.user_id = auth.uid() or public.my_rank() >= 1)
   order by c.created_at, c.id
   limit 500
$$;
revoke execute on function public.event_comment_list(uuid) from public;
grant execute on function public.event_comment_list(uuid) to anon, authenticated;

-- „შეატყობინე“: კომენტარი შეიძლება ივენთის ქვეშაც იყოს (დანარჩენი იგივეა, რაც 008-ში).
create or replace function public.flag_content(p_post uuid, p_comment uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); author uuid; why text := btrim(coalesce(p_reason, ''), E' \n\r\t');
begin
  if me is null then raise exception 'not signed in'; end if;
  if (p_post is null) = (p_comment is null) then raise exception 'bad flag'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'reason required'; end if;
  if p_post is not null then
    select p.user_id into author from public.posts p where p.id = p_post and p.status = 'published';
  else
    select c.user_id into author from public.post_comments c
      left join public.posts p on p.id = c.post_id
      left join public.events e on e.id = c.event_id
     where c.id = p_comment and c.status = 'published' and coalesce(p.status, e.status) = 'published';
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

-- კომენტარის დამალვა და დაბრუნება: ჟურნალში იწერება, პოსტის ქვეშ იყო თუ ივენთის.
create or replace function public.moderate_comment(cid uuid, hide boolean, reason text default null) returns void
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
          jsonb_strip_nulls(jsonb_build_object('post', c.post_id, 'event', c.event_id, 'comment', cid))
            || case when hide then jsonb_build_object('reason', btrim(reason, E' \n\r\t')) else '{}'::jsonb end);
end $$;

-- გუნდის რიგი: კომენტარს ახლა ივენთის ნომერიც აქვს (event_id), ამიტომ ფუნქცია თავიდან იქმნება.
drop function public.staff_content();
create function public.staff_content()
returns table (kind text, post_id uuid, comment_id uuid, title text, excerpt text, username text, display_name text,
               status text, hidden_reason text, flags integer, reasons text[], at timestamptz, event_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  return query
  select x.kind, x.post_id, x.comment_id, x.title, x.excerpt, u.username, u.display_name,
         x.status, x.hidden_reason, x.flags, x.reasons, x.at, x.event_id
    from (
      select 'post'::text as kind, p.id as post_id, null::uuid as comment_id, p.title, left(p.body, 300) as excerpt, p.user_id,
             p.status, p.hidden_reason, f.n as flags, f.reasons, coalesce(f.at, p.edited_at, p.created_at) as at, null::uuid as event_id
        from public.posts p
        left join lateral (select count(*)::integer as n, array_agg(g.reason order by g.created_at) as reasons, max(g.created_at) as at
                             from public.content_flags g where g.post_id = p.id) f on true
       where p.status = 'hidden' or f.n > 0
      union all
      select 'comment', c.post_id, c.id, coalesce(p.title, e.title), left(c.body, 300), c.user_id,
             c.status, c.hidden_reason, f.n, f.reasons, coalesce(f.at, c.created_at), c.event_id
        from public.post_comments c
        left join public.posts p on p.id = c.post_id
        left join public.events e on e.id = c.event_id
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
