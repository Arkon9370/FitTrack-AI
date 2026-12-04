import Link from "next/link";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { ResetPasswordForm } from "./ResetPasswordForm";
import styles from "../auth.module.css";

/** Reached from the recovery email via /auth/callback, which signs the user in. */
export default async function ResetPasswordPage() {
  const user = await getAuthenticatedUser();

  return (
    <div className={styles.wrap}>
      <Card className={styles.card}>
        <h1 className={styles.title}>Choose a new password</h1>
        {user ? (
          <>
            <p className={styles.subtitle}>For {user.email}</p>
            <ResetPasswordForm />
          </>
        ) : (
          <>
            <div className={styles.errorBanner} role="alert">
              This reset link is invalid or has expired.
            </div>
            <p className={styles.footerText}>
              <Link href="/forgot-password">Request a new link</Link>
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
