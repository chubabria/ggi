-- ორენოვანი საიტი, ეტაპი 5: მეილი წევრის ენაზე (profiles.lang, 023).
-- მეილის სკრიპტები (scripts/notify-subscribers.mjs, scripts/publisher-digest.mjs) სერვერის გასაღებით კითხულობს
-- მიმღებების სიას; ახლა სიას ენაც ახლავს. ფუნქციის შედეგის სვეტები იცვლება, ამიტომ drop + create (უფლებები თავიდან).
-- ძველი სკრიპტი ახალ სვეტს უბრალოდ ვერ ამჩნევს; ახალი სკრიპტი ძველ ბაზაზე ('lang' არ მოდის) ქართულად აგზავნის.

-- სტუდიის გამომწერები (schema.sql): + lang.
drop function public.studio_subscribers();
create function public.studio_subscribers() returns table (studio_slug text, email text, token uuid, lang text)
language sql stable security definer set search_path = '' as $$
  select f.studio_slug, u.email::text, f.token, p.lang
  from public.studio_follows f
  join auth.users u on u.id = f.user_id
  join public.profiles p on p.id = f.user_id
  where u.email is not null
$$;
revoke execute on function public.studio_subscribers() from public, anon, authenticated;
grant execute on function public.studio_subscribers() to service_role;

-- დეველოპერის შეტყობინებები მეილით (018): + lang.
drop function public.digest_notifications();
create function public.digest_notifications()
returns table (id bigint, email text, kind text, data jsonb, created_at timestamptz, lang text)
language sql stable security definer set search_path = '' as $$
  select n.id, u.email::text, n.kind, n.data, n.created_at, p.lang
    from public.notifications n
    join auth.users u on u.id = n.user_id
    join public.profiles p on p.id = n.user_id
   where n.email_state is null and n.created_at > now() - interval '14 days' and u.email is not null
     and n.kind in ('pitch_approved', 'pitch_sent', 'pitch_returned', 'pitch_answer')
   order by n.id
   limit 500
$$;
revoke execute on function public.digest_notifications() from public, anon, authenticated;
grant execute on function public.digest_notifications() to service_role;
