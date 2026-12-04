"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LoadingSpinner } from "@/components/ui/Loading";
import { fetchJson } from "@/lib/http";
import styles from "./InsightsPanel.module.css";

export function InsightsPanel() {
  const [insights, setInsights] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchJson<{ insights?: string[]; message?: string }>("/api/insights").then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error || "Could not load insights.");
      } else {
        setInsights(res.data?.insights || []);
        setMessage(res.data?.message || null);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card className={styles.card}>
      <div className={styles.header}>
        <Sparkles size={18} color="var(--color-accent)" aria-hidden="true" />
        <h3 className={styles.title}>AI insights</h3>
      </div>

      {loading ? <LoadingSpinner label="Analyzing your recent activity…" /> : null}
      {!loading && error ? <p className={styles.error}>{error}</p> : null}
      {!loading && !error && message ? <p className={styles.muted}>{message}</p> : null}
      {!loading && !error && insights && insights.length > 0 ? (
        <ul className={styles.list}>
          {insights.map((insight, i) => (
            <li key={i}>{insight}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
