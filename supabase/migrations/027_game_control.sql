-- GGI — 027: თამაშების კონტროლი (/admin/games/): დაბლოკვა, დაბრუნება, კითხვა სტუდიას და მისი პასუხი.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 025-ის შემდეგ. არსებულ მონაცემს არ ცვლის.
--
-- game_blocks     თამაში, რომელიც ადმინმა კატალოგიდან დაბლოკა (მინიმუმ 2 მიზეზი). ფაილი რეპოში რჩება, საიტი აღარ აჩვენებს.
-- game_returns    აგენტის უარნათქვამი თამაში, რომელიც ადმინმა დააბრუნა: შემდეგ გაშვებაზე თავიდან შემოწმდება, მფლობელობის კითხვის გარეშე.
-- owner_names     „ეს სახელი ამ სტუდიისაა“: ადმინის დადასტურება, რომ აგენტმა ამ სახელის თამაშებიც ეძებოს.
-- studio_letters  ერთი წერილი ერთ სტუდიას ერთ სახელზე. მეილი იგზავნება მხოლოდ ადმინის დაჭერით (send_studio_letter); თავისით არაფერი იგზავნება.
--
-- საჯაროდ (აგენტისთვის და აწყობისთვის) ჩანს მხოლოდ game_decisions(): რომელი თამაშია დაბლოკილი ან დაბრუნებული. მიზეზი, შენიშვნა,
-- წერილი და მისამართი მხოლოდ ადმინს უჩანს. მიზეზების სია იგივეა, რაც src/lib/game-rules.js-ში (ტესტი ადარებს).

create table public.game_blocks (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,80}$'),
  name text not null check (char_length(name) between 1 and 120),
  reasons text[] not null check (cardinality(reasons) >= 2),
  note text not null default '' check (char_length(note) <= 500),
  blocked_by uuid references public.profiles (id) on delete set null,
  blocked_at timestamptz not null default now()
);
create table public.game_returns (
  key text primary key check (key ~ '^([0-9]{1,10}|gp:[A-Za-z0-9_.]{1,150}|itch:[a-z0-9-]{1,63}[.]itch[.]io/[a-z0-9_-]{1,100})$'),
  name text not null check (char_length(name) between 1 and 120),
  studio text not null check (studio ~ '^[a-z0-9-]{1,80}$'),
  returned_by uuid references public.profiles (id) on delete set null,
  returned_at timestamptz not null default now()
);
create table public.owner_names (
  studio text not null check (studio ~ '^[a-z0-9-]{1,80}$'),
  developer text not null check (char_length(developer) between 1 and 60 and developer !~ '[[:cntrl:]<>]'),
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key (studio, developer)
);
create table public.studio_letters (
  id uuid primary key default gen_random_uuid(),
  group_id text not null unique check (group_id ~ '^[a-z0-9-]{3,140}$'),
  studio_name text not null check (char_length(studio_name) between 1 and 120),
  developer text not null check (char_length(developer) between 1 and 200),
  games text[] not null check (cardinality(games) between 1 and 200),
  lang text not null check (lang in ('ka', 'en')),
  subject text not null check (char_length(subject) between 3 and 150),
  body text not null check (char_length(body) between 20 and 4000),
  -- ბმულის გასაღები. ტექსტად ინახება (და არა ანაბეჭდად), რადგან ერთი და იგივე ბმული რამდენიმე არხზე და შეხსენებაში მიდის.
  -- ამ გასაღებით მხოლოდ ერთ კითხვაზე პასუხი შეიძლება; ცხრილს ვერავინ კითხულობს, გარდა ქვემოთ ჩამოთვლილი ფუნქციებისა.
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  channels jsonb not null default '{}',   -- { არხი: როდის მიწერა ადმინმა }
  email_to text,
  email_state text check (email_state in ('queued', 'sent', 'failed')),
  email_kind text check (email_kind in ('first', 'reminder')),
  email_at timestamptz,                   -- ბოლო მდგომარეობის დრო
  first_sent_at timestamptz,
  reminded_at timestamptz,
  answer text check (answer in ('all', 'part', 'none')),
  answer_games text[] not null default '{}',
  answer_note text not null default '',
  answered_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.game_blocks enable row level security;
alter table public.game_returns enable row level security;
alter table public.owner_names enable row level security;
alter table public.studio_letters enable row level security;
revoke all on public.game_blocks, public.game_returns, public.owner_names, public.studio_letters from public, anon, authenticated;

-- ── დამხმარეები (კლიენტებს დაკეტილი აქვთ) ────────────────────────────────────
create function public.game_block_reasons() returns text[] language sql immutable set search_path = '' as
$$ select array['not_studio', 'not_georgian', 'not_game', 'duplicate', 'dead_page', 'wrong_data', 'dev_request', 'unfit'] $$;

-- GitHub-ის workflow-ის გაშვება, როგორც 021-ში: გასაღები Vault-იდან, შეცდომა არასდროს აჩერებს გადაწყვეტილებას.
-- გასაღების გარეშე ან შეცდომაზე იგივე workflow განრიგით მაინც ეშვება. ერთდროულ გაშვებებს GitHub რიგში აყენებს.
create function public.request_workflow(p_workflow text) returns text
language plpgsql security definer set search_path = '' as $$
declare tok text; st public.transfer_state;
begin
  if p_workflow not in ('game-control.yml', 'studio-letters.yml') then return 'failed'; end if;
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

create function public.letter_json(l public.studio_letters) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'group', l.group_id, 'token', l.token, 'lang', l.lang, 'subject', l.subject, 'body', l.body,
    'channels', l.channels, 'email_to', l.email_to, 'email_state', l.email_state, 'email_kind', l.email_kind, 'email_at', l.email_at,
    'first_sent_at', l.first_sent_at, 'reminded_at', l.reminded_at, 'answer', l.answer, 'answer_games', l.answer_games,
    'answer_note', l.answer_note, 'answered_at', l.answered_at, 'created_at', l.created_at)
