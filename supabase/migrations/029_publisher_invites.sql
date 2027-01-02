-- GGI — 029: გამომცემელი პირადი ბმულით შემოდის, საჯარო განაცხადი იხურება; მოკლე ფორმა და წერილები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 027-ის შემდეგ (028-ზე არ არის დამოკიდებული).
-- რიგი მნიშვნელოვანია: ჯერ ეს ფაილი, მაშინვე მერე საიტის ახალი ვერსია. შუალედში ძველი ფორმა გაგზავნაზე შეცდომას
-- აჩვენებს (ჩანაწერი არ იქმნება); სხვა ყველაფერი მუშაობს. პირიქით რიგით ბმულის შექმნა ვერ იმუშავებს და წერილი არ წავა.
-- 1. ქვეყანა და „რას სთავაზობ“ არასავალდებულოა (ცარიელი ნიშნავს: არ უთქვამს). დანარჩენი წესი იგივეა, რაც 018-ში.
-- 2. პირადი ბმული: ადმინი ქმნის, ერთხელ მუშაობს, ვადა აქვს, უქმდება. ბაზაში მხოლოდ გასაღების ჰეშია.
--    დადასტურებისთანავე კატალოგშია მხოლოდ ის, ვინც ბმულზე ჩაწერილი მეილით შემოვიდა; დანარჩენი გუნდის რიგშია.
--    ადმინს შეუძლია ყველა ბმულზე ხელით დამტკიცებაზე გადართვა.
-- 3. apply_publisher დახურულია სტუმარისთვისაც და წევრისთვისაც.
-- 4. წერილების რიგი, მხოლოდ ბმულით შემოსულზე: შემოვიდა → წერილი გუნდს; კატალოგში გამოჩნდა → ერთი მისალმება
--    გამომცემელს. 24 საათში სულ მაქსიმუმ 20 წერილი, დანარჩენი რიგში ელოდება.
--    აგზავნის scripts/publisher-letters.mjs (.github/workflows/publisher-letters.yml). ძველ განაცხადებზე წერილი არ იქმნება.
-- საჯარო განაცხადი ამ ფაილში წერილებზე ადრე იხურება და ფაილი მთლიანად ერთად ეშვება.

-- ── განაცხადის წესი ────────────────────────────────────────────────────────
alter table public.publishers drop constraint publishers_country_check;
alter table public.publishers add constraint publishers_country_check check (country ~ '^([A-Z]{2})?$');

create or replace function public.pub_clean(p jsonb) returns jsonb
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
     or s ->> 'country' !~ '^([A-Z]{2})?$'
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
      'offers', case when coalesce(jsonb_typeof(p -> 'offers'), 'null') = 'null' or p -> 'offers' = '[]'::jsonb then '[]'::jsonb
                     else to_jsonb(public.pub_codes(p -> 'offers', public.pub_offers(), 7)) end);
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

-- ── საჯარო განაცხადი დახურულია ─────────────────────────────────────────────
-- ფუნქცია რჩება (თავისი წესებით და ტესტებით), მაგრამ საიტიდან ვერავინ იძახებს. ხელახლა გახსნა:
-- grant execute on function public.apply_publisher(jsonb) to anon, authenticated;
-- საჯარო განაცხადის ძველი ზღვარი, თუ დაყენებულია, ბმულით შემოსვლას არ ეხება.
drop trigger if exists publishers_guest_limit on public.publishers;
drop function if exists public.publishers_guest_limit();
revoke execute on function public.apply_publisher(jsonb) from public, anon, authenticated;

