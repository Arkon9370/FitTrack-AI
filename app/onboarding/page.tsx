import { redirect } from "next/navigation";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { fetchProfile } from "@/lib/supabase/queries";
import { Card } from "@/components/ui/Card";
import { ProfileForm } from "@/components/forms/ProfileForm";
import styles from "../(auth)/auth.module.css";

export default async function OnboardingPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const profile = await fetchProfile(supabase, user.id);
  if (profile) redirect("/dashboard");

  return (
    <div className={styles.wrap}>
      <Card className={styles.card} style={{ maxWidth: 520 }}>
        <h1 className={styles.title}>Tell us about you</h1>
        <p className={styles.subtitle}>
          This builds your baseline (BMI, BMR, TDEE) and lets the AI personalize your plans.
        </p>
        <ProfileForm mode="onboarding" />
      </Card>
    </div>
  );
}
