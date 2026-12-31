"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fetchJson } from "@/lib/http";

/** This week's plan: not made yet, matching the profile, or made for an older profile. */
export type WeekPlanState = "none" | "current" | "outdated";

const LABELS: Record<WeekPlanState, string> = {
  none: "Suggest My Fitness Plan",
  current: "Regenerate This Week's Plan",
  outdated: "Update This Week's Plan",
};

export function GeneratePlanButton({ state }: { state: WeekPlanState }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setError(null);
    setLoading(true);
    const res = await fetchJson<{ plan: { id: string } }>("/api/fitness-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: state !== "none" }),
      timeoutMs: 90_000,
    });
    setLoading(false);

    if (!res.ok || !res.data?.plan) {
      setError(res.error || "Could not generate a plan right now.");
      return;
    }
    router.push(`/plans/${res.data.plan.id}`);
    router.refresh();
  }

  return (
    <div>
      <Button onClick={handleGenerate} isLoading={loading} size="lg" variant="accent">
        <Sparkles size={18} aria-hidden="true" />
        {loading ? "Building your weekly fitness plan…" : LABELS[state]}
      </Button>
      {error ? (
        <p role="alert" style={{ color: "var(--color-danger)", marginTop: 8, fontSize: "0.85rem" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
