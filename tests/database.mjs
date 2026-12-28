import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
export async function database() {
  const db = new PGlite();
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/202612270001_one.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/202612280001_crm.sql",import.meta.url),"utf8"));
  return {
    db,
    async register(id,email,name) {
      await db.query("insert into auth.users values($1,$2,$3)", [id,email,JSON.stringify({full_name:name,role:"admin"})]);
    },
    async as(id,sql,args=[]) {
      return db.transaction(async tx => {
        await tx.exec("set local role authenticated");
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
        return (await tx.query(sql,args)).rows;
      });
    },
  };
}
