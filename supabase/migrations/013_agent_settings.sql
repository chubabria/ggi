-- GGI — 013: მონაცემების აგენტების პარამეტრები გუნდის გვერდიდან.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 012-ის შემდეგ.
-- აგენტები (სტუდიების მძებნელი, ვაკანსიების აგენტი, მეთვალყურე, გადამმოწმებელი) კომპიუტერზე ეშვება და პარამეტრებს
-- agents/config.json-დან კითხულობს. ეს ცხრილი იმავე პარამეტრებს ინახავს, რომ ადმინმა საიტიდან შეცვალოს;
-- გაშვების წინ scripts/agent-settings.mjs აქედან გადმოწერს და ფაილს ანაცვლებს.
-- აქ არის მხოლოდ ის, რაც ძებნას მართავს: რა არის ჩართული, სად ეძებს, რამდენს. მტკიცებულების წესები
-- (ორი წყარო, ციტატა გვერდზე, რევიუს ჭიშკარი) პარამეტრი არ არის და აქედან არ იცვლება.
-- კითხულობს ყველა (საიდუმლო აქ არაფერია და აგენტს საჯარო გასაღებით უნდა შეეძლოს წაკითხვა); ცვლის მხოლოდ ადმინი.
-- სია და ზღვრები იგივეა, რაც src/lib/agent-settings.js-ში (SPEC): ერთის შეცვლისას მეორეც შეცვალე. ამას ტესტი ამოწმებს.

