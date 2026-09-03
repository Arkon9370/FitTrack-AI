import { ArrowRight, LineChart, UtensilsCrossed, Dumbbell, Sparkles } from "lucide-react";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import styles from "./page.module.css";

const FEATURES = [
  {
    icon: Dumbbell,
    title: "Log workouts your way",
    description:
      "Track sets, reps, duration, and intensity. Deterministic MET-based math turns effort into calories burned.",
  },
  {
    icon: UtensilsCrossed,
    title: "Describe meals in plain language",
    description:
      '"2 eggs, a bowl of rice, a roti" — Gemini estimates calories and macros, with an honest confidence score.',
  },
  {
    icon: LineChart,
    title: "See the trend, not just the day",
    description:
      "Calories and weight charted over 7/14/30 days, so a single bad day never hides real progress.",
  },
  {
    icon: Sparkles,
    title: "A weekly plan built around you",
    description:
      "Your goal, recent activity, and calorie target feed a personalized workout + meal plan — saved, not regenerated on a whim.",
  },
];

export default function LandingPage() {
  return (
    <>
      <section className={styles.hero}>
        <svg className={styles.contours} viewBox="0 0 1200 500" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-50 420 Q 250 340 550 420 T 1250 400" fill="none" />
          <path d="M-50 460 Q 300 380 600 460 T 1250 440" fill="none" />
          <path d="M-50 320 Q 220 260 480 320 T 1000 300 T 1250 320" fill="none" />
          <path d="M-50 200 Q 260 150 520 200 T 1050 180 T 1250 200" fill="none" />
        </svg>
        <div className={`container ${styles.heroInner}`}>
          <span className={styles.eyebrow}>Fitness &amp; nutrition, tracked honestly</span>
          <h1 className={styles.headline}>
            Know what you did today.
            <br />
            Know what to do this week.
          </h1>
          <p className={styles.subhead}>
            FitTrack AI logs your workouts and meals, does the calorie math deterministically, and
            asks Gemini only for the parts that actually need judgment — food estimation and a
            personalized weekly plan.
          </p>
          <div className={styles.heroActions}>
            <LinkButton href="/signup" size="lg" variant="accent">
              Start tracking free <ArrowRight size={18} aria-hidden="true" />
            </LinkButton>
            <LinkButton href="/login" size="lg" variant="ghost">
              I already have an account
            </LinkButton>
          </div>
        </div>
      </section>

      <section className={`container ${styles.features}`}>
        <h2 className={styles.sectionTitle}>One pipeline, two kinds of intelligence</h2>
        <p className={styles.sectionSubtitle}>
          Application code owns BMI, BMR, TDEE, and MET-based exercise calories. The AI only
          handles what genuinely needs interpretation: reading a food description, and writing a
          plan that fits your history.
        </p>
        <div className={styles.grid}>
          {FEATURES.map((f) => (
            <Card key={f.title} className={styles.featureCard}>
              <f.icon size={26} strokeWidth={2} color="var(--color-primary)" aria-hidden="true" />
              <h3 className={styles.featureTitle}>{f.title}</h3>
              <p className={styles.featureDescription}>{f.description}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className={`container ${styles.ctaSection}`}>
        <Card className={styles.ctaCard}>
          <h2 className={styles.ctaTitle}>Your data stays yours</h2>
          <p className={styles.ctaText}>
            Every table is protected by PostgreSQL row-level security, keyed to your authenticated
            session — not a field a client can spoof. Free to run on Supabase and Vercel&apos;s
            free tiers.
          </p>
          <LinkButton href="/signup" size="lg" variant="primary">
            Create your free account
          </LinkButton>
        </Card>
      </section>
    </>
  );
}
