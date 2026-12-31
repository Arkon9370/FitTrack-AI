import { requireProfile } from "@/lib/supabase/queries";
import { Card } from "@/components/ui/Card";
import { ProfileForm } from "@/components/forms/ProfileForm";
import styles from "./profile.module.css";

export default async function ProfilePage() {
  const { user, profile } = await requireProfile();

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>Profile &amp; settings</h1>
      <p className={styles.subtitle}>{user.is_anonymous ? "Demo account" : `Signed in as ${user.email}`}</p>

      <Card className={styles.card}>
        <h2 className={styles.cardTitle}>Your fitness profile</h2>
        <ProfileForm mode="edit" existingProfile={profile} />
      </Card>
    </div>
  );
}
