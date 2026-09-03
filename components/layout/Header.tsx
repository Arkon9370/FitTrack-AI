import Link from "next/link";
import { Activity } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { LogoutButton } from "./LogoutButton";
import styles from "./Header.module.css";

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/progress", label: "Progress" },
  { href: "/plans", label: "Plans" },
  { href: "/profile", label: "Profile" },
];

export async function Header() {
  const user = await getAuthenticatedUser();

  return (
    <header className={styles.header}>
      <div className={`container ${styles.inner}`}>
        <Link href={user ? "/dashboard" : "/"} className={styles.logo}>
          <Activity size={22} strokeWidth={2.4} aria-hidden="true" />
          <span>FitTrack AI</span>
        </Link>

        {user ? (
          <nav className={styles.nav} aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={styles.navLink}>
                {link.label}
              </Link>
            ))}
          </nav>
        ) : null}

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
  );
}
