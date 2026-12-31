import { ArrowRight, LineChart, UtensilsCrossed, Dumbbell, Sparkles } from "lucide-react";
import { LinkButton } from "@/components/ui/Button";
import { TryDemoButton } from "@/components/demo/TryDemoButton";
import { Card } from "@/components/ui/Card";
import styles from "./page.module.css";

const FEATURES = [
  {
    icon: Dumbbell,
    title: "Log workouts your way",
    description:
      "Enter sets and reps or minutes, and how hard it felt. Calories burned come from standard MET values, not from the AI.",
  },
  {
    icon: UtensilsCrossed,
    title: "Describe meals in plain language",
    description:
      'Type "2 eggs, a bowl of rice, a roti" and get an editable food list with calories, macros and a confidence level.',
  },
  {
    icon: LineChart,
    title: "See the trend, not just the day",
    description:
      "Calories over 7, 14 or 30 days and your weight against your target. Days you skipped show as gaps.",
  },
  {
    icon: Sparkles,
    title: "A weekly plan built around you",
    description:
      "Workouts and meals for seven days, based on your goal, what you logged recently, your diet, allergies and injuries.",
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
          <span className={styles.eyebrow}>Food, workouts and a weekly plan</span>
          <h1 className={styles.headline}>
            Know what you did today.
            <br />
            Know what to do this week.
          </h1>
          <p className={styles.subhead}>
            Log meals in your own words and workouts in a few taps. FitTrack AI estimates the
            calories, keeps the totals, and writes a plan for your week.
          </p>
          <div className={styles.heroActions}>
            <LinkButton href="/signup" size="lg" variant="accent">
              Start tracking free <ArrowRight size={18} aria-hidden="true" />
            </LinkButton>
            <LinkButton href="/login" size="lg" variant="ghost">
              I already have an account
            </LinkButton>
            <TryDemoButton />
          </div>
        </div>
      </section>

      <section className={`container ${styles.features}`}>
        <h2 className={styles.sectionTitle}>What the AI does, and what it does not</h2>
        <p className={styles.sectionSubtitle}>
          Gemini estimates food and writes the weekly plan. Your BMI, calorie target, calories
          burned and daily totals are calculated with published formulas, so they never change
          from one answer to the next.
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
            The database itself only lets you read and change your own rows. To estimate food and write plans, the food you type and your profile details
            (never your name or email) are sent to Google&apos;s Gemini API.
          </p>
          <LinkButton href="/signup" size="lg" variant="primary">
            Create your free account
          </LinkButton>
        </Card>
      </section>
    </>
  );
}