-- ── პირადი ბმულები ─────────────────────────────────────────────────────────
create table public.publisher_invites (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  name text not null check (char_length(name) between 2 and 80),
  -- წინასწარ ჩაწერილი მეილი, თუ ადმინმა იცის. გამოყენების მერე იშლება: გამომცემლის ჩანაწერში უკვე წერია.
  contact_email text not null default '' check (char_length(contact_email) <= 254),
  country text not null default '' check (country ~ '^([A-Z]{2})?$'),
  lang text not null default 'en' check (lang in ('ka', 'en')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  cancelled_at timestamptz,
  publisher_id uuid references public.publishers (id) on delete set null
);
-- ერთ გამომცემელს ერთი მოქმედი ბმული აქვს.
create unique index publisher_invites_name_idx on public.publisher_invites (lower(name)) where used_at is null and cancelled_at is null;
-- true = ბმულზე ჩაწერილი მეილით შემოსული მაშინვე კატალოგშია; false = ყველა ჯერ გუნდის რიგში ხვდება.
create table public.publisher_settings (
  id boolean primary key default true check (id),
  invite_auto_approve boolean not null default true
);
insert into public.publisher_settings default values;
alter table public.publisher_invites enable row level security;
alter table public.publisher_settings enable row level security;
revoke all on public.publisher_invites, public.publisher_settings from public, anon, authenticated;

create function public.pub_invite_state(i public.publisher_invites) returns text
language sql stable set search_path = '' as $$
  select case when i.used_at is not null then 'used' when i.cancelled_at is not null then 'cancelled' when i.expires_at <= now() then 'expired' else 'open' end
$$;
revoke execute on function public.pub_invite_state(public.publisher_invites) from public, anon, authenticated;

-- p: { name, email, country, lang, days }. აბრუნებს { token, expires_at, replaced }: გასაღები მხოლოდ აქ ჩანს, ერთხელ.
-- იმავე სახელზე ძველი გამოუყენებელი ბმული უქმდება (replaced = true).
create function public.create_publisher_invite(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_mail text; v_country text; v_lang text; v_days integer; tok text := public.pub_new_token(); ends timestamptz; old integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad invite'; end if;
  v_name := btrim(coalesce(p ->> 'name', ''));
  v_mail := lower(btrim(coalesce(p ->> 'email', '')));
  v_country := upper(btrim(coalesce(p ->> 'country', '')));
  v_lang := coalesce(p ->> 'lang', 'en');
  if char_length(v_name) not between 2 and 80 or v_name ~ '[[:cntrl:]]'
     or (v_mail <> '' and (v_mail !~ '^[^[:space:]@<>,;"''\\]+@[^[:space:]@<>,;"''\\]+[.][^[:space:]@<>,;"''\\]+$' or char_length(v_mail) > 254))
     or v_country !~ '^([A-Z]{2})?$' or v_lang not in ('ka', 'en')
     or coalesce(p ->> 'days', '30') !~ '^[0-9]{1,2}$' then
    raise exception 'bad invite';
  end if;
  v_days := coalesce(p ->> 'days', '30')::integer;
  if v_days not between 1 and 90 then raise exception 'bad invite'; end if;
  if v_mail <> '' and exists (select 1 from public.publishers x
       where lower(x.contact_email) = v_mail and x.status in ('pending', 'approved', 'paused') and not x.is_demo) then
    raise exception 'email in use';
  end if;
  ends := now() + make_interval(days => v_days);
  update public.publisher_invites i set cancelled_at = now() where lower(i.name) = lower(v_name) and i.used_at is null and i.cancelled_at is null;
  get diagnostics old = row_count;
  insert into public.publisher_invites (hash, name, contact_email, country, lang, created_by, expires_at)
  values (public.pub_token_hash(tok), v_name, v_mail, v_country, v_lang, auth.uid(), ends);
  insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'publisher_invite', jsonb_build_object('name', v_name));
  return jsonb_build_object('token', tok, 'expires_at', ends, 'replaced', old > 0);
exception when unique_violation then
  raise exception 'bad state'; -- იმავე წამს სხვა ადმინმაც შექმნა
end $$;

create function public.cancel_publisher_invite(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.publisher_invites;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  select * into i from public.publisher_invites x where x.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if public.pub_invite_state(i) <> 'open' then raise exception 'bad state'; end if;
  update public.publisher_invites set cancelled_at = now() where id = p_id;
  insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'publisher_invite_cancel', jsonb_build_object('name', i.name));
end $$;

-- { auto, invites: [{ id, name, email, country, lang, state, by, created_at, expires_at, used_at, publisher, status }] }, ბოლო 100.
create function public.staff_publisher_invites() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'auto', (select s.invite_auto_approve from public.publisher_settings s),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'email', i.contact_email, 'country', i.country, 'lang', i.lang,
        'state', public.pub_invite_state(i), 'by', a.username, 'created_at', i.created_at, 'expires_at', i.expires_at, 'used_at', i.used_at,
        'publisher', p.name, 'status', p.status) order by i.created_at desc, i.id)
      from (select * from public.publisher_invites x order by x.created_at desc limit 100) i
      left join public.profiles a on a.id = i.created_by
      left join public.publishers p on p.id = i.publisher_id), '[]'));
