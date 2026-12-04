"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import styles from "./Header.module.css";

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogout() {
    setLoading(true);
    setFailed(false);
    try {
      const supabase = createClient();
      // scope "local" clears this browser's session even if the network call fails.
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      setFailed(true);
      setLoading(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <button
      onClick={handleLogout}
      disabled={loading}
      className={styles.loginLink}
      style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer" }}
    >
      <LogOut size={16} aria-hidden="true" />
      {loading ? "Logging out…" : failed ? "Log out failed — retry" : "Log out"}
    </button>
  );
}
