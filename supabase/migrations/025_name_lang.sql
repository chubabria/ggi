-- GGI — 025: შემთხვევითი სახელი წევრის ენაზე (ორენოვანი საიტი, ეტაპი 5B).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ერთხელ, 023-ის შემდეგ (024-ზე არ არის დამოკიდებული).
-- ხელახლა გაშვებაც უვნებელია: ფუნქციები create or replace-ია, ცხრილების სტრუქტურა არ იცვლება. მონაცემიდან იცვლება
-- მხოლოდ ერთი დემო გამომცემლის ერთი ველი (ბოლოში, პირობით: მეორედ აღარაფერს შეცვლის).
--
-- 019 ყველას ქართულ სახელს აძლევდა („მამაცი მოთამაშე“). ახლა სახელის ენა profiles.lang-ია (023): 'en' წევრი იღებს
-- ინგლისურს („Brave Gamer“, დეველოპერი „Quiet Builder“), 'ka' წევრი იგივე ქართულს, რაც აქამდე.
-- სად: რეგისტრაცია (handle_new_user), 🎲 ღილაკი (roll_name) და სტუდიის დამტკიცება (studio_claims_dev_name).
-- არსებულ წევრებს სახელი არ ეცვლებათ: ეს ფაილი არცერთ პროფილს არ ეხება. 019-ის წესები იგივეა: სახელი სხვას ზუსტად
-- ასე არ უნდა ერქვას (ორივე ენის სახელებს შორის), p_avoid, name_auto.
--
-- ბაზის სხვა ტექსტები უკვე კოდებია (შეცდომები, შეტყობინების kind/data, უარის მიზეზი, ბეჯი): ტექსტს საიტი ირჩევს
-- ლექსიკონიდან (src/i18n). ამას tests/unit/db-codes.test.js იცავს.

-- ── სიტყვები ──────────────────────────────────────────────────────────────
-- name_words(kind) (019, ქართული) უცვლელია. ახალი: name_words(kind, lang). 'en' = ინგლისური, სხვა ყველაფერი = ქართული.
-- ინგლისური: ერთი სიტყვა, დიდი ასოთი, ზედსართავი არსებითის წინ (ბუნებრივი რიგი). სიტყვები ოჯახურია, ბრენდის გარეშე.
-- დეველოპერის და მოთამაშის სიები არ იკვეთება (დამტკიცებისას სწორედ მეორე სიტყვით ვარჩევთ, დეველოპერისაა თუ არა).
create or replace function public.name_words(kind text, lang text) returns text[]
language sql immutable set search_path = '' as $$
  select case when lang = 'en' then
    case kind
      when 'adj' then array[
        'Brave', 'Clever', 'Cheerful', 'Bold', 'Swift', 'Nimble', 'Wise', 'Kind', 'Loyal', 'Curious',
        'Creative', 'Lively', 'Handy', 'Daring', 'Calm', 'Gifted', 'Breezy', 'Jolly', 'Happy', 'Friendly',
        'Fearless', 'Focused', 'Bright', 'Lucky', 'Mighty', 'Agile', 'Alert', 'Tireless', 'Patient', 'Steady',
        'Sharp', 'Brilliant', 'Honest', 'Plucky', 'Legendary', 'Gentle', 'Trusty', 'Noble', 'Quick', 'Zippy',
        'Precise', 'Generous', 'Quiet', 'Sunny']
      when 'gamer' then array[
        'Gamer', 'Player', 'Hero', 'Explorer', 'Wanderer', 'Knight', 'Champion', 'Strategist', 'Tactician', 'Warrior',
        'Hunter', 'Wizard', 'Seeker', 'Fighter', 'Guardian', 'Ranger']
      when 'dev' then array[
        'Developer', 'Creator', 'Coder', 'Designer', 'Builder', 'Maker', 'Crafter', 'Artist', 'Animator',
        'Composer', 'Writer', 'Engineer', 'Architect', 'Programmer']
    end
  else public.name_words(kind) end
$$;

