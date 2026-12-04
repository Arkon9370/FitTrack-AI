"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fetchJson } from "@/lib/http";

export function GeneratePlanButton({ hasCurrentWeekPlan }: { hasCurrentWeekPlan: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setError(null);
    setLoading(true);
    const res = await fetchJson<{ plan: { id: string } }>("/api/fitness-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: hasCurrentWeekPlan }),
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
        {loading
          ? "Building your weekly fitness plan…"
          : hasCurrentWeekPlan
            ? "Regenerate This Week's Plan"
            : "Suggest My Fitness Plan"}
      </Button>
      {error ? (
        <p role="alert" style={{ color: "var(--color-danger)", marginTop: 8, fontSize: "0.85rem" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