$$;
revoke execute on function public.game_block_reasons(), public.request_workflow(text), public.letter_json(public.studio_letters) from public, anon, authenticated;

-- ── რას კითხულობს აწყობა და აგენტი (საჯარო გასაღებით) ───────────────────────────
create function public.game_decisions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'blocked', coalesce((select jsonb_agg(b.slug order by b.slug) from public.game_blocks b), '[]'),
    'returned', coalesce((select jsonb_agg(jsonb_build_object('key', r.key, 'studio', r.studio, 'at', r.returned_at) order by r.key) from public.game_returns r), '[]'),
    'names', coalesce((select jsonb_agg(jsonb_build_object('studio', o.studio, 'developer', o.developer) order by o.studio, o.developer) from public.owner_names o), '[]'))
$$;

-- ── ადმინის გვერდი ──────────────────────────────────────────────────────────
create function public.game_control() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'name', b.name, 'reasons', b.reasons, 'note', b.note, 'at', b.blocked_at,
        'by', coalesce(nullif(p.display_name, ''), p.username)) order by b.blocked_at desc)
      from public.game_blocks b left join public.profiles p on p.id = b.blocked_by), '[]'),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'studio', r.studio, 'at', r.returned_at) order by r.returned_at desc)
      from public.game_returns r), '[]'),
    'names', coalesce((select jsonb_agg(jsonb_build_object('studio', o.studio, 'developer', o.developer)) from public.owner_names o), '[]'),
    'letters', coalesce((select jsonb_agg(public.letter_json(l) order by l.created_at) from public.studio_letters l), '[]'));
end $$;

create function public.block_game(p_slug text, p_name text, p_reasons text[], p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare picked text[]; nm text := btrim(coalesce(p_name, '')); nt text := btrim(coalesce(p_note, ''));
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9-]{1,80}$' or char_length(nm) not between 1 and 120 then raise exception 'bad game'; end if;
  if char_length(nt) > 500 then raise exception 'too long'; end if;
  select coalesce(array_agg(distinct r), '{}') into picked from unnest(coalesce(p_reasons, '{}')) r;
  if not (picked <@ public.game_block_reasons()) then raise exception 'bad reason'; end if;
  if cardinality(picked) < 2 then raise exception 'need two reasons'; end if;
  insert into public.game_blocks (slug, name, reasons, note, blocked_by) values (p_slug, nm, picked, nt, auth.uid())
    on conflict (slug) do nothing;
  if not found then return 'already'; end if;
  insert into public.mod_log (actor_id, action, detail)
    values (auth.uid(), 'game_block', jsonb_build_object('game', nm, 'slug', p_slug, 'reasons', to_jsonb(picked)));
  return public.request_workflow('game-control.yml');
end $$;

create function public.unblock_game(p_slug text) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.game_blocks;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  delete from public.game_blocks g where g.slug = p_slug returning g.* into b;
  if not found then return 'already'; end if;
  insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'game_unblock', jsonb_build_object('game', b.name, 'slug', b.slug));
  return public.request_workflow('game-control.yml');
end $$;