-- ── სახელი ────────────────────────────────────────────────────────────────
-- იგივე ალგორითმი, რაც 019-ში, ენით. p_lang: 'en' ან სხვა (= ქართული). სახელის დაკავება ორივე ენაზე ერთად მოწმდება.
create or replace function public.random_display_name(p_dev boolean, p_avoid text, p_lang text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  adj text[] := public.name_words('adj', p_lang);
  noun text[] := public.name_words(case when p_dev then 'dev' else 'gamer' end, p_lang);
  pick text;
begin
  for i in 1..40 loop
    pick := adj[1 + floor(random() * array_length(adj, 1))::integer] || ' ' || noun[1 + floor(random() * array_length(noun, 1))::integer];
    -- პირველი 8 ცდა რიცხვის გარეშე, მერე 2–99, ბოლოს 100–9999.
    if i > 8 then pick := pick || ' ' || case when i <= 30 then 2 + floor(random() * 98)::integer else 100 + floor(random() * 9900)::integer end; end if;
    if pick is distinct from p_avoid and not exists (select 1 from public.profiles p where p.display_name = pick) then return pick; end if;
  end loop;
  return pick;
end $$;
revoke execute on function public.random_display_name(boolean, text, text) from public, anon, authenticated;

-- 019-ის ორარგუმენტიანი ვერსია რჩება (ქართული), თუ სადმე ძველი გამოძახებაა.
create or replace function public.random_display_name(p_dev boolean default false, p_avoid text default null) returns text
language sql volatile security definer set search_path = '' as $$
  select public.random_display_name(p_dev, p_avoid, 'ka')
$$;
revoke execute on function public.random_display_name(boolean, text) from public, anon, authenticated;

-- ── რეგისტრაცია ───────────────────────────────────────────────────────────
-- 023-ის ქცევა უცვლელია (ენა user_metadata.lang-იდან, სხვა ან ცარიელი = 'ka'); სახელი ახლა ამ ენაზეა.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l text := case when new.raw_user_meta_data->>'lang' = 'en' then 'en' else 'ka' end;
begin
  insert into public.profiles (id, username, display_name, name_auto, lang)
  values (
    new.id,
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10),
    public.random_display_name(false, null, l),
    true,
    l
  );
  return new;
end $$;

-- ── სტუდიის დამტკიცება ────────────────────────────────────────────────────
-- 019-ის წესი: ერთხელ, პირველ დამტკიცებაზე, მხოლოდ name_auto სახელს. დეველოპერის სახელად ითვლება ორივე ენის
-- დეველოპერის სიტყვა (ქართულ სახელიან წევრს, რომელმაც ენა მერე შეცვალა, თავიდან აღარ ეცვლება). ახალი სახელი წევრის ენაზეა.
create or replace function public.studio_claims_dev_name() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur text; l text;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select p.display_name, p.lang into cur, l from public.profiles p where p.id = new.user_id and p.name_auto for update;
    if found and (cur is null or split_part(cur, ' ', 2) <> all (public.name_words('dev', 'ka') || public.name_words('dev', 'en'))) then
      update public.profiles set display_name = public.random_display_name(true, cur, l) where id = new.user_id;
    end if;
  end if;
  return new;
end $$;

-- ── 🎲 ────────────────────────────────────────────────────────────────────
-- 019-ის roll_name, წევრის ენაზე (profiles.lang; ჩანაწერი თუ აკლია, ქართული). უფლებები 019-ისაა (create or replace
-- მათ ინარჩუნებს): მხოლოდ შესული წევრი.
create or replace function public.roll_name() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); cur text; l text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select p.display_name, p.lang into cur, l from public.profiles p where p.id = me;
  return public.random_display_name(public.is_developer(me), cur, coalesce(l, 'ka'));
end $$;

-- ── დემო გამომცემელი ──────────────────────────────────────────────────────
-- 018-ის დემო „Demo Quietfox Publishing“ ინგლისურენოვანია (lang = 'en'), მაგრამ „რას ელის pitch-ში“ ქართულად ჩაიწერა.
-- ვასწორებთ მხოლოდ მაშინ, თუ ჩანაწერი ისევ დემოა და ტექსტი ისევ ქართულია (\u10D0-\u10FF = ქართული ასოები).
update public.publishers set pitch_wants = 'A trailer is required; pitch deck up to 10 slides.'
 where slug = 'demo-quietfox-publishing' and is_demo and lang = 'en' and pitch_wants ~ '[\u10D0-\u10FF]';
