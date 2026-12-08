-- GGI — 006: ჯილდოები. ნამდვილი პრიზები (თამაშის გასაღები, ბეტაზე წვდომა და სხვა), რომლებსაც გუნდი ამატებს.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 005-ის შემდეგ.
-- ორი ტიპი: 'claim' (ვინც პირობას აკმაყოფილებს, იღებს, სანამ მარაგია) და 'raffle' (მსურველები ეწერებიან,
-- გამარჯვებულებს ბაზა შემთხვევით ირჩევს). ქულა არ იხარჯება: ის მხოლოდ კარს ხსნის (min_points = დონის ზღვარი,
-- min_month = ამ თვეში დაგროვებული ქულა). ცხრილებს პირდაპირ ვერავინ კითხულობს და ვერ წერს: მხოლოდ ფუნქციები.
-- გასაღებს (code) ხედავს მხოლოდ ის, ვინც მოიგო. გამარჯვებულების სახელები საჯაროა.

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '' check (char_length(description) <= 600),
  sponsor text check (sponsor is null or char_length(btrim(sponsor)) between 2 and 60),
  kind text not null check (kind in ('claim', 'raffle')),
  quantity integer not null check (quantity between 1 and 500),
  min_points integer not null default 0 check (min_points between 0 and 100000),
  min_month integer not null default 0 check (min_month between 0 and 10000),
  winner_note text not null default '' check (char_length(winner_note) <= 400),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  closes_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

-- გათამაშებაში ჩაწერილები.
create table public.reward_entries (
  reward_id uuid not null references public.rewards (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reward_id, user_id)
);

