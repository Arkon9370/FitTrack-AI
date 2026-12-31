import styles from "./Notice.module.css";

/** A message about the user's data that is not an error. */
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.notice} role="note">
      {children}
    </div>
  );
}
