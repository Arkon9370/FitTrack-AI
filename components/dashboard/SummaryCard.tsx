import { Card } from "@/components/ui/Card";
import styles from "./SummaryCard.module.css";
import type { LucideIcon } from "lucide-react";

interface SummaryCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  sublabel?: string;
  tone?: "primary" | "accent" | "gold";
}

export function SummaryCard({ icon: Icon, label, value, sublabel, tone = "primary" }: SummaryCardProps) {
  return (
    <Card className={styles.card}>
      <div className={[styles.iconWrap, styles[tone]].join(" ")}>
        <Icon size={18} strokeWidth={2.2} aria-hidden="true" />
      </div>
      <p className={styles.label}>{label}</p>
      <p className={`mono ${styles.value}`}>{value}</p>
      {sublabel ? <p className={styles.sublabel}>{sublabel}</p> : null}
    </Card>
  );
}
