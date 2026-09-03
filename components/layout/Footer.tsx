import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <p className={styles.disclaimer}>
          FitTrack AI provides estimated nutrition information and general fitness guidance for
          informational purposes only. AI-generated recommendations and calorie estimates may be
          inaccurate and should not be considered medical, nutritional, or professional healthcare
          advice. Consult a qualified healthcare or fitness professional for personalized medical
          or dietary guidance.
        </p>
        <p className={styles.copy}>© {new Date().getFullYear()} FitTrack AI — a portfolio project.</p>
      </div>
    </footer>
  );
}
