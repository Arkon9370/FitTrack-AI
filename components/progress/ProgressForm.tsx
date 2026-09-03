"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Dumbbell, UtensilsCrossed } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ProgressInputSchema } from "@/lib/validations/schemas";
import type { ExerciseInput, FoodInput, Intensity } from "@/types";
import styles from "./ProgressForm.module.css";

const INTENSITY_OPTIONS: { value: Intensity; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "moderate", label: "Moderate" },
  { value: "vigorous", label: "Vigorous" },
];

const UNIT_OPTIONS = ["piece(s)", "cup", "bowl", "gram(s)", "ounce(s)", "tbsp", "slice(s)", "serving"];

function emptyExercise(): ExerciseInput {
  return { exerciseName: "", sets: null, reps: null, durationMinutes: null, intensity: "moderate" };
}
function emptyFood(): FoodInput {
  return { foodName: "", quantity: 1, unit: "cup" };
}

export function ProgressForm() {
  const router = useRouter();
  const [logDate, setLogDate] = useState(new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState("");
  const [exercises, setExercises] = useState<ExerciseInput[]>([emptyExercise()]);
  const [foods, setFoods] = useState<FoodInput[]>([emptyFood()]);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  function updateExercise(i: number, patch: Partial<ExerciseInput>) {
    setExercises((list) => list.map((ex, idx) => (idx === i ? { ...ex, ...patch } : ex)));
  }
  function updateFood(i: number, patch: Partial<FoodInput>) {
    setFoods((list) => list.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setWarning(null);

    const cleanExercises = exercises.filter((ex) => ex.exerciseName.trim().length > 0);
    const cleanFoods = foods.filter((f) => f.foodName.trim().length > 0);

    const parsed = ProgressInputSchema.safeParse({
      logDate,
      weightKg: weightKg === "" ? null : Number(weightKg),
      exercises: cleanExercises,
      foods: cleanFoods,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check your entries.");
      return;
    }

    setLoading(true);
    const res = await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    const body = await res.json().catch(() => null);
    setLoading(false);

    if (!res.ok) {
      setError(body?.error || "Something went wrong saving your progress.");
      return;
    }
    if (body?.nutritionWarning) {
      setWarning(body.nutritionWarning);
    }
    setSuccess(true);
    router.refresh();
    setTimeout(() => router.push("/dashboard"), warning ? 1800 : 600);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {error ? (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      ) : null}
      {warning ? (
        <div className={styles.warningBanner} role="status">
          {warning}
        </div>
      ) : null}
      {success ? (
        <div className={styles.successBanner} role="status">
          Progress saved! Redirecting to your dashboard…
        </div>
      ) : null}

      <Card className={styles.section}>
        <h2 className={styles.sectionTitle}>Today</h2>
        <div className={styles.row}>
          <Input label="Date" type="date" required value={logDate} onChange={(e) => setLogDate(e.target.value)} />
          <Input
            label="Today's weight (kg)"
            type="number"
            step="0.1"
            placeholder="Optional"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
          />
        </div>
      </Card>

      <Card className={styles.section}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionHeading}>
            <Dumbbell size={18} color="var(--color-primary)" aria-hidden="true" />
            <h2 className={styles.sectionTitle}>Workout</h2>
          </div>
          <Badge tone="muted">MET-based calorie estimate</Badge>
        </div>

        {exercises.map((ex, i) => (
          <div key={i} className={styles.exerciseRow}>
            <div className={styles.exerciseGrid}>
              <Input
                label="Exercise name"
                required={i === 0}
                value={ex.exerciseName}
                onChange={(e) => updateExercise(i, { exerciseName: e.target.value })}
                placeholder="e.g. Squats"
              />
              <Input
                label="Sets"
                type="number"
                min={0}
                value={ex.sets ?? ""}
                onChange={(e) => updateExercise(i, { sets: e.target.value === "" ? null : Number(e.target.value) })}
              />
              <Input
                label="Reps"
                type="number"
                min={0}
                value={ex.reps ?? ""}
                onChange={(e) => updateExercise(i, { reps: e.target.value === "" ? null : Number(e.target.value) })}
              />
              <Input
                label="Duration (min)"
                type="number"
                min={0}
                value={ex.durationMinutes ?? ""}
                onChange={(e) =>
                  updateExercise(i, { durationMinutes: e.target.value === "" ? null : Number(e.target.value) })
                }
              />
              <Select
                label="Intensity"
                options={INTENSITY_OPTIONS}
                value={ex.intensity}
                onChange={(e) => updateExercise(i, { intensity: e.target.value as Intensity })}
              />
            </div>
            {exercises.length > 1 ? (
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => setExercises((list) => list.filter((_, idx) => idx !== i))}
                aria-label={`Remove exercise ${i + 1}`}
              >
                <Trash2 size={16} aria-hidden="true" /> Remove
              </button>
            ) : null}
          </div>
        ))}

        <Button type="button" variant="secondary" size="sm" onClick={() => setExercises((l) => [...l, emptyExercise()])}>
          <Plus size={16} aria-hidden="true" /> Add Exercise
        </Button>
      </Card>

      <Card className={styles.section}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionHeading}>
            <UtensilsCrossed size={18} color="var(--color-accent)" aria-hidden="true" />
            <h2 className={styles.sectionTitle}>Food</h2>
          </div>
          <Badge tone="accent">AI-estimated, not exact</Badge>
        </div>

        {foods.map((f, i) => (
          <div key={i} className={styles.exerciseRow}>
            <div className={styles.foodGrid}>
              <Input
                label="Food name"
                required={i === 0}
                value={f.foodName}
                onChange={(e) => updateFood(i, { foodName: e.target.value })}
                placeholder="e.g. Rice"
              />
              <Input
                label="Quantity"
                type="number"
                min={0.1}
                step="0.1"
                value={f.quantity}
                onChange={(e) => updateFood(i, { quantity: Number(e.target.value) })}
              />
              <Select
                label="Unit"
                options={UNIT_OPTIONS.map((u) => ({ value: u, label: u }))}
                value={f.unit}
                onChange={(e) => updateFood(i, { unit: e.target.value })}
              />
            </div>
            {foods.length > 1 ? (
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => setFoods((list) => list.filter((_, idx) => idx !== i))}
                aria-label={`Remove food ${i + 1}`}
              >
                <Trash2 size={16} aria-hidden="true" /> Remove
              </button>
            ) : null}
          </div>
        ))}

        <Button type="button" variant="secondary" size="sm" onClick={() => setFoods((l) => [...l, emptyFood()])}>
          <Plus size={16} aria-hidden="true" /> Add Food
        </Button>
      </Card>

      <Button type="submit" size="lg" fullWidth isLoading={loading}>
        {loading ? "Analyzing your meals…" : "Save Today's Progress"}
      </Button>
    </form>
  );
}
