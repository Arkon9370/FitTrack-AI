/**
 * Client-side JSON fetch that never throws and never leaves a caller stuck:
 * network failures, timeouts and non-JSON bodies all come back as
 * `{ ok: false, error }` with a user-facing message.
 */
export interface JsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export const NETWORK_ERROR_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

export async function fetchJson<T = unknown>(
  input: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<JsonResult<T>> {
  const { timeoutMs = 60_000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(input, { ...rest, signal: rest.signal ?? AbortSignal.timeout(timeoutMs) });
  } catch {
    return { ok: false, status: 0, data: null, error: NETWORK_ERROR_MESSAGE };
  }
  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = (data as { error?: unknown } | null)?.error;
    return {
      ok: false,
      status: res.status,
      data,
      error: typeof msg === "string" && msg ? msg : "Something went wrong. Please try again.",
    };
  }
  return { ok: true, status: res.status, data, error: null };
}
