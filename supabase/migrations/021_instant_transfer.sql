-- GGI — 021: დამტკიცებული ბარათის გადატანა მაშინვე (QA 4.1).
-- გაშვება: Supabase → SQL Editor → ჩასვი მთელი ფაილი → Run. ერთხელ, წინა მიგრაციების შემდეგ.
--
-- აქამდე დამტკიცებულ ბარათს კატალოგში GitHub-ის განრიგი (.github/workflows/cards.yml, საათში ერთხელ) გადაიტანდა,
-- განრიგი კი საათობით აგვიანებს. ახლა ბარათის დამტკიცებისთანავე ბაზა თვითონ სთხოვს GitHub-ს ამ workflow-ის გაშვებას
-- (POST /repos/<რეპო>/actions/workflows/<ფაილი>/dispatches, pg_net-ით). განრიგი და გუნდის გვერდის „გაუშვი ხელით“ რჩება.
--
-- GitHub-ის გასაღებს (fine-grained token, მხოლოდ ამ რეპოზე, Actions: Read and write) მფლობელი თვითონ ინახავს
-- Supabase Vault-ში სახელით github_dispatch_token. გასაღების გარეშე არაფერი ხდება (როგორც აქამდე).
-- გასაღებს ვერცერთი ფუნქცია ვერ აბრუნებს და ვერცერთი სტუმარი/წევრი/ადმინი ვერ კითხულობს: მას მხოლოდ request_transfer
-- კითხულობს მოთხოვნის სათაურისთვის.
--
-- წესები:
-- * ერთ 2 წუთში მაქსიმუმ ერთი გაშვება (transfer_state.last_dispatch_at). ამ დროში დამტკიცებულ ბარათს გაშვებული
--   workflow ბოლოს თვითონ ამოწმებს და, თუ რამე დარჩა, თავის თავს კიდევ ერთხელ უშვებს (cards.yml, „ხელახლა შემოწმება“).
-- * მოთხოვნა იგზავნება მხოლოდ მაშინ, როცა დამტკიცება შეინახა: pg_net რიგში ჩაწერილ მოთხოვნას გზავნის ტრანზაქციის
--   დასრულების შემდეგ, ხოლო გაუქმებული დამტკიცებისას რიგიც უქმდება.
-- * ქსელის, Vault-ის ან pg_net-ის ნებისმიერი შეცდომა დამტკიცებას ვერ ჩაშლის: ფუნქცია შეცდომას იჭერს და აბრუნებს 'failed'.

-- pg_net: Supabase-ზე ხელმისაწვდომია, მაგრამ ჩასართავია. სადაც არ არის (მაგ. ლოკალური ტესტი), უბრალოდ გამოვტოვებთ.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
exception when others then
  raise notice 'pg_net ვერ ჩაირთო (%): ავტომატური გადატანა არ იმუშავებს, სანამ Database → Extensions-ში არ ჩართავ', sqlerrm;
end $$;

