#!/usr/bin/env node
/**
 * Prints the env vars the app and tests need, read from the running local
 * Supabase stack (`supabase status`), as KEY=value lines.
 *
 *   node scripts/supabase-env.mjs >> "$GITHUB_ENV"     # CI
 *   node scripts/supabase-env.mjs > .env.local          # then add AI_PROVIDER=mock
 *
 * Works with both the Docker stack and the newer native stack, whose JSON
 * shapes differ (flat vs nested "env"). Local stack keys are public demo
 * values, never production secrets.
 */
import { execFileSync } from "node:child_process";

const supabaseBin = process.env.SUPABASE_BIN ?? "supabase";
// CLI variants differ: newer ones want --output-format, older ones -o.
const ARG_SETS = [
  ["status", "--output-format", "json"],
  ["status", "-o", "json"],
];
const COMMANDS = [
  [supabaseBin, []],
  ["npx", ["-y", "supabase"]],
];

let raw;
outer: for (const [cmd, prefix] of COMMANDS) {
  for (const args of ARG_SETS) {
    try {
      raw = execFileSync(cmd, [...prefix, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      if (raw.includes("{")) break outer;
    } catch {
      // try the next variant
    }
  }
}
if (!raw || !raw.includes("{")) {
  console.error("supabase-env: could not read `supabase status`. Is the local stack running (npx supabase start)?");
  process.exit(1);
}
const status = JSON.parse(raw.slice(raw.indexOf("{")));

function find(obj, key) {
  if (obj && typeof obj === "object") {
    if (typeof obj[key] === "string" && obj[key]) return obj[key];
    for (const v of Object.values(obj)) {
      const r = find(v, key);
      if (r) return r;
    }
  }
  return undefined;
}

const out = {
  NEXT_PUBLIC_SUPABASE_URL: find(status, "API_URL"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: find(status, "PUBLISHABLE_KEY") ?? find(status, "ANON_KEY"),
  DATABASE_URL: find(status, "DB_URL"),
  MAILPIT_URL: find(status, "MAILPIT_URL") ?? find(status, "INBUCKET_URL") ?? "http://127.0.0.1:54324",
};
for (const [k, v] of Object.entries(out)) {
  if (!v) {
    console.error(`supabase-env: could not find ${k} in \`supabase status\` output`);
    process.exit(1);
  }
  console.log(`${k}=${v}`);
}
