/**
 * Returns `raw` only if it is a same-origin relative path ("/dashboard?x=1"),
 * otherwise `fallback`. Rejects absolute URLs, protocol-relative "//host",
 * backslash tricks ("/\\host", "\\\\host"), control characters (browsers
 * strip tabs/newlines, turning "/\t/host" into "//host") and anything that
 * resolves to another origin.
 */
export function safeRedirectPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;

  const base = "http://same-origin.invalid";
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
