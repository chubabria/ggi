-- GGI — 019: შემთხვევითი საჩვენებელი სახელები.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 018-ის შემდეგ.
-- აქამდე ახალი ანგარიში საჩვენებელ სახელად იღებდა იმას, რასაც Google ან Discord გვაწვდიდა (ნამდვილ სახელს), და ის
-- საჯაროდ ჩანდა. ახლა ყველა ახალი ანგარიში იღებს შემთხვევით სახელს ორი სიტყვით: დადებითი ზედსართავი + „მოთამაშის“
-- სინონიმი („მამაცი მოთამაშე“). დადასტურებული დეველოპერის (014) სახელში მეორე სიტყვა შემქმნელისაა („ჭკვიანი დეველოპერი“).
-- profiles.name_auto = სახელი ჯერ ისევ ბაზის შერჩეულია. როცა წევრი სახელს თვითონ შეცვლის, ხდება false და ბაზა მას
-- აღარასდროს ეხება. როცა name_auto წევრს სტუდიას დაუმტკიცებენ, სახელი თავისით იცვლება დეველოპერის სიტყვით.
-- არსებულ წევრებს სახელი არ ეცვლებათ: მათი name_auto false-ია.
-- სერვისის მოწოდებული სახელი auth.users-ში რჩება (Supabase-ის საქმეა), მაგრამ profiles-ში აღარ გადადის.

-- ── სიტყვები ──────────────────────────────────────────────────────────────
-- kind: 'adj' (ზედსართავი), 'gamer' (მოთამაშე), 'dev' (შემქმნელი). ყველა სიტყვა სახელობითშია და ზედსართავთან
-- უცვლელად ჯდება. სიის შეცვლა უსაფრთხოა: უკვე მიცემული სახელები არ იცვლება.
create function public.name_words(kind text) returns text[]
language sql immutable set search_path = '' as $$
  select case kind
    when 'adj' then array[
      'მამაცი', 'ჭკვიანი', 'მხიარული', 'გულადი', 'სწრაფი', 'მარჯვე', 'ბრძენი', 'კეთილი', 'ერთგული', 'ცნობისმოყვარე',
      'შემოქმედებითი', 'ენერგიული', 'მოხერხებული', 'გამბედავი', 'მშვიდი', 'ნიჭიერი', 'ლაღი', 'ხალისიანი', 'ბედნიერი', 'მეგობრული',
      'უშიშარი', 'მიზანდასახული', 'გონიერი', 'იღბლიანი', 'ძლიერი', 'მოქნილი', 'ფხიზელი', 'დაუღალავი', 'მომთმენი', 'შეუპოვარი',
      'გამჭრიახი', 'ბრწყინვალე', 'გულწრფელი', 'თამამი', 'ლეგენდარული', 'ეპიკური', 'სანდო', 'კეთილშობილი', 'ყოჩაღი', 'მკვირცხლი',
      'ზუსტი', 'გულუხვი']
    when 'gamer' then array[
      'მოთამაშე', 'გეიმერი', 'გმირი', 'მოგზაური', 'მკვლევარი', 'რაინდი', 'ჩემპიონი', 'სტრატეგი', 'ტაქტიკოსი', 'მეომარი',
      'მონადირე', 'ჯადოქარი', 'მაძიებელი', 'მებრძოლი', 'მცველი']
    when 'dev' then array[
      'დეველოპერი', 'შემქმნელი', 'პროგრამისტი', 'დიზაინერი', 'გეიმდიზაინერი', 'ხელოსანი', 'ოსტატი', 'მხატვარი', 'ანიმატორი',
      'კომპოზიტორი', 'სცენარისტი', 'ინჟინერი', 'არქიტექტორი', 'მშენებელი']
  end
$$;

-- დადასტურებული დეველოპერია, თუ ერთი სტუდია მაინც აქვს დამტკიცებული (014).
create function public.is_developer(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.studio_claims c where c.user_id = uid and c.status = 'approved')
$$;
revoke execute on function public.is_developer(uuid) from public, anon, authenticated;