end $$;

create function public.set_invite_auto_approve(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_on is null then raise exception 'bad invite'; end if;
  update public.publisher_settings set invite_auto_approve = p_on where id and invite_auto_approve <> p_on;
  if found then insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'publisher_invite_mode', jsonb_build_object('auto', p_on)); end if;
end $$;

-- ბმულის გახსნა: მხოლოდ კითხვა (მეილის სკანერები და LinkedIn ბმულს წინასწარ ხსნიან; ბმული ამით არ იხარჯება).
-- { state: open|used|expired|cancelled|invalid }; open-ზე ფორმის წინასწარი ველები, used-ზე საჯარო გვერდის მისამართი, თუ არის.
create function public.publisher_invite(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare i public.publisher_invites; st text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '{"state": "invalid"}'; end if;
  select * into i from public.publisher_invites x where x.hash = public.pub_token_hash(p_token);
  if not found then return '{"state": "invalid"}'; end if;
  st := public.pub_invite_state(i);
  return jsonb_build_object('state', st)
    || case st when 'open' then jsonb_build_object('name', i.name, 'email', i.contact_email, 'country', i.country)
               when 'used' then jsonb_build_object('slug', (select p.slug from public.publishers p where p.id = i.publisher_id and p.status = 'approved'))
               else '{}'::jsonb end;
end $$;

-- p იგივეა, რაც apply_publisher-ში. { state: 'ok', status, slug } | { state: used|expired|cancelled|invalid } |
-- { state: 'email' } (მეილი სხვა გამომცემელს აქვს) | { state: 'exists' } (ამ ანგარიშს უკვე აქვს კაბინეტი). ბმული მხოლოდ 'ok'-ზე იხარჯება.
create function public.accept_publisher_invite(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); i public.publisher_invites; n public.publishers; c jsonb; mode text; auto boolean;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '{"state": "invalid"}'; end if;
  select * into i from public.publisher_invites x where x.hash = public.pub_token_hash(p_token) for update;
  if not found then return '{"state": "invalid"}'; end if;
  if public.pub_invite_state(i) <> 'open' then return jsonb_build_object('state', public.pub_invite_state(i)); end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad publisher'; end if;
  if (p -> 'consent') is distinct from 'true'::jsonb then raise exception 'consent required'; end if;
  mode := coalesce(p ->> 'delivery', 'email');
  if mode not in ('account', 'email') then raise exception 'bad publisher'; end if;
  if mode = 'account' and me is null then raise exception 'not signed in'; end if;
  c := public.pub_clean(p);
  if mode = 'account' and exists (select 1 from public.publishers x where x.owner_id = me and x.status in ('pending', 'approved', 'paused')) then
    return '{"state": "exists"}';
  end if;
  if exists (select 1 from public.publishers x
              where lower(x.contact_email) = c ->> 'contact_email' and x.status in ('pending', 'approved', 'paused') and not x.is_demo) then
    return '{"state": "email"}';
  end if;
  -- ადმინი საკუთარი ბმულით საკუთარ თავს ვერ ამტკიცებს (020-ის წესი: საკუთარს მხოლოდ სუპერ ადმინი წყვეტს).
  auto := (select s.invite_auto_approve from public.publisher_settings s) and not (coalesce(me = i.created_by, false) and public.my_rank() < 3)
          -- მაშინვე მხოლოდ ბმულზე ჩაწერილი მეილით (კაბინეტით შემოსვლისას ანგარიშის დადასტურებული მეილიც იგივე უნდა იყოს);
          -- სხვა შემთხვევაში გუნდი ამტკიცებს.
          and (coalesce(public.my_rank(), 0) >= 3
               or (i.contact_email <> '' and i.contact_email = c ->> 'contact_email'
                   and (mode = 'email' or exists (select 1 from auth.users u where u.id = me and lower(u.email) = i.contact_email and u.email_confirmed_at is not null))));
  perform pg_advisory_xact_lock(hashtext('publisher_slug'));
  insert into public.publishers (slug, name, country, city, site, contact_email, contact_phone, about, delivery, owner_id, applicant_id,
                                 genres, platforms, stages, offers, budget, pitch_wants, response_days, games_published, lang,
                                 status, decided_by, decided_at)
  values (public.pub_free_slug(c ->> 'name'), c ->> 'name', c ->> 'country', c ->> 'city', c ->> 'site', c ->> 'contact_email',
          c ->> 'contact_phone', c ->> 'about', mode, case when mode = 'account' then me end, me,
          array(select jsonb_array_elements_text(c -> 'genres')), array(select jsonb_array_elements_text(c -> 'platforms')),
          array(select jsonb_array_elements_text(c -> 'stages')), array(select jsonb_array_elements_text(c -> 'offers')),
          c ->> 'budget', c ->> 'pitch_wants', (c ->> 'response_days')::smallint, (c ->> 'games_published')::smallint, c ->> 'lang',
          case when auto then 'approved' else 'pending' end, case when auto then i.created_by end, case when auto then now() end)
  returning * into n;
  update public.publisher_invites set used_at = now(), publisher_id = n.id, contact_email = '' where id = i.id;
  insert into public.mod_log (actor_id, action, detail)
  values (me, 'publisher_join', jsonb_build_object('publisher', n.slug, 'name', n.name, 'status', n.status));
  if auto then perform public.pitch_fanout(null, n.id, true); end if;
  return jsonb_build_object('state', 'ok', 'status', n.status, 'slug', case when auto then n.slug end);
exception when unique_violation then
  return '{"state": "email"}';
end $$;

revoke execute on function public.create_publisher_invite(jsonb), public.cancel_publisher_invite(uuid), public.staff_publisher_invites(),
  public.set_invite_auto_approve(boolean), public.publisher_invite(text), public.accept_publisher_invite(text, jsonb) from public, anon;
grant execute on function public.create_publisher_invite(jsonb), public.cancel_publisher_invite(uuid), public.staff_publisher_invites(),
  public.set_invite_auto_approve(boolean) to authenticated;
grant execute on function public.publisher_invite(text), public.accept_publisher_invite(text, jsonb) to anon, authenticated;

-- 018-ის ფუნქცია, ერთი ხაზის დამატებით: გამოუყენებელი ბმული (სახელი, მეილი) დასრულებიდან 30 დღეში იშლება.
create or replace function public.publisher_sweep() returns integer
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.pub_tokens where expires_at <= now();
  delete from public.publisher_invites i where i.used_at is null and least(i.cancelled_at, i.expires_at) < now() - interval '30 days';
  return public.pitch_fanout(null, null, true);
end $$;

-- ── წერილების რიგი ─────────────────────────────────────────────────────────
-- kind: welcome = გამომცემელს „კატალოგში ხარ“, team = გუნდს „ახალი გამომცემელია“.
-- ერთ გამომცემელზე თითო სახის წერილი ერთხელ იქმნება (შეჩერების მერე ხელახლა დამტკიცებაზე მეორედ აღარ მიდის).
create table public.publisher_letters (
  id bigint generated always as identity primary key,
  publisher_id uuid not null references public.publishers (id) on delete cascade,
  kind text not null check (kind in ('welcome', 'team')),
  state text not null default 'queued' check (state in ('queued', 'sent', 'failed')),
  tries smallint not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (publisher_id, kind)
);
create index publisher_letters_queue_idx on public.publisher_letters (id) where state = 'queued';
alter table public.publisher_letters enable row level security;
revoke all on public.publisher_letters from public, anon, authenticated;

-- 027-ის ფუნქცია, სიაში ერთი workflow-ს დამატებით.
create or replace function public.request_workflow(p_workflow text) returns text
language plpgsql security definer set search_path = '' as $$
declare tok text; st public.transfer_state;
begin
  if p_workflow not in ('game-control.yml', 'studio-letters.yml', 'publisher-letters.yml') then return 'failed'; end if;
  begin
    select s.decrypted_secret into tok from vault.decrypted_secrets s where s.name = 'github_dispatch_token' limit 1;
  exception when others then tok := null;
  end;
  tok := btrim(coalesce(tok, ''));
  if tok = '' then return 'no-token'; end if;
  begin
    select * into st from public.transfer_state t where t.id;
    perform net.http_post(
      url := format('https://api.github.com/repos/%s/actions/workflows/%s/dispatches', st.repo, p_workflow),
      body := jsonb_build_object('ref', st.ref),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || tok,
        'Accept', 'application/vnd.github+json',
        'X-GitHub-Api-Version', '2022-11-28',
        'User-Agent', 'ggi-supabase',
        'Content-Type', 'application/json'),
      timeout_milliseconds := 10000);
    return 'sent';
  exception when others then return 'failed';
  end;
