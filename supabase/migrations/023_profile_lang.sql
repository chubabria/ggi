-- ორენოვანი საიტი, ეტაპი 5: წევრის ენა (ka ან en).
-- მეილები, შეტყობინებები და შემთხვევითი სახელი ამ ენაზეა. ახალ ანგარიშს ენა რეგისტრაციის გვერდიდან მოდის
-- (auth-ის user_metadata.lang, საიტი შესვლისას აგზავნის); არსებულ წევრებს 'ka'.
-- სვეტი საჯარო არ არის (002: საჯაროდ იკითხება მხოლოდ id, username, display_name, bio, created_at).
-- წევრი თავის ენას კითხულობს და ცვლის მხოლოდ my_lang() / set_my_lang()-ით.

alter table public.profiles add column lang text not null default 'ka' check (lang in ('ka', 'en'));

-- ახალი ანგარიში: ენა user_metadata-დან (სხვა ან ცარიელი მნიშვნელობა = 'ka'). სახელი ჯერ ისევ 019-ის წესით;
-- ენაზე დამოკიდებული სახელი ცალკე ცვლილებაა (random_display_name).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l text := case when new.raw_user_meta_data->>'lang' = 'en' then 'en' else 'ka' end;
begin
  insert into public.profiles (id, username, display_name, name_auto, lang)
  values (
    new.id,
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10),
    public.random_display_name(false),
    true,
    l
  );
  return new;
end $$;

create function public.my_lang() returns text
language sql stable security definer set search_path = '' as $$
  select lang from public.profiles where id = auth.uid();
$$;
revoke execute on function public.my_lang() from public, anon;
grant execute on function public.my_lang() to authenticated;

create function public.set_my_lang(p_lang text) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  if p_lang is null or p_lang not in ('ka', 'en') then raise exception 'bad_lang'; end if;
  update public.profiles set lang = p_lang where id = auth.uid();
  return p_lang;
end $$;
revoke execute on function public.set_my_lang(text) from public, anon;
grant execute on function public.set_my_lang(text) to authenticated;
