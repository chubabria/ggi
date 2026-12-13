-- GGI — 020: სუპერ ადმინი საკუთარ განაცხადსაც განიხილავს (კონტენტის დამტკიცების რიგები).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთლიანად → Run. ეშვება ერთხელ, წინა მიგრაციების (018, 019) შემდეგ.
-- აქამდე საკუთარ განაცხადს (დეველოპერის მოთხოვნა, თამაშის ბარათი, გამომცემლის განაცხადი, pitch) ვერავინ წყვეტდა.
-- საიტს ჯერ ერთი სუპერ ადმინი ჰყავს, ამიტომ მისი სტუდიის ბარათებს ვერავინ ამტკიცებდა. ახლა უმაღლეს საფეხურს
-- (super_admin, my_rank() = 3) საკუთარის დამტკიცება/უარყოფა შეუძლია; ადმინი და მოდერატორი ისევ ვერ წყვეტენ საკუთარს.
-- ასეთი გადაწყვეტილება ჟურნალში (mod_log) detail.self = true-ით იწერება, რომ გუნდმა დაინახოს.
-- უცვლელი რჩება: საკუთარი როლი, ქულა, ბეჯი, „მაქვს ეს თამაში“ (ქულაა), ტესტის ანგარიში (ბეჯია), საკუთარი ნაწერის
-- მოდერაცია, მოწონება/შეტყობინება, გამომცემლის შესწორება გუნდის მხრიდან. ფუნქციები ქვემოთ იგივეა, რაც 014/015/018-ში;
-- იცვლება მხოლოდ საკუთარის შემოწმება და ჟურნალის detail.

-- ── დეველოპერის მოთხოვნა (014) ────────────────────────────────────────────
create or replace function public.decide_studio_claim(cid uuid, verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare c public.studio_claims; why text := btrim(coalesce(p_reason, '')); own boolean;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if verdict is null or verdict not in ('approved', 'rejected', 'revoked') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if verdict <> 'approved' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into c from public.studio_claims x where x.id = cid for update;
  if not found then raise exception 'not found'; end if;
  own := c.user_id = auth.uid();
  if own and public.my_rank() < 3 then raise exception 'not yourself'; end if;
  if (verdict = 'revoked' and c.status <> 'approved') or (verdict <> 'revoked' and c.status <> 'pending') then
    raise exception 'already decided';
  end if;
  update public.studio_claims set status = verdict, reason = case when verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now() where id = cid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'studio_' || case verdict when 'approved' then 'approve' when 'rejected' then 'reject' else 'revoke' end, c.user_id,
          jsonb_build_object('studio', c.studio_slug) || case when verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end
          || case when own then jsonb_build_object('self', true) else '{}'::jsonb end);
end $$;
revoke execute on function public.decide_studio_claim(uuid, text, text) from public, anon;
grant execute on function public.decide_studio_claim(uuid, text, text) to authenticated;

-- ── თამაშის ბარათი (015) ──────────────────────────────────────────────────
create or replace function public.decide_card(sid uuid, verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare x public.game_cards; why text := btrim(coalesce(p_reason, '')); own boolean;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if verdict is null or verdict not in ('approved', 'rejected') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if verdict = 'rejected' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into x from public.game_cards g where g.id = sid for update;
  if not found then raise exception 'not found'; end if;
  own := x.user_id = auth.uid();
  if own and public.my_rank() < 3 then raise exception 'not yourself'; end if;
  if x.status <> 'pending' then raise exception 'already decided'; end if;
  if verdict = 'approved' then
    if x.kind = 'new' and coalesce(public.game_studio(x.game_slug), x.studio_slug) <> x.studio_slug then raise exception 'slug taken'; end if;
    if x.kind = 'edit' and public.game_studio(x.game_slug) is distinct from x.studio_slug then raise exception 'stale card'; end if;
  end if;
  update public.game_cards set status = verdict, reason = case when verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now() where id = sid;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case verdict when 'approved' then 'card_approve' else 'card_reject' end, x.user_id,
          jsonb_build_object('game', x.game_slug, 'studio', x.studio_slug, 'kind', x.kind, 'name', x.card ->> 'name')
          || case when verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end
          || case when own then jsonb_build_object('self', true) else '{}'::jsonb end);
end $$;
revoke execute on function public.decide_card(uuid, text, text) from public, anon;
grant execute on function public.decide_card(uuid, text, text) to authenticated;