-- p_games: [{ key, name }]. p_developer: თუ ადმინი ადასტურებს, რომ სახელი სტუდიისაა; null, თუ მხოლოდ თამაშს აბრუნებს.
create function public.return_games(p_studio text, p_games jsonb, p_developer text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare g jsonb; n integer := 0; k text; nm text;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if coalesce(p_studio, '') !~ '^[a-z0-9-]{1,80}$' or p_games is null or jsonb_typeof(p_games) <> 'array' or jsonb_array_length(p_games) not between 1 and 200 then
    raise exception 'bad game';
  end if;
  for g in select * from jsonb_array_elements(p_games) loop
    k := g ->> 'key'; nm := btrim(coalesce(g ->> 'name', ''));
    if coalesce(k, '') !~ '^([0-9]{1,10}|gp:[A-Za-z0-9_.]{1,150}|itch:[a-z0-9-]{1,63}[.]itch[.]io/[a-z0-9_-]{1,100})$' or char_length(nm) not between 1 and 120 then
      raise exception 'bad game';
    end if;
    insert into public.game_returns (key, name, studio, returned_by) values (k, nm, p_studio, auth.uid())
      on conflict (key) do update set name = excluded.name, studio = excluded.studio, returned_by = excluded.returned_by, returned_at = now();
    n := n + 1;
  end loop;
  if p_developer is not null then
    if char_length(btrim(p_developer)) not between 1 and 60 or p_developer ~ '[[:cntrl:]<>]' then raise exception 'bad name'; end if;
    insert into public.owner_names (studio, developer, confirmed_by) values (p_studio, btrim(p_developer), auth.uid()) on conflict do nothing;
  end if;
  insert into public.mod_log (actor_id, action, detail)
    values (auth.uid(), 'game_return', jsonb_build_object('game', case when n = 1 then nm end, 'studio', p_studio, 'n', n, 'developer', p_developer));
  return public.request_workflow('game-control.yml');
end $$;

create function public.undo_return(p_keys text[], p_studio text default null, p_developer text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  delete from public.game_returns r where r.key = any (coalesce(p_keys, '{}'));
  get diagnostics n = row_count;
  if p_developer is not null then delete from public.owner_names o where o.studio = p_studio and o.developer = btrim(p_developer); end if;
  if n = 0 then return 'already'; end if;
  insert into public.mod_log (actor_id, action, detail) values (auth.uid(), 'game_return_undo', jsonb_build_object('n', n));
  return public.request_workflow('game-control.yml');
end $$;

-- წერილის შენახვა: პირველად ქმნის ბმულს, მერე იმავე ბმულით ანახლებს ტექსტს. არაფერს აგზავნის.
-- პასუხის ბმულის ადგილი ტექსტში არის {link}: მის გარეშე სტუდია ვერ გვიპასუხებს, ამიტომ სავალდებულოა.
create function public.save_studio_letter(p_group text, p_studio_name text, p_developer text, p_games text[], p_lang text, p_subject text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.studio_letters;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if position('{link}' in coalesce(p_body, '')) = 0 then raise exception 'no link'; end if;
  if coalesce(p_subject, '') ~ '[[:cntrl:]]' then raise exception 'bad subject'; end if;
  insert into public.studio_letters (group_id, studio_name, developer, games, lang, subject, body, created_by)
  values (p_group, btrim(p_studio_name), btrim(p_developer), p_games, p_lang, btrim(p_subject), btrim(p_body), auth.uid())
  on conflict (group_id) do update set games = excluded.games, lang = excluded.lang, subject = excluded.subject, body = excluded.body
  returning * into l;
  return public.letter_json(l);
end $$;

-- ადმინმა დააჭირა „გაგზავნე“ ან „შეახსენე“: წერილი რიგში დგება და workflow აგზავნის. დღეში მაქსიმუმ 20.
create function public.send_studio_letter(p_id uuid, p_to text) returns text
language plpgsql security definer set search_path = '' as $$
declare l public.studio_letters; addr text := lower(btrim(coalesce(p_to, ''))); k text;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if char_length(addr) > 200 or addr !~ '^[a-z0-9._%+-]+@[a-z0-9-]+([.][a-z0-9-]+)*[.][a-z]{2,}$' then raise exception 'bad email'; end if;
  select * into l from public.studio_letters s where s.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if l.answered_at is not null then raise exception 'answered'; end if;
  if l.email_state = 'queued' then return 'already'; end if;
  -- პირველი წერილი ერთხელ მიდის; მეორე მხოლოდ შეხსენებაა, ერთხელ და 7 დღის მერე. ვერგაგზავნილი თავიდან იგზავნება.
  if l.first_sent_at is null then k := 'first';
  elsif l.reminded_at is not null then raise exception 'already reminded';
  elsif l.first_sent_at > now() - interval '7 days' then raise exception 'too soon';
  else k := 'reminder'; end if;
  if (select count(*) from public.mod_log m where m.action = 'letter_send' and m.created_at > now() - interval '1 day') >= 20 then raise exception 'rate limited'; end if;
  update public.studio_letters s set email_to = addr, email_state = 'queued', email_kind = k, email_at = now() where s.id = p_id;
  insert into public.mod_log (actor_id, action, detail)
    values (auth.uid(), 'letter_send', jsonb_build_object('game', l.studio_name, 'developer', l.developer, 'kind', k));
  return public.request_workflow('studio-letters.yml');
end $$;

-- ადმინმა სხვა პლატფორმაზე თვითონ მიწერა (ტექსტი დააკოპირა და გვერდი გახსნა).
create function public.mark_letter_channel(p_id uuid, p_channel text, p_sent boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.studio_letters;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_channel is null or p_channel not in ('discord', 'facebook', 'linkedin', 'instagram', 'telegram', 'x', 'form') then raise exception 'bad channel'; end if;
  update public.studio_letters s
     set channels = case when p_sent then s.channels || jsonb_build_object(p_channel, now()) else s.channels - p_channel end
   where s.id = p_id returning * into l;
  if not found then raise exception 'not found'; end if;
  return public.letter_json(l);
end $$;

-- ── სტუდიის პასუხი ბმულით (ანგარიშის გარეშე) ─────────────────────────────────
create function public.studio_question(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.studio_letters;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '{"state": "invalid"}'; end if;
  select * into l from public.studio_letters s where s.token = p_token;
  if not found then return '{"state": "invalid"}'; end if;
  return jsonb_build_object('state', case when l.answered_at is null then 'open' else 'answered' end,
    'studio', l.studio_name, 'developer', l.developer, 'games', l.games, 'answer', l.answer);
end $$;

-- პასუხის შეცვლა 30 დღე შეიძლება (შეცდომით დაჭერა). პასუხი კატალოგს თავისით არ ცვლის: გადაწყვეტს ადმინი.
create function public.answer_studio_question(p_token text, p_reply text, p_games text[] default '{}', p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare l public.studio_letters; mine text[];
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select * into l from public.studio_letters s where s.token = p_token for update;
  if not found then return 'invalid'; end if;
  if l.answered_at < now() - interval '30 days' then return 'expired'; end if;
  if p_reply is null or p_reply not in ('all', 'part', 'none') then raise exception 'bad answer'; end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'too long'; end if;
  select coalesce(array_agg(g), '{}') into mine from unnest(l.games) g where g = any (coalesce(p_games, '{}'));
  if p_reply = 'part' and cardinality(mine) = 0 and btrim(coalesce(p_note, '')) = '' then raise exception 'which games'; end if;
  update public.studio_letters s set answer = p_reply, answer_games = case when p_reply = 'part' then mine else '{}' end,
         answer_note = btrim(coalesce(p_note, '')), answered_at = coalesce(s.answered_at, now()) where s.id = l.id;
  return 'ok';
end $$;

-- ── მეილის სკრიპტი (მხოლოდ service_role) ─────────────────────────────────────
create function public.letters_queued() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'to', l.email_to, 'kind', l.email_kind, 'at', extract(epoch from l.email_at)::bigint, 'lang', l.lang, 'subject', l.subject, 'body', l.body, 'token', l.token) order by l.email_at), '[]')
    from public.studio_letters l where l.email_state = 'queued'
$$;
create function public.letter_emailed(p_id uuid, p_ok boolean) returns void
language sql security definer set search_path = '' as $$
  update public.studio_letters l set email_state = case when p_ok then 'sent' else 'failed' end, email_at = now(),
         first_sent_at = case when p_ok and l.email_kind = 'first' then now() else l.first_sent_at end,
         reminded_at = case when p_ok and l.email_kind = 'reminder' then now() else l.reminded_at end
   where l.id = p_id and l.email_state = 'queued'
$$;

revoke execute on function
  public.game_control(), public.block_game(text, text, text[], text), public.unblock_game(text), public.return_games(text, jsonb, text),
  public.undo_return(text[], text, text), public.save_studio_letter(text, text, text, text[], text, text, text),
  public.send_studio_letter(uuid, text), public.mark_letter_channel(uuid, text, boolean) from public, anon;
grant execute on function
  public.game_control(), public.block_game(text, text, text[], text), public.unblock_game(text), public.return_games(text, jsonb, text),
  public.undo_return(text[], text, text), public.save_studio_letter(text, text, text, text[], text, text, text),
  public.send_studio_letter(uuid, text), public.mark_letter_channel(uuid, text, boolean) to authenticated;
revoke execute on function public.game_decisions(), public.studio_question(text), public.answer_studio_question(text, text, text[], text) from public;
grant execute on function public.game_decisions(), public.studio_question(text), public.answer_studio_question(text, text, text[], text) to anon, authenticated, service_role;
revoke execute on function public.letters_queued(), public.letter_emailed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.letters_queued(), public.letter_emailed(uuid, boolean) to service_role;
