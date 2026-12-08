-- GGI — 004: ლიდერბორდი (ყველა დროის და მიმდინარე თვის).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, 003-ის შემდეგ.
-- ქულების ფორმულა იგივეა, რაც profile_stats ხედში (003) და src/lib/levels.js-ში: ერთის შეცვლისას ყველა შეცვალე.

-- სრული რიგი. პირდაპირ არავინ იძახებს: საჯაროდ ჩანს მხოლოდ leaderboard() და my_place().
-- აქტივობა და „მაქვს ეს თამაში“ პირადია, ამიტომ ფუნქცია მფლობელის უფლებით ითვლის და აბრუნებს მხოლოდ ჯამს.
-- period: 'all' = ყველა დროის; 'month' = მიმდინარე კალენდარული თვე თბილისის დროით
-- (ითვლება ის, რაც ამ თვეში მოხდა: დაწერილი რევიუ, მიღებული „სასარგებლოა“, დადასტურებული თამაში, აქტივობა, დარიცხული ქულა).
-- თანაბარი ქულა ერთ ადგილს იყოფს. ნული ან უარყოფითი ჯამი სიაში არ ხვდება.
create function public.ranking(period text)
returns table (place integer, id uuid, username text, display_name text, points integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare s timestamptz;
begin
  if period = 'month' then
    s := date_trunc('month', now() at time zone 'Asia/Tbilisi') at time zone 'Asia/Tbilisi';
  elsif period = 'all' then
    s := null;
  else
    raise exception 'bad period';
  end if;
  return query
  with pts as (
    select r.user_id as uid, 5 * count(*) as n from public.reviews r
     where r.status = 'published' and (s is null or r.created_at >= s) group by r.user_id
    union all
    select r.user_id, 3 * count(*) from public.review_votes v join public.reviews r on r.id = v.review_id
     where r.status = 'published' and (s is null or v.created_at >= s) group by r.user_id
    union all
    select a.user_id, sum(a.points) from public.point_awards a
     where (s is null or a.created_at >= s) group by a.user_id
    union all
    select a.user_id, sum(a.points) from public.activity a
     where (s is null or a.created_at >= s) group by a.user_id
    union all
    select c.user_id, 15 * count(*) from public.game_claims c
     where c.status = 'approved' and (s is null or c.decided_at >= s) group by c.user_id
  ), tot as (
    select pts.uid, sum(pts.n)::integer as total from pts group by pts.uid having sum(pts.n) > 0
  )
  select (rank() over (order by t.total desc))::integer, p.id, p.username, p.display_name, t.total
    from tot t join public.profiles p on p.id = t.uid
   order by t.total desc, p.username;
end $$;
revoke execute on function public.ranking(text) from public, anon, authenticated;

-- საჯარო სია: პირველი lim ადგილი (1–100, ნაგულისხმევად 50).
create function public.leaderboard(period text default 'all', lim integer default 50)
returns table (place integer, id uuid, username text, display_name text, points integer)
language sql stable security definer set search_path = '' as $$
  select r.place, r.id, r.username, r.display_name, r.points
    from public.ranking(period) r
   order by r.place, r.username
   limit least(greatest(coalesce(lim, 50), 1), 100)
$$;
revoke execute on function public.leaderboard(text, integer) from public;
grant execute on function public.leaderboard(text, integer) to anon, authenticated;

-- შესული წევრის საკუთარი ადგილი (სიის მიღმაც). ქულის გარეშე არაფერს აბრუნებს.
create function public.my_place(period text default 'all')
returns table (place integer, points integer, members integer)
language sql stable security definer set search_path = '' as $$
  select r.place, r.points, (select count(*) from public.ranking(period))::integer
    from public.ranking(period) r
   where r.id = auth.uid()
$$;
revoke execute on function public.my_place(text) from public, anon;
grant execute on function public.my_place(text) to authenticated;
