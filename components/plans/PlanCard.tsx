import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { FitnessPlan } from "@/types";
import { formatISODate } from "@/lib/dates";
import styles from "./PlanCard.module.css";

export function PlanCard({ plan, outdated }: { plan: FitnessPlan; outdated?: boolean }) {
  const start = formatISODate(plan.weekStart);
  const end = formatISODate(plan.weekEnd);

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
          {outdated ? <Badge tone="accent">Out of date</Badge> : null}
          <Badge tone="gold">~{plan.calorieTarget} kcal/day</Badge>
          <ArrowRight size={18} color="var(--color-ink-muted)" aria-hidden="true" />
        </div>
      </Card>
    </Link>
  );
}
