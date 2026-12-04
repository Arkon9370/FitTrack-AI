import type { ReactNode } from "react";
import { Card } from "./Card";
import styles from "./StatusPage.module.css";

/** Centered card used by not-found and error boundaries. */
export function StatusPage({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className={`container ${styles.wrap}`}>
      <Card className={styles.card}>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.body}>{children}</div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </Card>
    </div>
  );
}
