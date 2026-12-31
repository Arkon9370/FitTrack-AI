import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requireProfile, DataLoadError } from "@/lib/supabase/queries";
import { isPlanOutdated } from "@/lib/server/plan";
import { formatISODate, getWeekBounds, todayInTimeZone } from "@/lib/dates";
import { mapFitnessPlan } from "@/lib/mappers";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import { GeneratePlanButton } from "@/components/plans/GeneratePlanButton";
import { WorkoutDayCard } from "@/components/plans/WorkoutDayCard";
import styles from "./plan-detail.module.css";

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Not a UUID → cannot exist; avoids a Postgres cast error being shown as a 500.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { user, supabase, profile } = await requireProfile();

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
  const isThisWeek = plan.weekStart === getWeekBounds(todayInTimeZone(profile.timezone)).weekStart;
  const outdated = isThisWeek && isPlanOutdated(plan, profile);
  const weekStart = formatISODate(plan.weekStart, { month: "long", day: "numeric" });
  const weekEnd = formatISODate(plan.weekEnd, { month: "long", day: "numeric" });

  return (
    <div className={`container ${styles.wrap}`}>
      <Link href="/plans" className={styles.back}>
        <ArrowLeft size={15} aria-hidden="true" /> All plans
      </Link>

      {outdated ? (
        <Notice>
          <p>Your profile or weight has changed since this plan was made.</p>
          <GeneratePlanButton state="outdated" />
        </Notice>
      ) : null}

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
        advice. Meals are checked against the diet and allergies in your profile, but not every
        ingredient can be known: always check labels and recipes. Adjust based on how your body responds, and consult a professional for
        personalized needs.
      </p>
    </div>
  );
}
