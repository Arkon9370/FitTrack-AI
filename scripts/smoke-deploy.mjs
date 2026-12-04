#!/usr/bin/env node
/**
 * Post-deploy smoke test. No credentials needed; read-only.
 *
 *   node scripts/smoke-deploy.mjs https://your-app.vercel.app
 *
 * Checks: health endpoint, landing page, auth redirect, API auth, security
 * headers, no framework fingerprint, no server secrets in the HTML.
 */
const base = process.argv[2] ?? process.env.SMOKE_URL;
if (!base || !/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/smoke-deploy.mjs <deployed URL, e.g. https://fittrack.vercel.app>");
  process.exit(2);
}
const url = (p) => new URL(p, base).toString();
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const get = (p, init = {}) => fetch(url(p), { redirect: "manual", signal: AbortSignal.timeout(20_000), ...init });

console.log(`Smoke testing ${base}`);

await check("GET /api/health → 200 {status: ok}", async () => {
  const res = await get("/api/health");
  const body = await res.json().catch(() => null);
  assert(res.status === 200, `status ${res.status}, body ${JSON.stringify(body)}`);
  assert(body?.status === "ok", `health is ${JSON.stringify(body)}`);
});

let landingHtml = "";
await check("GET / renders the landing page", async () => {
  const res = await get("/");
  landingHtml = await res.text();
  assert(res.status === 200, `status ${res.status}`);
  assert(landingHtml.includes("FitTrack AI"), "page does not mention FitTrack AI");
});

await check("security headers are set", async () => {
  const res = await get("/");
  for (const h of ["content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "strict-transport-security"]) {
    assert(res.headers.get(h), `missing ${h}`);
  }
  assert(!res.headers.get("x-powered-by"), "x-powered-by header is exposed");
});

await check("protected page redirects to /login when signed out", async () => {
  const res = await get("/dashboard");
  assert([302, 303, 307, 308].includes(res.status), `status ${res.status}`);
  const loc = new URL(res.headers.get("location") ?? "", base);
  assert(loc.pathname === "/login", `redirected to ${loc}`);
  assert(loc.searchParams.get("redirectTo") === "/dashboard", "redirectTo not preserved");
});

await check("API rejects anonymous requests with 401 JSON", async () => {
  for (const [method, p] of [["GET", "/api/progress"], ["POST", "/api/nutrition"], ["GET", "/api/insights"], ["POST", "/api/fitness-plan"]]) {
    const res = await get(p, { method, headers: { "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined });
    assert(res.status === 401, `${method} ${p} → ${res.status}`);
  }
});

await check("login and signup pages load", async () => {
  for (const p of ["/login", "/signup", "/forgot-password"]) {
    const res = await get(p);
    assert(res.status === 200, `${p} → ${res.status}`);
  }
});

await check("no server-side secrets in the page", async () => {
  assert(!/sb_secret_|service_role|GEMINI_API_KEY|AIza[0-9A-Za-z_-]{20,}/.test(landingHtml), "found something that looks like a secret");
});

const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} check(s) failed.` : "\nAll smoke checks passed.");
process.exit(failed ? 1 : 0);
