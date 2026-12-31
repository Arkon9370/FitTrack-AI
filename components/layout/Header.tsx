import Link from "next/link";
import { Activity } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { LogoutButton } from "./LogoutButton";
import { NavLinks } from "./NavLinks";
import styles from "./Header.module.css";

export async function Header() {
  const user = await getAuthenticatedUser();

  return (
    <>
      <header className={styles.header}>
        <div className={`container ${styles.inner}`}>
          <Link href={user ? "/dashboard" : "/"} className={styles.logo}>
            <Activity size={22} strokeWidth={2.4} aria-hidden="true" />
            <span>FitTrack AI</span>
          </Link>

          {user ? <NavLinks /> : null}

          <div className={styles.actions}>
            {user ? (
              <LogoutButton />
            ) : (
              <>
                <Link href="/login" className={styles.loginLink}>
                  Log in
                </Link>
                <Link href="/signup" className={styles.signupLink}>
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {user?.is_anonymous ? (
        <p className={styles.demoBanner} role="note">
          Demo account with sample data. Log out and sign up to track your own.
        </p>
      ) : null}
    </>
  );
}
