import styles from "./Badge.module.css";

type Tone = "primary" | "accent" | "gold" | "muted" | "danger";

export function Badge({ tone = "muted", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={[styles.badge, styles[tone]].join(" ")}>{children}</span>;
}