-- ახალი სახელი. ცდილობს, სხვას ზუსტად იგივე არ ერქვას: რამდენიმე ცდა, მერე ბოლოში მოკლე რიცხვი („მამაცი გმირი 27“).
-- p_avoid: სახელი, რომელიც არ უნდა დაბრუნდეს (მაგ. ამჟამინდელი, ხელახლა აგდებისას).
create function public.random_display_name(p_dev boolean default false, p_avoid text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  adj text[] := public.name_words('adj');
  noun text[] := public.name_words(case when p_dev then 'dev' else 'gamer' end);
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
revoke execute on function public.random_display_name(boolean, text) from public, anon, authenticated;

-- ── პროფილი ───────────────────────────────────────────────────────────────
-- არსებულ წევრებზე false: მათი სახელი (ნამდვილი თუ თვითონ ჩაწერილი) ისე რჩება, როგორც არის.
-- სვეტი საჯარო არ არის (002: საჯაროდ იკითხება მხოლოდ id, username, display_name, bio, created_at) და წევრი ვერ ცვლის.
alter table public.profiles add column name_auto boolean not null default false;

-- ახალი ანგარიში: სახელი შემთხვევითია, სერვისის მოწოდებული სახელი აღარ გამოიყენება.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, display_name, name_auto)
  values (
    new.id,
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10),
    public.random_display_name(false),
    true
  );
  return new;
end $$;

-- წევრმა სახელი თვითონ შეცვალა (პროფილის ფორმა პირდაპირ ცხრილს ცვლის, როგორც authenticated): ბაზა აღარ ეხება.
-- ბაზის ფუნქციები (security definer) სხვა მომხმარებლით მუშაობს, ამიტომ მათი ცვლილება name_auto-ს არ აქრობს.
-- თვითონ ტრიგერი security definer არ არის, რომ current_user ნამდვილ მომთხოვნს აჩვენებდეს.
create function public.profiles_name_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and new.display_name is distinct from old.display_name then
    new.name_auto := false;
  end if;
  return new;
end $$;
revoke execute on function public.profiles_name_touch() from public, anon, authenticated;
create trigger profiles_name_touch before update of display_name on public.profiles
  for each row execute function public.profiles_name_touch();

-- სტუდია დაუმტკიცეს და სახელი ჯერ ისევ ბაზის შერჩეულია: მეორე სიტყვა დეველოპერისაა. ერთხელ, პირველ დამტკიცებაზე;
-- თუ უკვე დეველოპერის სახელი აქვს (სხვა სტუდია ადრე დაუმტკიცეს), აღარ იცვლება. გაუქმებისას სახელი რჩება.
create function public.studio_claims_dev_name() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur text;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select p.display_name into cur from public.profiles p where p.id = new.user_id and p.name_auto for update;
    if found and (cur is null or split_part(cur, ' ', 2) <> all (public.name_words('dev'))) then
      update public.profiles set display_name = public.random_display_name(true, cur) where id = new.user_id;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.studio_claims_dev_name() from public, anon, authenticated;
create trigger studio_claims_dev_name after insert or update of status on public.studio_claims
  for each row execute function public.studio_claims_dev_name();

-- ── წევრი: ახალი სახელის შეთავაზება ───────────────────────────────────────
-- პროფილის ფორმის 🎲 ღილაკი. არაფერს ინახავს: აბრუნებს სახელს, რომელსაც ფორმა ველში ჩასვამს; შენახვა ჩვეულებრივი
-- ფორმით ხდება (და მაშინ name_auto false ხდება, რადგან წევრმა თვითონ აირჩია). დეველოპერს დეველოპერის სიტყვა ხვდება.
create function public.roll_name() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return public.random_display_name(public.is_developer(me), (select p.display_name from public.profiles p where p.id = me));
end $$;
revoke execute on function public.roll_name() from public, anon;
grant execute on function public.roll_name() to authenticated;
