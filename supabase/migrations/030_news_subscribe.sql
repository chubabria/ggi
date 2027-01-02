-- GGI — 030: GGI-ის სიახლეების გამოწერა პირადი ბმულით (/subscribe/, /en/subscribe/).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 018-ის შემდეგ (029-ზე არ არის დამოკიდებული).
-- 1. ბმული ხელმოწერილია: მისამართი, ენა და ვადა თვითონ ბმულშია, ბაზაში არაფერი იწერება. ვინც ღილაკს არ დააჭირა, მასზე
--    ჩანაწერი არ არსებობს. ბმულის გახსნა მხოლოდ კითხულობს.
-- 2. თანხმობა: მისამართი, თემა, ენა, დრო და ზუსტად ის წინადადება, რომელიც გვერდზე ეწერა.
-- 3. ახლა ერთი თემაა (news). ახალ თემას (მაგ. თამაში) თავისი ჩანაწერი აქვს mail_topics-ში და თავისი მონიშვნა გვერდზე:
--    ძველი თანხმობა მასზე არ ვრცელდება.
-- 4. გაუქმება: არსებული unsubscribe(uuid) ამ გამოწერასაც აუქმებს, მაშინვე.
-- 5. ამ ფაილს წერილის გაგზავნა არ შეუძლია და გამოწერაზე წერილი არ იგზავნება.

create table public.mail_topics (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{1,30}$'),
  sort smallint not null default 0,
  active boolean not null default true,
  title_ka text not null, title_en text not null,
  -- რას მიიღებს, რა სიხშირით და ვისგან: ერთი წინადადება. შეცვლა ძველ თანხმობას არ ცვლის (იქ თავისი ტექსტი წერია).
  sentence_ka text not null check (char_length(sentence_ka) between 20 and 400),
  sentence_en text not null check (char_length(sentence_en) between 20 and 400)
);
insert into public.mail_topics (id, title_ka, title_en, sentence_ka, sentence_en) values
  ('news', 'GGI-ის სიახლეები', 'GGI news',
   'GGI (ggi.ge) ამ მისამართზე გამოგიგზავნის სიახლეებს ქართულ თამაშებზე, სტუდიებსა და ივენთებზე, თვეში მაქსიმუმ ერთხელ.',
   'GGI (ggi.ge) will send news about Georgian games, studios and events to this address, once a month at most.');

-- ბმულების ხელმოწერის გასაღები: 64 შემთხვევითი ბაიტი, იქმნება აქვე და ბაზიდან არ გადის.
-- ყველა გაგზავნილი ბმულის ერთად გაუქმება: update public.mail_link_key set key = <ახალი 64 ბაიტი>;
create table public.mail_link_key (
  id boolean primary key default true check (id),
  key bytea not null check (octet_length(key) = 64)
);
insert into public.mail_link_key (key) values (
  sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')) || sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')));

create table public.mail_consents (
  id bigint generated always as identity primary key,
  email text not null check (email = lower(email) and char_length(email) between 6 and 254),
  topic text not null references public.mail_topics (id),
  lang text not null check (lang in ('ka', 'en')),
  sentence text not null,
  consented_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  token uuid not null unique default gen_random_uuid() -- გაუქმების ბმულის გასაღები
);
create unique index mail_consents_active_idx on public.mail_consents (email, topic) where withdrawn_at is null;
create index mail_consents_email_idx on public.mail_consents (email);

alter table public.mail_topics enable row level security;
alter table public.mail_link_key enable row level security;
alter table public.mail_consents enable row level security;
revoke all on public.mail_topics, public.mail_link_key, public.mail_consents from public, anon, authenticated;