-- ვინ რა მიიღო. ანგარიშის წაშლისას ჩანაწერი რჩება (ადგილი დაკავებულია), სახელი ქრება.
create table public.reward_wins (
  id bigint generated always as identity primary key,
  reward_id uuid not null references public.rewards (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  code text,
  created_at timestamptz not null default now(),
  unique (reward_id, user_id)
);

-- ჯერ გაუცემელი გასაღებები. გაცემისას გასაღები აქედან იშლება და reward_wins.code-ში გადადის.
create table public.reward_codes (
  id bigint generated always as identity primary key,
  reward_id uuid not null references public.rewards (id) on delete cascade,
  code text not null check (char_length(code) between 1 and 200),
  unique (reward_id, code)
);

alter table public.rewards enable row level security;
alter table public.reward_entries enable row level security;
alter table public.reward_wins enable row level security;
alter table public.reward_codes enable row level security;
revoke all on public.rewards, public.reward_entries, public.reward_wins, public.reward_codes from anon, authenticated;

-- ── შიდა დამხმარეები ──────────────────────────────────────────────────────
-- აკმაყოფილებს თუ არა წევრი პირობას. null = კი; 'staff' = ჯილდოებს თვითონ მართავს (ადმინი და ზემოთ ვერ იღებს);
-- 'points' = დონე არ ჰყოფნის; 'month' = ამ თვეში საკმარისად აქტიური არ ყოფილა.
create function public.reward_gate(need_points integer, need_month integer, uid uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select public.role_rank(p.role) from public.profiles p where p.id = uid) >= 2 then return 'staff'; end if;
  if need_points > 0 and coalesce((select s.points from public.profile_stats s where s.id = uid), 0) < need_points then return 'points'; end if;
  if need_month > 0 and coalesce((select r.points from public.ranking('month') r where r.id = uid), 0) < need_month then return 'month'; end if;
  return null;
end $$;

-- იღებს ერთ თავისუფალ გასაღებს (თუ არის) და მარაგიდან შლის.
create function public.reward_take_code(rid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  delete from public.reward_codes k
   where k.id = (select k2.id from public.reward_codes k2 where k2.reward_id = rid order by k2.id limit 1 for update skip locked)
  returning k.code into c;
  return c;
end $$;
revoke execute on function public.reward_gate(integer, integer, uuid), public.reward_take_code(uuid) from public, anon, authenticated;

-- ── წევრის მოქმედებები ────────────────────────────────────────────────────
-- 'claim' ტიპის ჯილდოს აღება. პასუხი: 'ok' · 'unknown' · 'closed' · 'already' · 'gone' (მარაგი ამოიწურა)
-- · 'staff' · 'points' · 'month'.
create function public.claim_reward(rid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.rewards; why text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into r from public.rewards w where w.id = rid for update;
  if not found or r.kind <> 'claim' then return 'unknown'; end if;
  if r.status <> 'open' or (r.closes_at is not null and r.closes_at <= now()) then return 'closed'; end if;
  if exists (select 1 from public.reward_wins w where w.reward_id = rid and w.user_id = me) then return 'already'; end if;
  if (select count(*) from public.reward_wins w where w.reward_id = rid) >= r.quantity then return 'gone'; end if;
  why := public.reward_gate(r.min_points, r.min_month, me);
  if why is not null then return why; end if;
  insert into public.reward_wins (reward_id, user_id, code) values (rid, me, public.reward_take_code(rid));
  if (select count(*) from public.reward_wins w where w.reward_id = rid) >= r.quantity then
    update public.rewards set status = 'done', ended_at = now() where id = rid;
  end if;
  return 'ok';
end $$;

-- გათამაშებაში ჩაწერა. პასუხი: 'ok' · 'unknown' · 'closed' · 'already' · 'staff' · 'points' · 'month'.
create function public.enter_reward(rid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.rewards; why text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into r from public.rewards w where w.id = rid for share;
  if not found or r.kind <> 'raffle' then return 'unknown'; end if;
  if r.status <> 'open' or (r.closes_at is not null and r.closes_at <= now()) then return 'closed'; end if;
  if exists (select 1 from public.reward_entries e where e.reward_id = rid and e.user_id = me) then return 'already'; end if;
  why := public.reward_gate(r.min_points, r.min_month, me);
  if why is not null then return why; end if;
  insert into public.reward_entries (reward_id, user_id) values (rid, me) on conflict do nothing;
  return 'ok';
end $$;

-- გათამაშებიდან ამოწერა, სანამ ის ღიაა. true = ამოიწერა.
create function public.leave_reward(rid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.reward_entries e
   where e.reward_id = rid and e.user_id = auth.uid()
     and exists (select 1 from public.rewards w where w.id = rid and w.status = 'open');
  return found;
end $$;

-- ── გუნდის მოქმედებები (ადმინი და ზემოთ) ──────────────────────────────────
create function public.create_reward(p_title text, p_description text, p_sponsor text, p_kind text, p_quantity integer,
  p_min_points integer default 0, p_min_month integer default 0, p_winner_note text default '', p_closes_at timestamptz default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_closes_at is not null and p_closes_at <= now() then raise exception 'bad reward'; end if;
  begin
    insert into public.rewards (title, description, sponsor, kind, quantity, min_points, min_month, winner_note, closes_at, created_by)
    values (btrim(p_title), coalesce(btrim(p_description), ''), nullif(btrim(p_sponsor), ''), p_kind, p_quantity,
            coalesce(p_min_points, 0), coalesce(p_min_month, 0), coalesce(btrim(p_winner_note), ''), p_closes_at, auth.uid())
    returning id into new_id;
  exception when check_violation or not_null_violation then
    raise exception 'bad reward';
  end;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'reward_create', jsonb_build_object('reward', btrim(p_title), 'kind', p_kind, 'quantity', p_quantity));
  return new_id;
end $$;

-- გასაღებების დამატება ღია ჯილდოზე. გასაღებები ჯამში რაოდენობას ვერ გადააჭარბებს. ჟურნალში იწერება მხოლოდ რიცხვი.
create function public.add_reward_codes(rid uuid, codes text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.rewards; clean text[]; added integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  select * into r from public.rewards w where w.id = rid for update;
  if not found then raise exception 'not found'; end if;
  if r.status <> 'open' then raise exception 'already ended'; end if;
  select coalesce(array_agg(distinct btrim(c)), '{}') into clean from unnest(coalesce(codes, '{}')) c where btrim(c) <> '';
  if cardinality(clean) = 0 or exists (select 1 from unnest(clean) c where char_length(c) > 200) then raise exception 'bad code'; end if;
  if (select count(*) from public.reward_wins w where w.reward_id = rid)
   + (select count(*) from public.reward_codes k where k.reward_id = rid and k.code <> all (clean))
   + cardinality(clean) > r.quantity then raise exception 'too many codes'; end if;
  insert into public.reward_codes (reward_id, code) select rid, c from unnest(clean) c on conflict do nothing;
  get diagnostics added = row_count;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'reward_codes', jsonb_build_object('reward', r.title, 'added', added));
  return added;
end $$;

-- გათამაშება: ბაზა შემთხვევით ირჩევს ჩაწერილებიდან. ეშვება ერთხელ; შედეგს ვერავინ ცვლის. აბრუნებს გამარჯვებულების რაოდენობას.
create function public.draw_reward(rid uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.rewards; u uuid; entrants integer; n integer := 0; unused integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  select * into r from public.rewards w where w.id = rid for update;
  if not found or r.kind <> 'raffle' then raise exception 'not found'; end if;
  if r.status <> 'open' then raise exception 'already ended'; end if;
  select count(*) into entrants from public.reward_entries e join public.profiles p on p.id = e.user_id
   where e.reward_id = rid and public.role_rank(p.role) < 2;
  if entrants = 0 then raise exception 'no entrants'; end if;
  for u in
    select e.user_id from public.reward_entries e join public.profiles p on p.id = e.user_id
     where e.reward_id = rid and public.role_rank(p.role) < 2
     order by gen_random_uuid() limit r.quantity
  loop
    insert into public.reward_wins (reward_id, user_id, code) values (rid, u, public.reward_take_code(rid));
    n := n + 1;
  end loop;
  delete from public.reward_codes k where k.reward_id = rid;
  get diagnostics unused = row_count;
  update public.rewards set status = 'done', ended_at = now() where id = rid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'reward_draw', jsonb_build_object('reward', r.title, 'entrants', entrants, 'winners', n, 'unused_codes', unused));
  return n;
end $$;

-- ჯილდოს დახურვა: თუ უკვე ვინმემ მიიღო, 'done' (დანარჩენი აღარ გაიცემა); თუ არავინ, 'cancelled'. გაუცემელი გასაღებები იშლება.
create function public.end_reward(rid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.rewards; new_status text; unused integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  select * into r from public.rewards w where w.id = rid for update;
  if not found then raise exception 'not found'; end if;
  if r.status <> 'open' then raise exception 'already ended'; end if;
  new_status := case when exists (select 1 from public.reward_wins w where w.reward_id = rid) then 'done' else 'cancelled' end;
  delete from public.reward_codes k where k.reward_id = rid;
  get diagnostics unused = row_count;
  update public.rewards set status = new_status, ended_at = now() where id = rid;
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'reward_end', jsonb_build_object('reward', r.title, 'status', new_status, 'unused_codes', unused));
  return new_status;
end $$;

-- ── კითხვა ────────────────────────────────────────────────────────────────
-- საჯარო სია: ღია ჯილდოები და ბოლო დასრულებულები გამარჯვებულებით. mine = 'won' | 'entered' | null (შესული წევრისთვის).
-- გაუქმებული ჯილდო სიაში 30 დღე რჩება. winner_note და გასაღებები აქ არ ბრუნდება.
create function public.reward_list()
returns table (id uuid, title text, description text, sponsor text, kind text, quantity integer, min_points integer, min_month integer,
               status text, closes_at timestamptz, created_at timestamptz, ended_at timestamptz,
               entrants integer, taken integer, winners jsonb, mine text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.description, r.sponsor, r.kind, r.quantity, r.min_points, r.min_month,
         r.status, r.closes_at, r.created_at, r.ended_at,
         (select count(*) from public.reward_entries e where e.reward_id = r.id)::integer,
         (select count(*) from public.reward_wins w where w.reward_id = r.id)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'display_name', p.display_name) order by w.created_at, w.id)
                     from public.reward_wins w join public.profiles p on p.id = w.user_id where w.reward_id = r.id), '[]'::jsonb),
         case when auth.uid() is null then null
              when exists (select 1 from public.reward_wins w where w.reward_id = r.id and w.user_id = auth.uid()) then 'won'
              when exists (select 1 from public.reward_entries e where e.reward_id = r.id and e.user_id = auth.uid()) then 'entered'
         end
    from public.rewards r
   where r.status <> 'cancelled' or r.ended_at > now() - interval '30 days'
   order by (r.status = 'open') desc, coalesce(r.ended_at, r.created_at) desc
   limit 100
$$;

-- შესული წევრის მიღებული ჯილდოები: გასაღები და მითითება მხოლოდ მას უჩანს.
create function public.my_rewards()
returns table (reward_id uuid, title text, sponsor text, kind text, code text, note text, won_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.sponsor, r.kind, w.code, r.winner_note, w.created_at
    from public.reward_wins w join public.rewards r on r.id = w.reward_id
   where w.user_id = auth.uid()
   order by w.created_at desc
$$;

-- გუნდის გვერდისთვის: ბოლო 50 ჯილდო, თავისუფალი გასაღებების რაოდენობით და გამარჯვებულისთვის განკუთვნილი ტექსტით.
create function public.staff_rewards()
returns table (id uuid, title text, kind text, status text, quantity integer, taken integer, entrants integer, codes_free integer,
               winner_note text, closes_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return query
    select r.id, r.title, r.kind, r.status, r.quantity,
           (select count(*) from public.reward_wins w where w.reward_id = r.id)::integer,
           (select count(*) from public.reward_entries e where e.reward_id = r.id)::integer,
           (select count(*) from public.reward_codes k where k.reward_id = r.id)::integer,
           r.winner_note, r.closes_at, r.created_at
      from public.rewards r
     order by (r.status = 'open') desc, r.created_at desc
     limit 50;
end $$;

revoke execute on function public.claim_reward(uuid), public.enter_reward(uuid), public.leave_reward(uuid),
  public.create_reward(text, text, text, text, integer, integer, integer, text, timestamptz),
  public.add_reward_codes(uuid, text[]), public.draw_reward(uuid), public.end_reward(uuid),
  public.my_rewards(), public.staff_rewards() from public, anon;
grant execute on function public.claim_reward(uuid), public.enter_reward(uuid), public.leave_reward(uuid),
  public.create_reward(text, text, text, text, integer, integer, integer, text, timestamptz),
  public.add_reward_codes(uuid, text[]), public.draw_reward(uuid), public.end_reward(uuid),
  public.my_rewards(), public.staff_rewards() to authenticated;
revoke execute on function public.reward_list() from public;
grant execute on function public.reward_list() to anon, authenticated;
