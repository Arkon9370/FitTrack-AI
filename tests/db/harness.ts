/**
 * Database test harness.
 *
 * - With DATABASE_URL set (e.g. local Supabase from `supabase start`, where
 *   `supabase db reset` has already applied supabase/migrations), tests run
 *   against that real Postgres.
 * - Without it, an in-process PGlite Postgres is created, a minimal shim of
 *   the Supabase pieces the schema depends on is installed (roles, the auth
 *   schema, auth.uid(), default grants), and every migration is applied from
 *   empty in filename order.
 *
 * Queries "as a user" run inside a transaction with `set local role
 * authenticated` and the JWT claims GUC that Supabase's auth.uid() reads, so
 * RLS is evaluated exactly as it is for PostgREST requests.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
}

export interface TestDb {
  mode: "supabase" | "pglite";
  /** Runs as the connecting superuser (bypasses RLS) — for fixtures only. */
  admin<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  /** Runs `fn` in a transaction as the `authenticated` role for `userId` (or `anon` when null). */
  as<T>(userId: string | null, fn: (q: Queryable) => Promise<T>): Promise<T>;
  createUser(): Promise<string>;
  close(): Promise<void>;
}

export type Queryable = <T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
) => Promise<QueryResult<T>>;

const MIGRATIONS_DIR = path.resolve(__dirname, "../../supabase/migrations");

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => path.join(MIGRATIONS_DIR, f));
}

const SUPABASE_SHIM = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz not null default now()
);
-- Same definition Supabase ships.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
`;

class TxError extends Error {}

const PG_DATE = 1082;
const PG_TIMESTAMPTZ = 1184;
const PG_NUMERIC = 1700;

/**
 * Opens the test database. `pglite: true` forces the in-process database
 * (route tests always use it). DATABASE_URL must point at localhost: these
 * tests create users and write rows, so they refuse to touch a remote DB.
 */
export async function openTestDb(opts: { pglite?: boolean } = {}): Promise<TestDb> {
  const url = process.env.DATABASE_URL;
  if (url && !opts.pglite) {
    const host = new URL(url).hostname;
    if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
      throw new Error(`Refusing to run database tests against non-local host ${host}`);
    }
    return openPg(url);
  }
  return openPglite();
}

async function openPglite(): Promise<TestDb> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  // Match PostgREST's JSON: dates/timestamps as strings, numerics as numbers.
  const db = new PGlite({
    extensions: { pgcrypto },
    parsers: { [PG_DATE]: (v: string) => v, [PG_TIMESTAMPTZ]: (v: string) => v, [PG_NUMERIC]: (v: string) => Number(v) },
  });
  await db.exec(SUPABASE_SHIM);
  for (const file of migrationFiles()) {
    try {
      await db.exec(readFileSync(file, "utf8"));
    } catch (err) {
      throw new Error(`Migration failed: ${path.basename(file)}: ${(err as Error).message}`);
    }
  }

  const admin = async <T>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)) as QueryResult<T>;

  return {
    mode: "pglite",
    admin,
    async as(userId, fn) {
      return db.transaction(async (tx) => {
        await setRole(tx.query.bind(tx), userId);
        const q: Queryable = async <R>(sql: string, params: unknown[] = []) =>
          (await tx.query<R>(sql, params)) as QueryResult<R>;
        return fn(q);
      });
    },
    async createUser() {
      const id = randomUUID();
      await admin("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
      return id;
    },
    close: () => db.close(),
  };
}

async function openPg(url: string): Promise<TestDb> {
  const { Client, types } = await import("pg");
  const client = new Client({
    connectionString: url,
    types: {
      getTypeParser: ((oid: number, format?: "text" | "binary") => {
        if (oid === PG_DATE || oid === PG_TIMESTAMPTZ) return (v: string) => v;
        if (oid === PG_NUMERIC) return (v: string) => Number(v);
        return types.getTypeParser(oid, format);
      }) as typeof types.getTypeParser,
    },
  });
  await client.connect();

  const admin = async <T>(sql: string, params: unknown[] = []) =>
    (await client.query(sql, params)) as unknown as QueryResult<T>;

  return {
    mode: "supabase",
    admin,
    async as(userId, fn) {
      await client.query("begin");
      try {
        await setRole((sql, params) => client.query(sql, params), userId);
        const q: Queryable = async <R>(sql: string, params: unknown[] = []) =>
          (await client.query(sql, params)) as unknown as QueryResult<R>;
        const result = await fn(q);
        await client.query("commit");
        return result;
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
    },
    async createUser() {
      const id = randomUUID();
      await admin(
        `insert into auth.users (id, email, aud, role, instance_id)
         values ($1, $2, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000')`,
        [id, `${id}@test.local`]
      );
      return id;
    },
    close: () => client.end(),
  };
}

async function setRole(
  run: (sql: string, params?: unknown[]) => Promise<unknown>,
  userId: string | null
) {
  if (userId) {
    await run("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await run("set local role authenticated");
  } else {
    await run("select set_config('request.jwt.claims', '', true)");
    await run("set local role anon");
  }
}

/** Runs fn and returns the Postgres error (or null if it succeeded). */
export async function pgError(fn: () => Promise<unknown>): Promise<{ message: string; code?: string } | null> {
  try {
    await fn();
    return null;
  } catch (err) {
    if (err instanceof TxError) throw err;
    const e = err as { message: string; code?: string };
    return { message: e.message, code: e.code };
  }
}
