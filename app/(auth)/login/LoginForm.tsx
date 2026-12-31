"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { safeRedirectPath } from "@/lib/redirect";
import { NETWORK_ERROR_MESSAGE } from "@/lib/http";
import { TryDemoButton } from "@/components/demo/TryDemoButton";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import styles from "../auth.module.css";

const NOTICES: Record<string, { tone: "error" | "success"; text: string }> = {
  confirm_failed: { tone: "error", text: "That confirmation link is invalid or has expired. Log in, or sign up again to get a new link." },
  link_expired: { tone: "error", text: "That link is invalid or has expired. Request a new one." },
  password_updated: { tone: "success", text: "Your password was updated. Log in with your new password." },
  confirmed: { tone: "success", text: "Email confirmed. You can log in now." },
};

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const notice = NOTICES[searchParams.get("notice") ?? ""] ?? null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(
          /email not confirmed/i.test(signInError.message)
            ? "Please confirm your email first — check your inbox for the link."
            : "Incorrect email or password. Please try again."
        );
        return;
      }
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
      return;
    } finally {
      setLoading(false);
    }

    // Only same-origin relative paths: never "//evil.com" or "https://…".
    router.push(safeRedirectPath(searchParams.get("redirectTo")));
    router.refresh();
  }

  return (
    <div className={styles.wrap}>
      <Card className={styles.card}>
        <h1 className={styles.title}>Welcome back</h1>
        <p className={styles.subtitle}>Log in to see today&apos;s progress.</p>

        {notice ? (
          <div className={notice.tone === "error" ? styles.errorBanner : styles.successBanner} role="status">
            {notice.text}
          </div>
        ) : null}
        {error ? (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        ) : null}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <Input
            label="Email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" fullWidth size="lg" isLoading={loading}>
            {loading ? "Logging in…" : "Log in"}
          </Button>
        </form>

        <p className={styles.footerText}>
          <Link href="/forgot-password">Forgot your password?</Link>
        </p>
        <p className={styles.footerText}>
          Don&apos;t have an account? <Link href="/signup">Sign up</Link>
        </p>
        <div className={styles.footerText}>
          <TryDemoButton />
        </div>
      </Card>
    </div>
  );
}
