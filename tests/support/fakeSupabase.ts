/**
 * A minimal stand-in for the supabase-js client used by route handlers in
 * tests. It implements only the query-builder calls this app makes, and
 * executes them as real SQL against the test database *as the given user*
 * (role `authenticated` + JWT claims), so RLS policies, constraints and the
 * save_daily_log / consume_ai_quota functions behave exactly as in Supabase.
 *
 * It is a test double for PostgREST, not a general implementation.
 */
import type { TestDb } from "../db/harness";

type Row = Record<string, unknown>;
type Filter = { sql: (i: number) => string; values: unknown[] };

interface Result {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s: string) => {
  if (!IDENT.test(s)) throw new Error(`fakeSupabase: unsafe identifier ${s}`);
  return `"${s}"`;
};
const cols = (spec: string) =>
  spec.trim() === "*" ? "*" : spec.split(",").map((c) => ident(c.trim())).join(", ");

const encode = (v: unknown) =>
  v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v;

/** Functions that `returns table (...)` — PostgREST returns them as arrays. */
const SET_RETURNING = new Set(["consume_ai_quota"]);

class QueryBuilder implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectCols = "*";
  private returning: string | null = null;
  private filters: Filter[] = [];
  private orders: string[] = [];
  private limitN: number | null = null;
  private rows: Row[] = [];
  private patch: Row = {};
  private onConflict: string | null = null;
  private mode: "many" | "single" | "maybeSingle" = "many";
  private countMode = false;
  private head = false;

  constructor(private readonly db: TestDb, private readonly userId: string | null, private readonly table: string) {
    ident(table);
  }

  select(spec = "*", opts?: { count?: "exact"; head?: boolean }) {
    if (this.op === "select") this.selectCols = spec;
    else this.returning = spec;
    this.countMode = opts?.count === "exact";
    this.head = !!opts?.head;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.rows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.rows = Array.isArray(rows) ? rows : [rows];
    this.onConflict = opts?.onConflict ?? null;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  private where(col: string, opSql: string, value: unknown) {
    this.filters.push({ sql: (i) => `${ident(col)} ${opSql} $${i}`, values: [value] });
    return this;
  }
  eq(col: string, v: unknown) {
    return this.where(col, "=", v);
  }
  gte(col: string, v: unknown) {
    return this.where(col, ">=", v);
  }
  lte(col: string, v: unknown) {
    return this.where(col, "<=", v);
  }
  in(col: string, values: unknown[]) {
    this.filters.push({ sql: (i) => `${ident(col)} = any($${i})`, values: [values] });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push(`${ident(col)} ${opts?.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybeSingle";
    return this;
  }

  private whereSql(params: unknown[]): string {
    if (this.filters.length === 0) return "";
    return (
      " where " +
      this.filters
        .map((f) => {
          params.push(...f.values);
          return f.sql(params.length);
        })
        .join(" and ")
    );
  }

  private build(): { sql: string; params: unknown[] } {
    const params: unknown[] = [];
    const t = `public.${ident(this.table)}`;
    const ret = this.returning !== null ? ` returning ${cols(this.returning)}` : "";
    switch (this.op) {
      case "select": {
        const what = this.countMode ? "count(*)::int as count" : cols(this.selectCols);
        let sql = `select ${what} from ${t}${this.whereSql(params)}`;
        if (!this.countMode && this.orders.length) sql += ` order by ${this.orders.join(", ")}`;
        if (!this.countMode && this.limitN !== null) sql += ` limit ${Number(this.limitN)}`;
        return { sql, params };
      }
      case "insert":
      case "upsert": {
        const keys = Object.keys(this.rows[0] ?? {});
        const values = this.rows
          .map((r) => `(${keys.map((k) => (params.push(encode(r[k])), `$${params.length}`)).join(", ")})`)
          .join(", ");
        let sql = `insert into ${t} (${keys.map(ident).join(", ")}) values ${values}`;
        if (this.op === "upsert") {
          const target = (this.onConflict ?? "id").split(",").map((c) => ident(c.trim()));
          const updates = keys.filter((k) => !this.onConflict?.split(",").includes(k));
          sql += ` on conflict (${target.join(", ")}) do update set ${updates.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(", ")}`;
        }
        return { sql: sql + ret, params };
      }
      case "update": {
        const sets = Object.entries(this.patch)
          .map(([k, v]) => (params.push(encode(v)), `${ident(k)} = $${params.length}`))
          .join(", ");
        return { sql: `update ${t} set ${sets}${this.whereSql(params)}${ret}`, params };
      }
      case "delete":
        return { sql: `delete from ${t}${this.whereSql(params)}${ret}`, params };
    }
  }

  private async execute(): Promise<Result> {
    const { sql, params } = this.build();
    try {
      const rows = (await this.db.as(this.userId, (q) => q<Row>(sql, params))).rows;
      if (this.countMode) return { data: this.head ? null : [], error: null, count: Number(rows[0]?.count ?? 0) };
      if (this.op !== "select" && this.returning === null) return { data: null, error: null };
      if (this.mode === "many") return { data: rows, error: null };
      if (rows.length > 1) return { data: null, error: { message: "multiple rows returned", code: "PGRST116" } };
      if (rows.length === 0) {
        return this.mode === "single"
          ? { data: null, error: { message: "no rows returned", code: "PGRST116" } }
          : { data: null, error: null };
      }
      return { data: rows[0], error: null };
    } catch (err) {
      const e = err as { message: string; code?: string };
      return { data: null, error: { message: e.message, code: e.code } };
    }
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return this.execute().then(onFulfilled, onRejected);
  }
}

export interface FakeSupabase {
  from(table: string): QueryBuilder;
  rpc(fn: string, args: Record<string, unknown>): Promise<Result>;
  /** Number of rpc calls by name (for "atomic single call" assertions). */
  rpcCalls: Record<string, number>;
}

export function fakeSupabase(db: TestDb, userId: string | null): FakeSupabase {
  const rpcCalls: Record<string, number> = {};
  return {
    rpcCalls,
    from: (table) => new QueryBuilder(db, userId, table),
    async rpc(fn, args) {
      ident(fn);
      rpcCalls[fn] = (rpcCalls[fn] ?? 0) + 1;
      const entries = Object.entries(args);
      const params = entries.map(([, v]) => encode(v));
      const call = `public.${ident(fn)}(${entries.map(([k], i) => `${ident(k)} => $${i + 1}`).join(", ")})`;
      try {
        const rows = (await db.as(userId, (q) => q<Row>(`select * from ${call}`, params))).rows;
        if (SET_RETURNING.has(fn)) return { data: rows, error: null };
        const row = rows[0] ?? null;
        // Scalar-returning functions come back from PostgREST as the bare value.
        const keys = row ? Object.keys(row) : [];
        return { data: keys.length === 1 && keys[0] === fn ? row![fn] : row, error: null };
      } catch (err) {
        const e = err as { message: string; code?: string };
        return { data: null, error: { message: e.message, code: e.code } };
      }
    },
  };
}
