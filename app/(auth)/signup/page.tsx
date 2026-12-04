"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { NETWORK_ERROR_MESSAGE } from "@/lib/http";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import styles from "../auth.module.css";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    let data;
    try {
      const supabase = createClient();
      const result = await supabase.auth.signUp({
        email,
        password,
        options: {
          // The confirmation link lands on /auth/callback, which creates the
          // session and continues to onboarding.
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (result.error) {
        setError(
          /rate limit|too many/i.test(result.error.message)
            ? "Too many sign-up emails were sent recently. Please wait a few minutes and try again."
            : result.error.message
        );
        return;
      }
      data = result.data;
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
      return;
    } finally {
      setLoading(false);
    }

    // If email confirmation is disabled on the Supabase project, a session
    // is returned immediately and we can send the user straight to
    // onboarding. Otherwise show a "check your email" message.
    if (data.session) {
      router.push("/onboarding");
      router.refresh();
      return;
    }
    setSuccess(true);
  }

  return (
    <div className={styles.wrap}>
      <Card className={styles.card}>
        <h1 className={styles.title}>Create your account</h1>
        <p className={styles.subtitle}>Free to use. No credit card required.</p>

        {error ? (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        ) : null}
        {success ? (
          <div className={styles.successBanner} role="status">
            Account created. Check your email to confirm, then log in.
          </div>
        ) : null}

        {!success && (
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
              autoComplete="new-password"
              hint="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Input
              label="Confirm password"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <Button type="submit" fullWidth size="lg" isLoading={loading}>
              {loading ? "Creating account…" : "Sign up"}
            </Button>
          </form>
        )}

        <p className={styles.footerText}>
          Already have an account? <Link href="/login">Log in</Link>
        </p>
      </Card>
    </div>
  );
}
