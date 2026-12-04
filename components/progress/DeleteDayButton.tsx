"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fetchJson } from "@/lib/http";

export function DeleteDayButton({ date }: { date: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!window.confirm("Delete everything logged for this day? This cannot be undone.")) return;
    setError(null);
    setLoading(true);
    const res = await fetchJson(`/api/progress?date=${date}`, { method: "DELETE" });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push("/progress");
    router.refresh();
  }

  return (
    <div>
      <Button type="button" variant="danger" onClick={handleDelete} isLoading={loading}>
        <Trash2 size={15} aria-hidden="true" /> Delete day
      </Button>
      {error ? (
        <p role="alert" style={{ color: "var(--color-danger)", marginTop: 8, fontSize: "0.85rem" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
