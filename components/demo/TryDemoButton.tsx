"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isDemoEnabled } from "@/lib/env";
import { fetchJson, NETWORK_ERROR_MESSAGE } from "@/lib/http";
import { Button } from "@/components/ui/Button";

/** Opens a throwaway account with sample data. Renders nothing unless the demo is enabled. */
export function TryDemoButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isDemoEnabled()) return null;

  async function handleClick() {
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      // A retry after a failed seed keeps the session it already has.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        const { error: signInError } = await supabase.auth.signInAnonymously();
        if (signInError) throw signInError;
      }
    } catch (err) {
      const limited = (err as { status?: number })?.status === 429;
      setError(limited ? "Too many demo accounts were opened just now. Please try again later." : "The demo is unavailable right now.");
      setLoading(false);
      return;
    }
    const res = await fetchJson("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    // 403: already signed in to a real account, so just open it.
    if (!res.ok && res.status !== 403) {
      setError(res.error ?? NETWORK_ERROR_MESSAGE);
      setLoading(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div>
      <Button type="button" size="lg" variant="secondary" onClick={handleClick} isLoading={loading}>
        {loading ? "Preparing the demo…" : "Try the demo, no sign-up"}
      </Button>
      {error ? (
        <p role="alert" style={{ color: "var(--color-danger)", marginTop: 8, fontSize: "0.85rem" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