end $$;

-- წერილი მხოლოდ მაშინ იქმნება, როცა ბმული გამოიყენეს და publisher_id ჩაიწერა: მაშინვე (accept_publisher_invite) ან
-- ბმულით შემოსულის ხელით დამტკიცებისას. ბმულის გარეშე ჩაწერილ გამომცემელზე წერილი არ იქმნება.
-- წერილის შეცდომა შემოსვლას ან გადაწყვეტილებას არასდროს აჩერებს. GitHub-ის გასაღების გარეშე წერილს განრიგი გაგზავნის.
create function public.queue_publisher_letters() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n public.publishers; kinds text[];
begin
  if tg_table_name = 'publisher_invites' then
    select * into n from public.publishers p where p.id = new.publisher_id;
    kinds := case n.status when 'approved' then array['welcome', 'team'] when 'pending' then array['team'] end;
  elsif old.status = 'pending' and new.status = 'approved' and exists (select 1 from public.publisher_invites i where i.publisher_id = new.id and i.used_at is not null) then
    n := new;
    kinds := array['welcome'];
  end if;
  if kinds is null or n.is_demo then return new; end if;
  begin
    insert into public.publisher_letters (publisher_id, kind) select n.id, k from unnest(kinds) k on conflict do nothing;
    perform public.request_workflow('publisher-letters.yml');
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.queue_publisher_letters() from public, anon, authenticated;
create trigger publisher_letters_joined after update of used_at on public.publisher_invites
  for each row when (old.used_at is null and new.used_at is not null) execute function public.queue_publisher_letters();
