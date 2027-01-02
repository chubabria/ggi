-- GGI — 029: გამომცემლის მოკლე განაცხადი და წერილები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 027-ის შემდეგ (028-ზე არ არის დამოკიდებული).
-- რიგი მნიშვნელოვანია: ჯერ ეს ფაილი, მერე საიტის ახალი ვერსია. ძველი ფორმა ამ ბაზაზეც მუშაობს, ახალი ფორმა ძველ
-- ბაზაზე კი უქვეყნო განაცხადს ვერ გააგზავნის.
-- 1. ქვეყანა და „რას სთავაზობ“ არასავალდებულოა (ცარიელი ნიშნავს: არ უთქვამს). დანარჩენი წესი იგივეა, რაც 018-ში.
-- 2. წერილების რიგი: განაცხადი მოვიდა → წერილი გამომცემელს და გუნდს; დამტკიცდა → წერილი გამომცემელს.
--    აგზავნის scripts/publisher-letters.mjs (.github/workflows/publisher-letters.yml). ძველ განაცხადებზე წერილი არ იქმნება.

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

-- ── წერილების რიგი ─────────────────────────────────────────────────────────
-- kind: received = „განაცხადი მივიღეთ“, approved = „კატალოგში ხარ“, team = გუნდს „ახალი განაცხადია“.
-- ერთ გამომცემელზე თითო სახის წერილი ერთხელ იქმნება (შეჩერების მერე ხელახლა დამტკიცებაზე მეორედ აღარ მიდის).
create table public.publisher_letters (
  id bigint generated always as identity primary key,
  publisher_id uuid not null references public.publishers (id) on delete cascade,
  kind text not null check (kind in ('received', 'approved', 'team')),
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

-- წერილის შეცდომა განაცხადს ან გადაწყვეტილებას არასდროს აჩერებს. GitHub-ის გასაღების გარეშე წერილს განრიგი გაგზავნის.
create function public.queue_publisher_letters() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kinds text[];
begin
  if new.is_demo then return new; end if;
  if tg_op = 'INSERT' then
    if new.status = 'pending' then kinds := array['received', 'team']; end if;
  elsif old.status = 'pending' and new.status = 'approved' then
    kinds := array['approved'];
  end if;
  if kinds is null then return new; end if;
  begin
    insert into public.publisher_letters (publisher_id, kind) select new.id, k from unnest(kinds) k on conflict do nothing;
    perform public.request_workflow('publisher-letters.yml');
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.queue_publisher_letters() from public, anon, authenticated;
create trigger publisher_letters_new after insert on public.publishers for each row execute function public.queue_publisher_letters();
create trigger publisher_letters_decided after update of status on public.publishers for each row execute function public.queue_publisher_letters();

-- ── მეილის სკრიპტი (მხოლოდ service_role) ───────────────────────────────────
-- მხოლოდ ის, რაც ისევ მართალია: გადაწყვეტილ განაცხადზე „მივიღეთ“ აღარ მიდის. კვირაზე ძველი წერილი აღარ იგზავნება.
-- received-ს სახელი არ ახლავს: მისამართი ჯერ შეუმოწმებელია და ფორმით სხვისთვის ტექსტის გაგზავნა არ უნდა შეიძლებოდეს.
create function public.publisher_letters_queued() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('id', l.id, 'kind', l.kind, 'lang', p.lang)
    || case l.kind
         when 'team' then jsonb_build_object('name', p.name, 'country', p.country, 'city', p.city, 'site', p.site,
           'genres', to_jsonb(p.genres), 'platforms', to_jsonb(p.platforms))
         when 'approved' then jsonb_build_object('to', p.contact_email, 'name', p.name, 'slug', p.slug, 'has_owner', p.owner_id is not null)
         else jsonb_build_object('to', p.contact_email) end
    order by l.id), '[]')
    from public.publisher_letters l join public.publishers p on p.id = l.publisher_id
   where l.state = 'queued' and l.created_at > now() - interval '7 days'
     and p.status = case when l.kind = 'approved' then 'approved' else 'pending' end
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
