import 'server-only';
import { mkdirSync } from 'node:fs';

export interface Sql { query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[] }> }
interface Db extends Sql { tx<T>(fn: (q: Sql) => Promise<T>): Promise<T> }

const SCHEMA = `
create table if not exists events (seq bigserial primary key, brand text not null, id text not null, type text not null, payload jsonb not null, at timestamptz not null, by_user text not null, via text, saved_at timestamptz not null default now(), unique (brand, id));
create index if not exists events_brand on events (brand, seq);
create table if not exists kv (k text primary key, v jsonb not null);
create table if not exists files (id text primary key, brand text not null, mime text not null, name text, data bytea not null, at timestamptz not null default now());
create table if not exists chat (id bigserial primary key, brand text not null, user_id text not null, role text not null, body jsonb not null, at timestamptz not null default now());
create index if not exists chat_user on chat (brand, user_id, id);
`;

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    if (!process.env.APP_SECRET || process.env.APP_SECRET.length < 24) throw new Error('APP_SECRET manquant (24 caractères au moins) alors que DATABASE_URL est défini.');
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: url, max: 5 });
    await pool.query(SCHEMA);
    return {
      query: (t, p) => pool.query(t, p as any[]) as any,
      async tx(fn) {
        const c = await pool.connect();
        try { await c.query('begin'); const r = await fn({ query: (t, p) => c.query(t, p as any[]) as any }); await c.query('commit'); return r; }
        catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
      },
    };
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL est obligatoire en ligne.');
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.DATA_DIR || '.data';
  mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(`${dir}/pg`);
  await pg.exec(SCHEMA);
  return { query: (t, p) => pg.query(t, p as any[]) as any, tx: (fn) => pg.transaction((t) => fn({ query: (a, p) => t.query(a, p as any[]) as any })) as any };
}

const g = globalThis as unknown as { __db?: Promise<Db> };
export const db = () => (g.__db ??= open().catch((e) => { g.__db = undefined; throw e; }));
export const embedded = () => !process.env.DATABASE_URL;

export async function kvGet<T>(k: string): Promise<T | undefined> { return (await (await db()).query<{ v: T }>('select v from kv where k = $1', [k])).rows[0]?.v; }
export async function kvSet(k: string, v: unknown, q?: Sql) { await (q ?? (await db())).query('insert into kv (k, v) values ($1, $2::jsonb) on conflict (k) do update set v = excluded.v', [k, JSON.stringify(v)]); }