-- ── გამომცემლის განაცხადი (018) ───────────────────────────────────────────
create or replace function public.decide_publisher(p_id uuid, p_verdict text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare p public.publishers; why text := btrim(coalesce(p_reason, '')); own boolean;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_verdict is null or p_verdict not in ('approved', 'rejected', 'paused') or char_length(why) > 300 then raise exception 'bad decision'; end if;
  if p_verdict <> 'approved' and char_length(why) < 3 then raise exception 'reason required'; end if;
  select * into p from public.publishers x where x.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  own := coalesce(p.applicant_id = auth.uid(), false) or coalesce(p.owner_id = auth.uid(), false);
  if own and public.my_rank() < 3 then raise exception 'not yourself'; end if;
  if (p_verdict = 'approved' and p.status not in ('pending', 'paused')) or (p_verdict = 'rejected' and p.status <> 'pending')
     or (p_verdict = 'paused' and p.status <> 'approved') then
    raise exception 'already decided';
  end if;
  update public.publishers set status = p_verdict, reason = case when p_verdict = 'approved' then '' else why end,
         decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = p_id;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), 'publisher_' || case p_verdict when 'approved' then 'approve' when 'rejected' then 'reject' else 'suspend' end,
          coalesce(p.owner_id, p.applicant_id),
          jsonb_build_object('publisher', p.slug, 'name', p.name) || case when p_verdict = 'approved' then '{}'::jsonb else jsonb_build_object('reason', why) end
          || case when own then jsonb_build_object('self', true) else '{}'::jsonb end);
  if p_verdict = 'approved' then perform public.pitch_fanout(null, p_id, true); end if;
end $$;
revoke execute on function public.decide_publisher(uuid, text, text) from public, anon;
grant execute on function public.decide_publisher(uuid, text, text) to authenticated;

-- ── pitch (018) ───────────────────────────────────────────────────────────
create or replace function public.decide_pitch(p_id uuid, p_verdict text, p_note text default '', p_exclude uuid[] default '{}') returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.pitches; txt text := btrim(coalesce(p_note, '')); n integer := 0; own boolean;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  if p_verdict is null or p_verdict not in ('approved', 'returned') or char_length(txt) > 600 then raise exception 'bad decision'; end if;
  if p_verdict = 'returned' and char_length(txt) < 3 then raise exception 'reason required'; end if;
  if cardinality(coalesce(p_exclude, '{}'::uuid[])) > 200 then raise exception 'bad decision'; end if;
  select * into x from public.pitches y where y.id = p_id for update;
  if not found then raise exception 'not found'; end if;
  -- საკუთარი სტუდიის თამაში (ავტორი ან სტუდიის დადასტურებული წევრი): წყვეტს მხოლოდ სუპერ ადმინი.
  own := coalesce(x.user_id = auth.uid(), false) or public.owns_game(x.game_slug);
  if own and public.my_rank() < 3 then raise exception 'not yourself'; end if;
  if x.status <> 'pending' then raise exception 'already decided'; end if;
  if p_verdict = 'approved' then
    update public.pitches set status = 'live', staff_note = txt, excluded = coalesce(p_exclude, '{}'::uuid[]),
           reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = p_id;
    n := public.pitch_fanout(p_id, null, false);
    insert into public.notifications (user_id, kind, data)
    select x.user_id, 'pitch_approved', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'count', n) where x.user_id is not null;
  else
    update public.pitches set status = 'returned', staff_note = txt, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = p_id;
    insert into public.notifications (user_id, kind, data)
    select x.user_id, 'pitch_returned', jsonb_build_object('pitch', x.id, 'game', x.game_slug, 'note', txt) where x.user_id is not null;
  end if;
  insert into public.mod_log (actor_id, action, target_user, detail)
  values (auth.uid(), case when p_verdict = 'approved' then 'pitch_approve' else 'pitch_return' end, x.user_id,
          jsonb_build_object('pitch', x.id, 'game', x.game_slug)
          || case when p_verdict = 'approved' then jsonb_build_object('count', n, 'excluded', cardinality(coalesce(p_exclude, '{}'::uuid[])))
                  else jsonb_build_object('reason', txt) end
          || case when own then jsonb_build_object('self', true) else '{}'::jsonb end);
  return n;
end $$;
revoke execute on function public.decide_pitch(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.decide_pitch(uuid, text, text, uuid[]) to authenticated;
