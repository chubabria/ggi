-- რევიუს ავტორს შეტყობინება, როცა გუნდი მის რევიუს მალავს (მიზეზით) ან აბრუნებს.
-- გაშვება: Supabase → SQL Editor → ჩასვი მთელი ფაილი → Run. ერთხელ, 018_publishers.sql-ის შემდეგ (notifications ცხრილი იქ იქმნება).
--
-- moderate_review (002_roles.sql) იგივე რჩება: იგივე შემოწმება, იგივე ჟურნალი. ემატება მხოლოდ შეტყობინება ზარში:
--   review_hidden   { review, game, reason } — რევიუ დაიმალა; reason იგივეა, რაც ჟურნალში.
--   review_restored { review, game }         — დამალული რევიუ ისევ ჩანს.
-- შეტყობინება იწერება მხოლოდ მაშინ, როცა სტატუსი მართლა შეიცვალა (უკვე დამალულის ხელახლა დამალვა მეორედ არ აცნობებს)
-- და არა მაშინ, როცა მოდერატორი საკუთარ რევიუს ეხება. ავტორის მიერ წაშლა ამ ფუნქციას არ გადის და არაფერს წერს.
-- ტექსტს საიტი წერს (src/lib/publishers.js → noticeText); მეილით ეს ამბები არ იგზავნება (digest_notifications მათ არ იღებს).

create or replace function public.moderate_review(rid uuid, hide boolean, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reviews; was text;
begin
  if public.my_rank() < 1 then raise exception 'forbidden'; end if;
  if hide and (reason is null or char_length(btrim(reason)) not between 3 and 300) then
    raise exception 'reason required';
  end if;
  select x.status into was from public.reviews x where x.id = rid for update;
  update public.reviews set status = case when hide then 'hidden' else 'published' end
   where id = rid returning * into r;
  if not found then raise exception 'not found'; end if;
  insert into public.mod_log (actor_id, action, target_user, target_review, detail)
  values (auth.uid(), case when hide then 'review_hide' else 'review_restore' end, r.user_id, rid,
          case when hide then jsonb_build_object('reason', btrim(reason)) else '{}'::jsonb end);
  if r.status is distinct from was and r.user_id is distinct from auth.uid() then
    insert into public.notifications (user_id, kind, data)
    values (r.user_id, case when hide then 'review_hidden' else 'review_restored' end,
            jsonb_build_object('review', rid, 'game', r.game_slug)
            || case when hide then jsonb_build_object('reason', btrim(reason)) else '{}'::jsonb end);
  end if;
end $$;
