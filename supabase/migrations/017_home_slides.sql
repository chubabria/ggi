-- მთავარი გვერდის სლაიდები: რას აჩენს ადმინი ზედა ბანერში პირველი (მუდმივი) სლაიდის შემდეგ.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთელი ფაილი → Run. ერთხელ, 016_event_page.sql-ის შემდეგ.
--
-- სლაიდი მიუთითებს ერთ რამეზე: სიახლეზე ან თამაშზე (საიტის ფაილებიდან, მისამართით) ან პოსტზე და ივენთზე
-- (ბაზიდან, ნომრით). ტექსტი და სურათი ყოველთვის თვითონ იმ ჩანაწერიდან მოდის: აქ ინახება მხოლოდ რა და რა რიგით.
-- დამალული ან წაშლილი პოსტი და ივენთი სლაიდში თავისით აღარ ჩანს. ამატებს, ალაგებს და შლის ადმინი.

create table public.home_slides (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('news', 'game', 'event', 'post')),
  ref text not null,
  -- სახელი გუნდის სიისა და ჟურნალისთვის (პოსტსა და ივენთზე ბაზა თვითონ წერს სათაურს).
  label text not null check (char_length(label) between 2 and 160 and label !~ '[[:cntrl:]]'),
  position integer not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, ref),
  check (case when kind in ('news', 'game') then ref ~ '^[a-z0-9][a-z0-9-]{0,119}$'
              else ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end)
);
alter table public.home_slides enable row level security;
revoke all on public.home_slides from anon, authenticated;

-- პოსტის ან ივენთის მონაცემები სლაიდისთვის; null, თუ გამოქვეყნებული არ არის ან აღარ არსებობს.
create function public.slide_data(p_kind text, p_ref text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'event' then (
      select jsonb_build_object('title', e.title, 'text', left(e.about, 260), 'kind', e.kind, 'starts_on', e.starts_on, 'ends_on', e.ends_on,
                                'place', e.place, 'cover', e.cover, 'ticket_url', e.ticket_url, 'ticket_price', e.ticket_price)
        from public.events e where e.id::text = p_ref and e.status = 'published')
    when 'post' then (
      select jsonb_build_object('title', p.title, 'text', left(p.body, 260), 'kind', p.kind, 'username', u.username, 'display_name', u.display_name)
        from public.posts p join public.profiles u on u.id = p.user_id where p.id::text = p_ref and p.status = 'published')
  end
$$;
revoke execute on function public.slide_data(text, text) from public, anon, authenticated;

-- ── საჯარო კითხვა: სლაიდები რიგით ─────────────────────────────────────────
-- სიახლესა და თამაშზე data ცარიელია (გვერდი მათ საიტის ფაილებიდან ავსებს).
create function public.home_slide_list()
returns table (id uuid, kind text, ref text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select x.id, x.kind, x.ref, x.data
    from (select s.id, s.kind, s.ref, s.position, s.created_at, public.slide_data(s.kind, s.ref) as data from public.home_slides s) x
   where x.kind in ('news', 'game') or x.data is not null
   order by x.position, x.created_at, x.id
$$;
revoke execute on function public.home_slide_list() from public;
grant execute on function public.home_slide_list() to anon, authenticated;

-- ── ადმინი ────────────────────────────────────────────────────────────────
-- ყველა სლაიდი, ისიც, რომელიც ახლა არ ჩანს (live = false: პოსტი ან ივენთი დამალულია ან წაშლილია).
create function public.staff_slides()
returns table (id uuid, kind text, ref text, label text, live boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
  select s.id, s.kind, s.ref, s.label, (s.kind in ('news', 'game') or public.slide_data(s.kind, s.ref) is not null), s.created_at
    from public.home_slides s
   order by s.position, s.created_at, s.id;
end $$;
revoke execute on function public.staff_slides() from public, anon;
grant execute on function public.staff_slides() to authenticated;

-- დამატება ბოლოში. მაქსიმუმ 8 სლაიდი. პოსტი და ივენთი გამოქვეყნებული უნდა იყოს.
create function public.add_slide(p_kind text, p_ref text, p_label text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  lbl text := btrim(coalesce(p_label, ''), E' \n\r\t');
  item jsonb;
  sid uuid;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_kind is null or p_ref is null or p_kind not in ('news', 'game', 'post', 'event') then raise exception 'bad slide'; end if;
  if p_kind in ('news', 'game') then
    if p_ref !~ '^[a-z0-9][a-z0-9-]{0,119}$' or char_length(lbl) not between 2 and 160 or lbl ~ '[[:cntrl:]]' then raise exception 'bad slide'; end if;
  else
    if p_ref !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'bad slide'; end if;
    item := public.slide_data(p_kind, p_ref);
    if item is null then raise exception 'not found'; end if;
    lbl := item ->> 'title';
  end if;
  perform pg_advisory_xact_lock(hashtext('home_slides'));
  if exists (select 1 from public.home_slides s where s.kind = p_kind and s.ref = p_ref) then raise exception 'already added'; end if;
  if (select count(*) from public.home_slides) >= 8 then raise exception 'too many slides'; end if;
  insert into public.home_slides (kind, ref, label, position, created_by)
  values (p_kind, p_ref, lbl, coalesce((select max(s.position) from public.home_slides s), 0) + 1, auth.uid())
  returning id into sid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'slide_add', null, jsonb_build_object('kind', p_kind, 'ref', p_ref, 'label', lbl));
  return sid;
end $$;
revoke execute on function public.add_slide(text, text, text) from public, anon;
grant execute on function public.add_slide(text, text, text) to authenticated;

-- ერთი ადგილით ზემოთ ან ქვემოთ (ადგილს მეზობელს უცვლის). კიდეზე არაფერი ხდება.
create function public.move_slide(sid uuid, p_up boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.home_slides;
  other public.home_slides;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('home_slides'));
  -- რიგი ჯერ მჭიდროვდება (1, 2, 3…), რომ წაშლის შემდეგ დარჩენილი ნახვრეტი ან ტოლი ადგილები არ აურიოს.
  update public.home_slides s set position = o.n
    from (select x.id, row_number() over (order by x.position, x.created_at, x.id) as n from public.home_slides x) o
   where o.id = s.id and s.position <> o.n;
  select * into me from public.home_slides s where s.id = sid;
  if not found then raise exception 'not found'; end if;
  select * into other from public.home_slides s where s.position = me.position + case when coalesce(p_up, false) then -1 else 1 end;
  if not found then return; end if;
  update public.home_slides set position = other.position where id = me.id;
  update public.home_slides set position = me.position where id = other.id;
end $$;
revoke execute on function public.move_slide(uuid, boolean) from public, anon;
grant execute on function public.move_slide(uuid, boolean) to authenticated;

create function public.remove_slide(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gone public.home_slides;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  delete from public.home_slides s where s.id = sid returning * into gone;
  if gone.id is null then raise exception 'not found'; end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'slide_remove', null, jsonb_build_object('kind', gone.kind, 'ref', gone.ref, 'label', gone.label));
end $$;
revoke execute on function public.remove_slide(uuid) from public, anon;
grant execute on function public.remove_slide(uuid) to authenticated;