create trigger publisher_letters_decided after update of status on public.publishers for each row execute function public.queue_publisher_letters();

-- ── მეილის სკრიპტი (მხოლოდ service_role) ───────────────────────────────────
-- მხოლოდ ის, რაც ისევ მართალია: უარყოფილზე და შეჩერებულზე წერილი აღარ მიდის. კვირაზე ძველი წერილი აღარ იგზავნება.
-- ზღვარი: ბოლო 24 საათში გაგზავნილთან ერთად მაქსიმუმ 20. ჯერ გამომცემლის წერილი, მერე გუნდის.
create function public.publisher_letters_queued() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('id', l.id, 'kind', l.kind, 'lang', p.lang, 'name', p.name, 'slug', p.slug)
    || case l.kind
         when 'team' then jsonb_build_object('status', p.status, 'country', p.country, 'city', p.city, 'site', p.site,
           'genres', to_jsonb(p.genres), 'platforms', to_jsonb(p.platforms))
         else jsonb_build_object('to', p.contact_email, 'has_owner', p.owner_id is not null) end
    order by l.kind = 'team', l.id), '[]')
    from (select l.* from public.publisher_letters l join public.publishers p on p.id = l.publisher_id
   where l.state = 'queued' and l.created_at > now() - interval '7 days'
     and (p.status = 'approved' or (l.kind = 'team' and p.status = 'pending'))
   order by l.kind = 'team', l.id
   limit greatest(0, 20 - (select count(*) from public.publisher_letters s where s.sent_at > now() - interval '24 hours'))) l
    join public.publishers p on p.id = l.publisher_id
$$;
-- ვერ გაიგზავნა: რიგში რჩება, მეხუთე ცდის მერე 'failed'.
create function public.publisher_letter_done(p_id bigint, p_ok boolean) returns void
language sql security definer set search_path = '' as $$
  update public.publisher_letters l
     set tries = l.tries + 1, sent_at = case when p_ok then now() end,
         state = case when p_ok then 'sent' when l.tries >= 4 then 'failed' else 'queued' end
   where l.id = p_id and l.state = 'queued'
$$;
revoke execute on function public.publisher_letters_queued(), public.publisher_letter_done(bigint, boolean) from public, anon, authenticated;
grant execute on function public.publisher_letters_queued(), public.publisher_letter_done(bigint, boolean) to service_role;
