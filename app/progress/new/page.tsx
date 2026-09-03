import { redirect } from "next/navigation";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { ProgressForm } from "@/components/progress/ProgressForm";
import styles from "./new.module.css";

export default async function NewProgressPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!profile) redirect("/onboarding");

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>Input Your Progress</h1>
      <p className={styles.subtitle}>
        Log today&apos;s weight, workouts, and meals. Exercise calories are calculated
        deterministically; food is estimated by AI and clearly marked as an estimate.
      </p>
      <ProgressForm />
    </div>
  );
}
