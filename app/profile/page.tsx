import { redirect } from "next/navigation";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { ProfileForm } from "@/components/forms/ProfileForm";
import { mapProfile } from "@/lib/mappers";
import styles from "./profile.module.css";

export default async function ProfilePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: profileRow } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profileRow) redirect("/onboarding");
  const profile = mapProfile(profileRow);

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>Profile &amp; settings</h1>
      <p className={styles.subtitle}>Signed in as {user.email}</p>

      <Card className={styles.card}>
        <h2 className={styles.cardTitle}>Your fitness profile</h2>
        <ProfileForm mode="edit" existingProfile={profile} />
      </Card>
    </div>
  );
}
