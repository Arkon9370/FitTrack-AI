import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { DataLoadError } from "@/lib/supabase/queries";
import { formatISODate } from "@/lib/dates";
import { mapFitnessPlan } from "@/lib/mappers";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { WorkoutDayCard } from "@/components/plans/WorkoutDayCard";
import styles from "./plan-detail.module.css";

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Not a UUID → cannot exist; avoids a Postgres cast error being shown as a 500.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  // RLS also enforces this — the .eq("user_id", ...) here is defense in
  // depth, and lets us return a clean 404 instead of an empty result set.
  const { data: planRow, error } = await supabase
    .from("fitness_plans")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) throw new DataLoadError("plan", error);
  if (!planRow) notFound();
  const plan = mapFitnessPlan(planRow);
  const weekStart = formatISODate(plan.weekStart, { month: "long", day: "numeric" });
  const weekEnd = formatISODate(plan.weekEnd, { month: "long", day: "numeric" });

  return (
    <div className={`container ${styles.wrap}`}>
      <Link href="/plans" className={styles.back}>
        <ArrowLeft size={15} aria-hidden="true" /> All plans
      </Link>

      <Card className={styles.headerCard}>
        <span className={styles.eyebrow}>
          {weekStart} – {weekEnd}
        </span>
        <h1 className={styles.title}>{plan.goal}</h1>
        <div className={styles.badges}>
          <Badge tone="gold">~{plan.calorieTarget} kcal/day</Badge>
        </div>
        <p className={styles.summary}>{plan.planJson.summary}</p>
        <div className={styles.why}>
          <p className={styles.whyLabel}>Why this plan?</p>
          <p className={styles.whyText}>{plan.planJson.whyThisPlan}</p>
        </div>
      </Card>

      <div className={styles.days}>
        {plan.planJson.days.map((day, i) => (
          <WorkoutDayCard key={day.day} day={day} defaultOpen={i === 0} />
        ))}
      </div>

      <p className={styles.disclaimer}>
        This plan is AI-generated for general guidance only and is not medical or professional
        advice. Adjust based on how your body responds, and consult a professional for
        personalized needs.
      </p>
    </div>
  );
}