-- ── ხელმოწერა ──────────────────────────────────────────────────────────────
-- HMAC-SHA256 (RFC 2104), პირველი 128 ბიტი.
create function public.mail_sign(p_body text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare k bytea; i bytea; o bytea;
begin
  select x.key into strict k from public.mail_link_key x;
  i := k; o := k;
  for n in 0..63 loop
    i := set_byte(i, n, get_byte(k, n) # 54);
    o := set_byte(o, n, get_byte(k, n) # 92);
  end loop;
  return left(encode(sha256(o || sha256(i || convert_to('subscribe:' || p_body, 'UTF8'))), 'hex'), 32);
end $$;

-- ბმულის გასაღები: base64url('<ენა>|<ვადა, წამი>|<მისამართი>') || '.' || ხელმოწერა.
create function public.mail_link_make(p_email text, p_lang text, p_until timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare body text;
begin
  body := encode(convert_to(p_lang || '|' || floor(extract(epoch from p_until))::bigint || '|' || p_email, 'UTF8'), 'base64');
  body := translate(body, '+/=' || chr(10), '-_');
  return body || '.' || public.mail_sign(body);
end $$;

-- null = ბმული არასწორია; სხვა შემთხვევაში { email, expired }. ტექსტი მხოლოდ ხელმოწერის შემოწმების მერე იშლება.
create function public.mail_link_read(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare body text; raw text;
begin
  if p_token is null or char_length(p_token) > 500 or p_token !~ '^[A-Za-z0-9_-]{12,}[.][0-9a-f]{32}$' then return null; end if;
  body := split_part(p_token, '.', 1);
  if sha256(convert_to(public.mail_sign(body), 'UTF8')) <> sha256(convert_to(split_part(p_token, '.', 2), 'UTF8')) then return null; end if;
  raw := convert_from(decode(rpad(translate(body, '-_', '+/'), ((char_length(body) + 3) / 4) * 4, '='), 'base64'), 'UTF8');
  return jsonb_build_object('email', substr(raw, strpos(substr(raw, 4), '|') + 4), 'expired', to_timestamp(split_part(raw, '|', 2)::bigint) <= now());
end $$;
revoke execute on function public.mail_sign(text), public.mail_link_make(text, text, timestamptz), public.mail_link_read(text) from public, anon, authenticated;

-- ── გუნდი: ბმულები სიაზე ───────────────────────────────────────────────────
-- p_emails: მაქსიმუმ 200. აბრუნებს სიას იმავე რიგით: { email, state, token }.
-- state: new (token აქვს) | subscribed (უკვე გამოწერილია) | left (გააუქმა: აღარ ვწერთ) | bad (მისამართი არასწორია) | repeat.
-- მისამართები არ ინახება: ჟურნალში მხოლოდ რაოდენობა იწერება.
create function public.create_news_links(p_emails text[], p_lang text default 'en', p_days integer default 60) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text; seen text[] := '{}'; res jsonb := '[]'; st text; made integer := 0; ends timestamptz;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_emails is null or cardinality(p_emails) not between 1 and 200 or p_lang is null or p_lang not in ('ka', 'en')
     or p_days is null or p_days not between 1 and 90 then raise exception 'bad list'; end if;
  delete from public.mail_consents c where c.withdrawn_at < now() - interval '1 year';
  ends := now() + make_interval(days => p_days);
  foreach e in array p_emails loop
    e := lower(btrim(coalesce(e, '')));
    st := case
      when char_length(e) not between 6 and 254 or e !~ '^[^[:space:][:cntrl:]@<>,;|"''\\]+@[^[:space:][:cntrl:]@<>,;|"''\\]+[.][^[:space:][:cntrl:]@<>,;|"''\\]+$' then 'bad'
      when e = any (seen) then 'repeat'
      when exists (select 1 from public.mail_consents c where c.email = e and c.topic = 'news' and c.withdrawn_at is null) then 'subscribed'
      when exists (select 1 from public.mail_consents c where c.email = e and c.topic = 'news') then 'left'
      else 'new' end;
    seen := seen || e;
    if st = 'new' then made := made + 1; end if;
    res := res || jsonb_build_array(jsonb_build_object('email', left(e, 254), 'state', st)
      || case when st = 'new' then jsonb_build_object('token', public.mail_link_make(e, p_lang, ends)) else '{}'::jsonb end);
  end loop;
  insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'news_links', jsonb_build_object('n', made));
  return jsonb_build_object('expires_at', ends, 'links', res);
end $$;

-- ვინ გამოიწერა: მხოლოდ თანხმობის ჩანაწერი, ანგარიშებთან კავშირის გარეშე. ბოლო 5000.
create function public.staff_news_consents() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', c.email, 'topic', c.topic, 'title', t.title_ka, 'lang', c.lang, 'sentence', c.sentence,
      'consented_at', c.consented_at, 'withdrawn_at', c.withdrawn_at) order by c.id desc)
    from (select * from public.mail_consents x order by x.id desc limit 5000) c join public.mail_topics t on t.id = c.topic), '[]');
end $$;

-- ── საჯარო: ბმულის გახსნა და გამოწერა ─────────────────────────────────────
-- მხოლოდ კითხვა. { state: 'invalid' | 'expired' } ან { state: 'open', email, topics: [{ id, title, sentence, leave }] }.
-- leave: თუ თემა უკვე გამოწერილია, მისი გაუქმების გასაღები; სხვა შემთხვევაში null.
create function public.news_link(p_token text, p_lang text default 'en') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l jsonb := public.mail_link_read(p_token); ka boolean := coalesce(p_lang, 'en') = 'ka'; list jsonb;
begin
  if l is null then return '{"state": "invalid"}'; end if;
  if (l ->> 'expired')::boolean then return '{"state": "expired"}'; end if;
  select jsonb_agg(jsonb_build_object('id', t.id, 'title', case when ka then t.title_ka else t.title_en end,
        'sentence', case when ka then t.sentence_ka else t.sentence_en end, 'leave', c.token) order by t.sort, t.id) into list
      from public.mail_topics t
      left join public.mail_consents c on c.topic = t.id and c.email = l ->> 'email' and c.withdrawn_at is null
     where t.active
       -- ერთ საათზე ადრე გაუქმებულ თემას ეს ბმული აღარ სთავაზობს (იხ. news_subscribe).
       and (c.token is not null or not exists (select 1 from public.mail_consents w
             where w.email = l ->> 'email' and w.topic = t.id and w.withdrawn_at < now() - interval '1 hour'));
  if list is null and exists (select 1 from public.mail_topics t where t.active) then return '{"state": "expired"}'; end if;
  return jsonb_build_object('state', 'open', 'email', l ->> 'email', 'topics', coalesce(list, '[]'));
