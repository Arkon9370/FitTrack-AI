import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Dumbbell, Pencil, UtensilsCrossed } from "lucide-react";
import { requireProfile } from "@/lib/supabase/queries";
import { formatISODate, isISODate } from "@/lib/dates";
import { loadDay } from "@/lib/server/day";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Loading";
import { DeleteDayButton } from "@/components/progress/DeleteDayButton";
import styles from "./day.module.css";

function exerciseDetail(e: { sets: number | null; reps: number | null; durationMinutes: number | null }) {
  if (e.durationMinutes) return `${e.durationMinutes} min`;
  if (e.sets && e.reps) return `${e.sets} × ${e.reps}`;
  return "—";
}

export default async function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isISODate(date)) notFound();
  const { user, supabase } = await requireProfile();
  const day = await loadDay(supabase, user.id, date);
  const title = formatISODate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  return (
    <div className={`container ${styles.wrap}`}>
      <Link href="/progress" className={styles.back}>
        <ArrowLeft size={15} aria-hidden="true" /> All progress
      </Link>

      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{title}</h1>
          {day.dailyLog ? (
            <p className={styles.subtitle}>
              {day.dailyLog.weightKg !== null ? `${day.dailyLog.weightKg} kg · ` : ""}
              <span className="mono">{day.dailyLog.caloriesConsumed}</span> kcal in ·{" "}
              <span className="mono">{day.dailyLog.caloriesBurned}</span> kcal out
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <LinkButton href={`/progress/new?date=${date}`} variant="primary">
            <Pencil size={15} aria-hidden="true" /> {day.dailyLog ? "Edit this day" : "Log this day"}
          </LinkButton>
          {day.dailyLog ? <DeleteDayButton date={date} /> : null}
        </div>
      </div>

      {!day.dailyLog ? (
        <Card>
          <EmptyState title="Nothing logged for this day." description="Add your weight, workouts or meals." />
        </Card>
      ) : (
        <>
          <Card className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <Dumbbell size={18} color="var(--color-primary)" aria-hidden="true" /> Workout
            </h2>
            {day.exercises.length === 0 ? (
              <p className="text-muted">No exercises logged.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="visually-hidden">Exercises</caption>
                  <thead>
                    <tr>
                      <th scope="col">Exercise</th>
                      <th scope="col">Volume</th>
                      <th scope="col">Intensity</th>
                      <th scope="col" className={styles.num}>kcal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.exercises.map((e) => (
                      <tr key={e.id}>
                        <th scope="row">{e.exerciseName}</th>
                        <td>{exerciseDetail(e)}</td>
                        <td>{e.intensity}</td>
                        <td className={styles.num}>{e.estimatedCalories}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <UtensilsCrossed size={18} color="var(--color-accent)" aria-hidden="true" /> Food
              <Badge tone="accent">AI-estimated</Badge>
            </h2>
            {day.foods.length === 0 ? (
              <p className="text-muted">No food logged.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="visually-hidden">Food with estimated calories and macros</caption>
                  <thead>
                    <tr>
                      <th scope="col">Food</th>
                      <th scope="col">Amount</th>
                      <th scope="col" className={styles.num}>kcal</th>
                      <th scope="col" className={styles.num}>Protein</th>
                      <th scope="col" className={styles.num}>Carbs</th>
                      <th scope="col" className={styles.num}>Fat</th>
                      <th scope="col">Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.foods.map((f) => (
                      <tr key={f.id}>
                        <th scope="row">{f.foodName}</th>
                        <td>
                          {f.quantity} {f.unit}
                        </td>
                        <td className={styles.num}>{f.estimatedCalories}</td>
                        <td className={styles.num}>{f.proteinG} g</td>
                        <td className={styles.num}>{f.carbohydratesG} g</td>
                        <td className={styles.num}>{f.fatG} g</td>
                        <td>
                          <Badge tone={f.confidence === "low" ? "danger" : f.confidence === "high" ? "primary" : "gold"}>
                            {f.confidence}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" colSpan={2}>
                        Total
                      </th>
                      <td className={styles.num}>{day.totals.calories}</td>
                      <td className={styles.num}>{day.totals.proteinG} g</td>
                      <td className={styles.num}>{day.totals.carbohydratesG} g</td>
                      <td className={styles.num}>{day.totals.fatG} g</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
