// ლოკალური Postgres (PGlite) მეხსიერებაში: ტესტები რეალურ ბაზას არ ეხება.
// ვქმნით იმას, რაც Supabase-ს თავისით აქვს (auth სქემა, როლები, ნაგულისხმევი უფლებები), მერე ვუშვებთ supabase/schema.sql-ს.
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  -- Supabase-ში public სქემის ყველა ახალ ცხრილსა და ფუნქციაზე anon/authenticated-ს სრული უფლება ეძლევა;
  -- დაცვა მთლიანად RLS-სა და schema.sql-ის revoke/grant-ებზეა. ტესტი სწორედ ამას ამოწმებს.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

export async function createDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(fs.readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));

  // მოთხოვნა კონკრეტული მომხმარებლის სახელით (userId = null ნიშნავს სტუმარს).
  async function as(userId, sql, params = []) {
    await db.exec('begin');
    try {
      await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await db.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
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

  async function signUp(meta = {}) {
    const { rows } = await admin('insert into auth.users (raw_user_meta_data) values ($1) returning id', [JSON.stringify(meta)]);
    return rows[0].id;
  }

  return { db, as, admin, signUp };
}

export const LONG = 'ეს არის საკმარისად გრძელი რევიუ, მინიმუმ ოცდაათი სიმბოლო.';