-- ── პარამეტრები და ბოლო გაშვება ─────────────────────────────────────────────
-- ერთი სტრიქონი. რეპო და workflow აქ ინახება, რომ საჭიროებისას SQL-ით შეიცვალოს. გასაღები აქ არ ინახება.
create table public.transfer_state (
  id boolean primary key default true check (id),
  repo text not null default 'chubabria/ggi' check (repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  workflow text not null default 'cards.yml' check (workflow ~ '^[A-Za-z0-9_.-]+[.]ya?ml$'),
  ref text not null default 'main' check (ref ~ '^[A-Za-z0-9_./-]{1,100}$'),
  last_dispatch_at timestamptz,
  last_request_id bigint
);
insert into public.transfer_state default values;
alter table public.transfer_state enable row level security;
revoke all on public.transfer_state from public, anon, authenticated, service_role;

-- ── გაშვების თხოვნა GitHub-ისთვის ───────────────────────────────────────────
-- აბრუნებს: 'sent' (რიგში ჩაიწერა), 'no-token' (გასაღები არ არის), 'debounced' (ბოლო 2 წუთში უკვე გაიგზავნა), 'failed'.
-- p_force = true უგულებელყოფს 2 წუთის წესს (მფლობელის შემოწმებისთვის SQL Editor-იდან). კლიენტებს ეს ფუნქცია დაკეტილი აქვთ.
create function public.request_transfer(p_force boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  tok text;
  st public.transfer_state;
  rid bigint;
begin
  begin
    select s.decrypted_secret into tok from vault.decrypted_secrets s where s.name = 'github_dispatch_token' limit 1;
  exception when others then
    tok := null; -- Vault არ არის ან წაკითხვა ვერ მოხერხდა
  end;
  tok := btrim(coalesce(tok, ''));
  if tok = '' then return 'no-token'; end if;

  begin
    -- ერთდროულ დამტკიცებებს სტრიქონის ჩაკეტვა ალაგებს: მეორე ხედავს პირველის დროს და ჩერდება.
    update public.transfer_state t set last_dispatch_at = now()
     where t.id and (p_force or t.last_dispatch_at is null or t.last_dispatch_at <= now() - interval '2 minutes')
    returning t.* into st;
    if not found then return 'debounced'; end if;

    rid := net.http_post(
      url := format('https://api.github.com/repos/%s/actions/workflows/%s/dispatches', st.repo, st.workflow),
      body := jsonb_build_object('ref', st.ref),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || tok,
        'Accept', 'application/vnd.github+json',
        'X-GitHub-Api-Version', '2022-11-28',
        'User-Agent', 'ggi-supabase',
        'Content-Type', 'application/json'),
      timeout_milliseconds := 10000);
    update public.transfer_state t set last_request_id = rid where t.id;
    return 'sent';
  exception when others then
    -- ბლოკის ცვლილებები (დროის ჩანიშვნაც) უქმდება: შემდეგი დამტკიცება ისევ სცდის. შეცდომის ტექსტს არ ვაბრუნებთ.
    return 'failed';
  end;
end $$;
revoke execute on function public.request_transfer(boolean) from public, anon, authenticated, service_role;

-- ── ბარათის დამტკიცება → გაშვება ─────────────────────────────────────────────
-- decide_card-იც და პანელიდან ხელით შეცვლილი სტატუსიც აქ გადის. ფუნქცია შეცდომას არასდროს აბრუნებს.
create function public.transfer_on_card_approve() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.request_transfer(false);
  return null;
exception when others then
  return null;
end $$;
revoke execute on function public.transfer_on_card_approve() from public, anon, authenticated, service_role;

create trigger game_cards_transfer after update of status on public.game_cards
  for each row when (new.status = 'approved' and old.status is distinct from 'approved')
  execute function public.transfer_on_card_approve();

-- ── გუნდის გვერდისთვის: ჩართულია თუ არა და როდის გაეშვა ბოლოს ─────────────────
-- მხოლოდ ადმინს. გასაღების მნიშვნელობას არ აბრუნებს, მხოლოდ იმას, არის თუ არა.
-- code: GitHub-ის პასუხის კოდი ბოლო თხოვნაზე (204 = მიიღო), თუ pg_net-მა ის ჯერ შეინახა (ინახავს რამდენიმე საათი).
create function public.transfer_status()
returns table (enabled boolean, last_dispatch_at timestamptz, code integer)
language plpgsql stable security definer set search_path = '' as $$
declare on_ boolean := false; st public.transfer_state; c integer;
begin
  if public.my_rank() < 2 then raise exception 'forbidden'; end if;
  begin
    on_ := exists (select 1 from vault.decrypted_secrets s where s.name = 'github_dispatch_token' and btrim(coalesce(s.decrypted_secret, '')) <> '');
  exception when others then on_ := false;
  end;
  select * into st from public.transfer_state t where t.id;
  if st.last_request_id is not null then
    begin
      select r.status_code into c from net._http_response r where r.id = st.last_request_id;
    exception when others then c := null;
    end;
  end if;
  return query select on_, st.last_dispatch_at, c;
end $$;
revoke execute on function public.transfer_status() from public, anon;
grant execute on function public.transfer_status() to authenticated;
