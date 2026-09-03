import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { FitnessPlan } from "@/types";
import styles from "./PlanCard.module.css";

export function PlanCard({ plan }: { plan: FitnessPlan }) {
  const start = new Date(plan.weekStart).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const end = new Date(plan.weekEnd).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <Link href={`/plans/${plan.id}`} className={styles.link}>
      <Card className={styles.card}>
        <div>
          <p className={styles.week}>
            {start} – {end}
          </p>
          <h3 className={styles.goal}>{plan.goal}</h3>
        </div>
        <div className={styles.meta}>
          <Badge tone="gold">~{plan.calorieTarget} kcal/day</Badge>
          <ArrowRight size={18} color="var(--color-ink-muted)" aria-hidden="true" />
        </div>
      </Card>
    </Link>
  );
}