create table public.agent_settings (
  id boolean primary key default true check (id),
  settings jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.agent_settings enable row level security;
revoke all on public.agent_settings from anon, authenticated;

-- რომელი პარამეტრი არსებობს: ბილიკი, ტიპი ('b' ჩამრთველი, 'i' მთელი რიცხვი) და რიცხვის ზღვრები.
create function public.agent_settings_spec() returns table (path text[], kind text, lo integer, hi integer)
language sql immutable set search_path = '' as $$
  select * from (values
    ('{studios,enabled}'::text[], 'b', 0, 0),
    ('{studios,maxPerRun}', 'i', 1, 30),
    ('{studios,retryPending}', 'b', 0, 0),
    ('{studios,activeWithinYears}', 'i', 1, 10),
    ('{studios,sources,steam}', 'b', 0, 0),
    ('{studios,sources,itch}', 'b', 0, 0),
    ('{studios,sources,mobileStores}', 'b', 0, 0),
    ('{studios,sources,georgianMedia}', 'b', 0, 0),
    ('{studios,sources,gameJams}', 'b', 0, 0),
    ('{studios,sources,foreignStudioOffices}', 'b', 0, 0),
    ('{studios,include,solo}', 'b', 0, 0),
    ('{studios,include,foreign}', 'b', 0, 0),
    ('{jobs,enabled}', 'b', 0, 0),
    ('{jobs,maxPerRun}', 'i', 1, 50),
    ('{jobs,recheckDays}', 'i', 7, 365),
    ('{review,enabled}', 'b', 0, 0),
    ('{review,auditPublished}', 'b', 0, 0),
    ('{watch,enabled}', 'b', 0, 0),
    ('{watch,newGames}', 'b', 0, 0),
    ('{watch,statusChanges}', 'b', 0, 0),
    ('{watch,news}', 'b', 0, 0),
    ('{watch,newsDays}', 'i', 1, 60),
    ('{watch,maxNewsPerRun}', 'i', 1, 20)
  ) as t (path, kind, lo, hi)
$$;
revoke execute on function public.agent_settings_spec() from public, anon, authenticated;

-- გამოგზავნილიდან იღებს მხოლოდ ნაცნობ პარამეტრებს და ამოწმებს ტიპსა და ზღვრებს. ყველა პარამეტრი სავალდებულოა.
-- watch.developerAliases: სტუდიის slug → სახელები, რომლითაც ის მაღაზიაში წერია (მაქსიმუმ 100 სტუდია, თითოზე 10 სახელი).
create function public.agent_settings_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  res jsonb := '{"studios":{"sources":{},"include":{}},"jobs":{},"review":{},"watch":{"developerAliases":{}}}';
  s record; v jsonb; n numeric; al jsonb; k text; names jsonb; nm jsonb; cleaned jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad settings'; end if;
  for s in select * from public.agent_settings_spec() loop
    v := p #> s.path;
    if v is null then raise exception 'bad settings'; end if;
    if s.kind = 'b' then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'bad settings'; end if;
    else
      if jsonb_typeof(v) <> 'number' then raise exception 'bad settings'; end if;
      n := (v #>> '{}')::numeric;
      if n <> trunc(n) or n < s.lo or n > s.hi then raise exception 'bad settings'; end if;
    end if;
    res := jsonb_set(res, s.path, v);
  end loop;

  al := coalesce(p #> '{watch,developerAliases}', '{}');
  if jsonb_typeof(al) <> 'object' or (select count(*) from jsonb_object_keys(al)) > 100 then raise exception 'bad settings'; end if;
  for k, names in select * from jsonb_each(al) loop
    if k !~ '^[a-z0-9-]{1,80}$' or jsonb_typeof(names) <> 'array' or jsonb_array_length(names) not between 1 and 10 then
      raise exception 'bad settings';
    end if;
    cleaned := '[]';
    for nm in select * from jsonb_array_elements(names) loop
      if jsonb_typeof(nm) <> 'string' or char_length(btrim(nm #>> '{}')) not between 1 and 60 or (nm #>> '{}') ~ '[[:cntrl:]<>]' then
        raise exception 'bad settings';
      end if;
      cleaned := cleaned || to_jsonb(btrim(nm #>> '{}'));
    end loop;
    res := jsonb_set(res, array['watch', 'developerAliases', k], cleaned);
  end loop;
  return res;
end $$;
revoke execute on function public.agent_settings_clean(jsonb) from public, anon, authenticated;

-- პარამეტრები, როგორც ბოლოს შეინახა ადმინმა. null, სანამ არავის შეუნახავს: მაშინ აგენტები ფაილს მიჰყვებიან.
create function public.agent_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('settings', a.settings, 'updated_at', a.updated_at)
    from public.agent_settings a where a.id
$$;

-- ვინ შეცვალა ბოლოს: მხოლოდ გუნდისთვის.
create function public.agent_settings_info() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('settings', a.settings, 'updated_at', a.updated_at,
                                    'updated_by', coalesce(nullif(p.display_name, ''), p.username))
            from public.agent_settings a left join public.profiles p on p.id = a.updated_by where a.id);
end $$;
revoke execute on function public.agent_settings_info() from public, anon;

-- შენახვა: მხოლოდ ადმინი და ზემოთ. ჟურნალში იწერება, რომელი პარამეტრი შეიცვალა და რაზე.
create function public.set_agent_settings(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare fresh jsonb; old jsonb; changed jsonb := '{}'; s record;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  fresh := public.agent_settings_clean(p);
  select a.settings into old from public.agent_settings a where a.id;
  for s in select * from public.agent_settings_spec() loop
    if old is null or (old #> s.path) is distinct from (fresh #> s.path) then
      changed := changed || jsonb_build_object(array_to_string(s.path, '.'), fresh #> s.path);
    end if;
  end loop;
  if old is null or (old #> '{watch,developerAliases}') is distinct from (fresh #> '{watch,developerAliases}') then
    changed := changed || jsonb_build_object('watch.developerAliases', fresh #> '{watch,developerAliases}');
  end if;
  if old is not null and changed = '{}' then return fresh; end if;
  insert into public.agent_settings (id, settings, updated_by) values (true, fresh, auth.uid())
    on conflict (id) do update set settings = excluded.settings, updated_by = excluded.updated_by, updated_at = now();
  insert into public.mod_log (actor_id, action, detail)
  values (auth.uid(), 'agents_settings', jsonb_build_object('first', old is null, 'changed', changed));
  return fresh;
end $$;
revoke execute on function public.set_agent_settings(jsonb) from public, anon;