end $$;

-- p_topics: [{ id, sentence }]: რაც ადამიანმა აირჩია და ზუსტად რა ეწერა. თუ ტექსტი ამასობაში შეიცვალა: { state: 'changed' }, არაფერი იწერება.
-- { state: 'ok', leave: { <თემა>: <გაუქმების გასაღები> } } | { state: invalid | expired | changed }.
create function public.news_subscribe(p_token text, p_lang text, p_topics jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l jsonb := public.mail_link_read(p_token); mail text; x jsonb; t public.mail_topics; line text; res jsonb := '{}';
begin
  if l is null then return '{"state": "invalid"}'; end if;
  if (l ->> 'expired')::boolean then return '{"state": "expired"}'; end if;
  if p_lang is null or p_lang not in ('ka', 'en') or p_topics is null or jsonb_typeof(p_topics) <> 'array'
     or jsonb_array_length(p_topics) not between 1 and 10 then raise exception 'bad topics'; end if;
  mail := l ->> 'email';
  perform pg_advisory_xact_lock(hashtext('news:' || mail));
  for x in select * from jsonb_array_elements(p_topics) loop
    select * into t from public.mail_topics m where m.id = x ->> 'id' and m.active;
    line := case when p_lang = 'ka' then t.sentence_ka else t.sentence_en end;
    if t.id is null or (x ->> 'sentence') is distinct from line then return '{"state": "changed"}'; end if;
  end loop;
  -- ერთი და იგივე ბმულით ჩართვა-გამორთვის გაუთავებლად გამეორება ცხრილს ვერ გაავსებს.
  if (select count(*) from public.mail_consents c where c.email = mail) >= 30 then raise exception 'too many'; end if;
  -- ვინც თემა გააუქმა, იმავე ბმულით ერთ საათში შეუძლია გადაიფიქროს; მერე ძველი ბმული ამ თემაზე აღარ მოქმედებს.
  if exists (select 1 from public.mail_consents c join jsonb_array_elements(p_topics) y on c.topic = y ->> 'id'
              where c.email = mail and c.withdrawn_at < now() - interval '1 hour') then return '{"state": "expired"}'; end if;
  for x in select * from jsonb_array_elements(p_topics) loop
    insert into public.mail_consents (email, topic, lang, sentence) values (mail, x ->> 'id', p_lang, x ->> 'sentence') on conflict do nothing;
    res := res || jsonb_build_object(x ->> 'id', (select c.token from public.mail_consents c where c.email = mail and c.topic = x ->> 'id' and c.withdrawn_at is null));
  end loop;
  return jsonb_build_object('state', 'ok', 'leave', res);
end $$;

-- schema.sql-ის ფუნქცია, ერთი ნაბიჯის დამატებით: თუ გასაღები სტუდიის გამოწერის არ არის, GGI-ის გამოწერას აუქმებს.
-- ჩანაწერი რჩება (როდის დაგვთანხმდა და როდის გააუქმა) და ერთ წელში იშლება.
create or replace function public.unsubscribe(t uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.studio_follows where token = t;
  get diagnostics n = row_count;
  if n = 0 then
    update public.mail_consents c set withdrawn_at = now() where c.token = t and c.withdrawn_at is null;
    get diagnostics n = row_count;
  end if;
  return n > 0;
end $$;

-- ── მეილის სკრიპტი (მხოლოდ service_role) ───────────────────────────────────
-- ვის შეიძლება ახლა მივწეროთ ამ თემაზე. გაუქმებული აქ აღარ ჩანს. წერილს აწყობს scripts/lib/news-mail.mjs.
create function public.news_recipients(p_topic text default 'news') returns table (email text, lang text, token uuid)
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.mail_consents c where c.withdrawn_at < now() - interval '1 year';
  return query select c.email, c.lang, c.token from public.mail_consents c
    join public.mail_topics t on t.id = c.topic and t.active
   where c.topic = p_topic and c.withdrawn_at is null order by c.id;
end $$;

revoke execute on function public.create_news_links(text[], text, integer), public.staff_news_consents(), public.news_link(text, text),
  public.news_subscribe(text, text, jsonb), public.news_recipients(text) from public, anon, authenticated;
grant execute on function public.create_news_links(text[], text, integer), public.staff_news_consents() to authenticated;
grant execute on function public.news_link(text, text), public.news_subscribe(text, text, jsonb) to anon, authenticated;
grant execute on function public.news_recipients(text) to service_role;
