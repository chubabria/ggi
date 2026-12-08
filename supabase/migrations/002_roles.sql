-- GGI — 002: როლები (მომხმარებელი, მოდერატორი, ადმინი, სუპერ ადმინი), მოდერაცია და მოქმედებების ჟურნალი.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, schema.sql-ის შემდეგ.
-- პირველი სუპერ ადმინი ინიშნება მხოლოდ აქედან (SQL Editor), საიტიდან ვერავინ გახდება:
--   update public.profiles set role = 'super_admin' where username = '<შენი username>';

-- ── როლი პროფილზე ─────────────────────────────────────────────────────────
alter table public.profiles add column role text not null default 'user'
  check (role in ('user', 'moderator', 'admin', 'super_admin'));
update public.profiles set role = 'admin' where is_admin;
alter table public.profiles drop column is_admin;
-- როლი საჯარო არ არის: საიტიდან იკითხება მხოლოდ პროფილის საჯარო სვეტები. საკუთარ საფეხურს წევრი
-- my_rank()-ით იგებს, სხვების როლს მხოლოდ გუნდი ხედავს (staff_users). თვითონ როლს ვერავინ იცვლის:
-- profiles-ზე წევრს მხოლოდ username, display_name და bio-ს შეცვლის უფლება აქვს (schema.sql).
revoke select on public.profiles from anon, authenticated;
grant select (id, username, display_name, bio, created_at) on public.profiles to anon, authenticated;

create function public.role_rank(r text) returns integer
language sql immutable set search_path = '' as $$
  select case r when 'super_admin' then 3 when 'admin' then 2 when 'moderator' then 1 else 0 end
$$;

-- მიმდინარე მომხმარებლის საფეხური: 0 სტუმარი/წევრი, 1 მოდერატორი, 2 ადმინი, 3 სუპერ ადმინი.
create function public.my_rank() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.role_rank(p.role) from public.profiles p where p.id = auth.uid()), 0)
$$;

-- ── მოქმედებების ჟურნალი ──────────────────────────────────────────────────
-- ყველა მოდერაცია, ქულა, ბეჯი და როლის ცვლილება აქ იწერება. წერს მხოლოდ ქვემოთ მოცემული ფუნქციები;
-- კითხულობს მხოლოდ გუნდი (მოდერატორი და ზემოთ). ჩანაწერს ვერავინ ცვლის და ვერ შლის.
create table public.mod_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_user uuid references public.profiles (id) on delete set null,
  target_review uuid,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index mod_log_created_idx on public.mod_log (created_at desc);
alter table public.mod_log enable row level security;
create policy "log: staff reads" on public.mod_log for select using (public.my_rank() >= 1);
revoke all on public.mod_log from anon, authenticated;
grant select on public.mod_log to authenticated;

-- ── რევიუების მოდერაცია ───────────────────────────────────────────────────
-- გუნდი ხედავს დამალულ რევიუებსაც.
create policy "reviews: staff reads hidden" on public.reviews for select using (public.my_rank() >= 1);

-- დამალვა (მიზეზით) და დაბრუნება. მოდერატორი და ზემოთ.
create function public.moderate_review(rid uuid, hide boolean, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare author uuid;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if hide and (reason is null or char_length(btrim(reason)) not between 3 and 300) then
    raise exception 'reason required';
  end if;
  update public.reviews set status = case when hide then 'hidden' else 'published' end
   where id = rid returning user_id into author;
  if not found then raise exception 'not found'; end if;
  insert into public.mod_log (actor_id, action, target_user, target_review, detail)
  values (auth.uid(), case when hide then 'review_hide' else 'review_restore' end, author, rid,
          case when hide then jsonb_build_object('reason', btrim(reason)) else '{}'::jsonb end);
end $$;

-- ── ქულები და ბეჯები (ადმინი და ზემოთ; საკუთარ თავს ვერავინ ურიცხავს) ───────
create function public.award_points(target uuid, pts integer, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception 'not yourself'; end if;
  if pts is null or pts = 0 or pts not between -500 and 500 then raise exception 'bad points'; end if;
  if why is null or char_length(btrim(why)) not between 3 and 200 then raise exception 'reason required'; end if;
  if not exists (select 1 from public.profiles p where p.id = target) then raise exception 'not found'; end if;
  insert into public.point_awards (user_id, points, reason) values (target, pts, btrim(why));
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'points', target, jsonb_build_object('points', pts, 'reason', btrim(why)));
end $$;

create function public.set_badge(target uuid, b text, give boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception 'not yourself'; end if;
  if b is null or b !~ '^[a-z0-9_]{2,40}$' then raise exception 'bad badge'; end if;
  if not exists (select 1 from public.profiles p where p.id = target) then raise exception 'not found'; end if;
  if give then
    insert into public.user_badges (user_id, badge) values (target, b) on conflict do nothing;
  else
    delete from public.user_badges where user_id = target and badge = b;
  end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when give then 'badge_give' else 'badge_take' end, target, jsonb_build_object('badge', b));
end $$;

-- ── როლის მინიჭება ────────────────────────────────────────────────────────
-- ადმინი ნიშნავს და ხსნის მოდერატორს; სუპერ ადმინი ასევე ადმინს. წესი: შენზე დაბალს, შენზე დაბალ როლზე.
-- სუპერ ადმინობას ეს ფუნქცია არ იძლევა (მხოლოდ SQL Editor), და საკუთარ როლს ვერავინ იცვლის.
create function public.set_role(target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare mine integer := public.my_rank(); old_role text;
begin
  if mine < 2 then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception 'not yourself'; end if;
  if new_role is null or new_role not in ('user', 'moderator', 'admin') then raise exception 'bad role'; end if;
  select p.role into old_role from public.profiles p where p.id = target for update;
  if not found then raise exception 'not found'; end if;
  if public.role_rank(old_role) >= mine or public.role_rank(new_role) >= mine then raise exception 'forbidden'; end if;
  if old_role = new_role then return; end if;
  update public.profiles set role = new_role where id = target;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'role', target, jsonb_build_object('from', old_role, 'to', new_role));
end $$;

revoke execute on function public.moderate_review(uuid, boolean, text), public.award_points(uuid, integer, text),
  public.set_badge(uuid, text, boolean), public.set_role(uuid, text) from public, anon;
grant execute on function public.moderate_review(uuid, boolean, text), public.award_points(uuid, integer, text),
  public.set_badge(uuid, text, boolean), public.set_role(uuid, text) to authenticated;

-- მომხმარებლების ძებნა ადმინის გვერდისთვის (სახელით; ცარიელი ძებნა = გუნდი და ახალი წევრები). მხოლოდ გუნდი.
create function public.staff_users(q text default '')
returns table (id uuid, username text, display_name text, role text, points integer, reviews bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  return query
    select s.id, s.username, s.display_name, p.role, s.points, s.reviews
    from public.profile_stats s join public.profiles p on p.id = s.id
    where coalesce(btrim(q), '') = ''
       or position(lower(btrim(q)) in lower(s.username)) > 0
       or position(lower(btrim(q)) in lower(coalesce(s.display_name, ''))) > 0
    order by public.role_rank(p.role) desc, s.created_at desc
    limit 50;
end $$;
revoke execute on function public.staff_users(text) from public, anon;
grant execute on function public.staff_users(text) to authenticated;
