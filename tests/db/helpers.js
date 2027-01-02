// ლოკალური Postgres (PGlite) მეხსიერებაში: ტესტები რეალურ ბაზას არ ეხება.
// ვქმნით იმას, რაც Supabase-ს თავისით აქვს (auth სქემა, როლები, ნაგულისხმევი უფლებები), მერე ვუშვებთ supabase/schema.sql-ს.
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    email_confirmed_at timestamptz default now(),
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  -- Supabase-ში public სქემის ყველა ახალ ცხრილსა და ფუნქციაზე anon/authenticated-ს სრული უფლება ეძლევა;
  -- დაცვა მთლიანად RLS-სა და schema.sql-ის revoke/grant-ებზეა. ტესტი სწორედ ამას ამოწმებს.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  -- Supabase Storage: ფაილების სია ჩვეულებრივი ცხრილია (storage.objects), რომელსაც RLS იცავს. ნამდვილ ბაზაზე მას
  -- Storage-ის სერვისი ავსებს შესული წევრის სახელით; ტესტში იგივეს პირდაპირ insert/delete-ით ვაკეთებთ.
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner_id text default nullif(current_setting('request.jwt.claim.sub', true), ''),
    created_at timestamptz default now(),
    metadata jsonb,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  -- Supabase Vault (საიდუმლოებები): ნამდვილზე დაშიფრულია, ტესტში ჩვეულებრივი ცხრილია. სტუმარს და წევრს წვდომა არ აქვთ.
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text not null default '');
  create view vault.decrypted_secrets as select id, name, description, secret, secret as decrypted_secret from vault.secrets;
  -- pg_net: ნამდვილი გაფართოება HTTP მოთხოვნას რიგში წერს და ტრანზაქციის შემდეგ გზავნის. ტესტში მხოლოდ ვიწერთ,
  -- რა გაიგზავნებოდა (net.sent), და პასუხს თვითონ ვდებთ net._http_response-ში.
  create schema net;
  create table net.sent (id bigserial primary key, url text, body jsonb, headers jsonb, timeout_milliseconds int);
  create table net._http_response (id bigint, status_code integer, content text, created timestamptz default now());
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
                                headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds integer default 5000)
    returns bigint language sql as
    $$ insert into net.sent (url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds) returning id $$;
`;

// as(SERVICE, …) = სერვერის გასაღებით (service_role), როგორც მეილის სკრიპტი.
export const SERVICE = Symbol('service_role');

export async function createDb({ upTo = null, before = null } = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(fs.readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));
  // მერე მიგრაციები რიგით, როგორც ნამდვილ ბაზაზე. upTo-ით ტესტს შეუძლია ძველ ვერსიაზე გაჩერდეს.
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    if (upTo && f > upTo) break;
    if (before) await before(db, f);
    await db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  }

  // მოთხოვნა კონკრეტული მომხმარებლის სახელით (userId = null ნიშნავს სტუმარს).
  async function as(userId, sql, params = []) {
    await db.exec('begin');
    try {
      await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId && userId !== SERVICE ? userId : '']);
      await db.exec(`set local role ${userId === SERVICE ? 'service_role' : userId ? 'authenticated' : 'anon'}`);
      const res = await db.query(sql, params);
      await db.exec('commit');
      return res;
    } catch (err) {
      await db.exec('rollback');
      throw err;
    }
  }

  // ადმინი (Supabase-ის პანელი): RLS-ს გვერდს უვლის.
  const admin = (sql, params = []) => db.query(sql, params);

  // ნამდვილი რეგისტრაცია: პროფილს ბაზის ტრიგერი ქმნის (019-დან შემთხვევითი სახელით).
  async function signUpRaw(meta = {}, email = null) {
    const { rows } = await admin('insert into auth.users (raw_user_meta_data, email) values ($1, $2) returning id', [JSON.stringify(meta), email]);
    return rows[0].id;
  }

  // ტესტების უმეტესობისთვის: სახელი ზუსტად ცნობილი უნდა იყოს. meta-ში name/full_name = სახელი, თითქოს წევრმა თვითონ
  // ჩაწერა; მის გარეშე სახელი ცარიელია (null). შემთხვევითი სახელის ტესტები signUpRaw-ს იყენებს.
  let hasFlag = null;
  async function signUp(meta = {}, email = null) {
    const id = await signUpRaw(meta, email);
    const name = meta.full_name ?? meta.name ?? null;
    const value = name == null ? null : String(name).slice(0, 40);
    // ძველ ვერსიაზე (upTo, 019-მდე) name_auto სვეტი ჯერ არ არსებობს.
    hasFlag ??= (await admin(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'name_auto'`)).rows.length > 0;
    await admin(`update public.profiles set display_name = $2${hasFlag ? ', name_auto = false' : ''} where id = $1`, [id, value]);
    return id;
  }

  return { db, as, admin, signUp, signUpRaw };
}

export const LONG = 'ეს არის საკმარისად გრძელი რევიუ, მინიმუმ ოცდაათი სიმბოლო.';
