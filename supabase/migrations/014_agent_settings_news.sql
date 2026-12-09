-- სიახლეების აგენტის პარამეტრები (news.*) აგენტების პარამეტრებში.
-- იცვლება ნებადართული პარამეტრების სია და გამწმენდი ფუნქცია; ცხრილი და უფლებები იგივე რჩება (013).
-- სია იგივე უნდა იყოს, რაც src/lib/agent-settings.js-ში.

create or replace function public.agent_settings_spec() returns table (path text[], kind text, lo integer, hi integer)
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
    ('{watch,maxNewsPerRun}', 'i', 1, 20),
    ('{news,enabled}', 'b', 0, 0),
    ('{news,world}', 'b', 0, 0),
    ('{news,releases}', 'b', 0, 0),
    ('{news,piracy}', 'b', 0, 0),
    ('{news,days}', 'i', 1, 14),
    ('{news,maxWorld}', 'i', 1, 20),
    ('{news,maxReleases}', 'i', 1, 20),
    ('{news,maxPiracy}', 'i', 1, 20)
  ) as t (path, kind, lo, hi)
$$;

create or replace function public.agent_settings_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  res jsonb := '{"studios":{"sources":{},"include":{}},"jobs":{},"review":{},"watch":{"developerAliases":{}},"news":{}}';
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

-- თუ პარამეტრები უკვე შენახულია, ახალი ჯგუფი ნაგულისხმევი მნიშვნელობებით ემატება, რომ შენახული მთლიანი დარჩეს.
update public.agent_settings
   set settings = settings || '{"news":{"enabled":true,"world":true,"releases":true,"piracy":true,"days":7,"maxWorld":8,"maxReleases":5,"maxPiracy":4}}'::jsonb
 where not (settings ? 'news');
