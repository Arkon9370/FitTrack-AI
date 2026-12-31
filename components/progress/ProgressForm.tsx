"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Dumbbell, UtensilsCrossed, Sparkles, RotateCcw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ProgressInputSchema } from "@/lib/validations/schemas";
import { fetchJson } from "@/lib/http";
import { formatISODate, isISODate } from "@/lib/dates";
import { FOOD_UNITS, maxQuantityFor, MIN_QUANTITY } from "@/lib/calculations/foodLimits";
import { sumNutrition, foodKey } from "@/lib/calculations/nutrition";
import type { Confidence, DayEntry, ExerciseInput, FoodInput, Intensity } from "@/types";
import styles from "./ProgressForm.module.css";

const INTENSITY_OPTIONS: { value: Intensity; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "moderate", label: "Moderate" },
  { value: "vigorous", label: "Vigorous" },
];

const UNIT_OPTIONS: string[] = [...FOOD_UNITS];
const MAX_FOODS = 30;

interface Estimate {
  estimatedCalories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  confidence: Confidence;
}

/** A food row in the form; `estimate` is shown only while the row matches what it was estimated for. */
interface FoodRow extends FoodInput {
  estimate?: Estimate & { key: string };
  /** Why this row was not accepted; also dropped as soon as the row changes. */
  problem?: { key: string; message: string };
}

interface Rejected {
  index: number;
  message: string;
}

/** Puts server messages on the rows they belong to. `index` counts only rows with a name. */
function markRejected(rows: FoodRow[], rejected: Rejected[]): FoodRow[] {
  const byIndex = new Map(rejected.map((r) => [r.index, r.message]));
  let n = -1;
  return rows.map((row) => {
    if (!row.foodName.trim()) return row;
    n++;
    const message = byIndex.get(n);
    return message ? { ...row, problem: { key: foodKey(row), message } } : row;
  });
}

interface SaveResponse extends DayEntry {
  foodSaved: boolean;
  nutritionWarning: string | null;
  rejectedFoods: Rejected[];
  canRetry: boolean;
  error?: string;
}

function emptyExercise(): ExerciseInput {
  return { exerciseName: "", sets: null, reps: null, durationMinutes: null, intensity: "moderate" };
}
function emptyFood(): FoodRow {
  return { foodName: "", quantity: 1, unit: "cup" };
}

function rowsFromDay(day: DayEntry) {
  const exercises: ExerciseInput[] = day.exercises.map((e) => ({
    exerciseName: e.exerciseName,
    sets: e.sets,
    reps: e.reps,
    durationMinutes: e.durationMinutes,
    intensity: e.intensity,
  }));
  const foods: FoodRow[] = day.foods.map((f) => ({
    foodName: f.foodName,
    quantity: f.quantity,
    unit: f.unit,
    estimate: { ...f, key: foodKey(f) },
  }));
  return {
    weightKg: day.dailyLog?.weightKg != null ? String(day.dailyLog.weightKg) : "",
    exercises: exercises.length ? exercises : [emptyExercise()],
    foods: foods.length ? foods : [emptyFood()],
  };
}

function numberOrNull(value: string): number | null {
  return value === "" ? null : Number(value);
}

interface ProgressFormProps {
  /** The day being edited (YYYY-MM-DD) and what is stored for it. */
  day: DayEntry;
  /** The user's today, in their time zone — the latest selectable date. */
  today: string;
}

export function ProgressForm({ day, today }: ProgressFormProps) {
  const router = useRouter();
  const initial = rowsFromDay(day);
  const isExisting = day.dailyLog !== null;

  const [weightKg, setWeightKg] = useState(initial.weightKg);
  const [exercises, setExercises] = useState<ExerciseInput[]>(initial.exercises);
  const [foods, setFoods] = useState<FoodRow[]>(initial.foods);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ text: string; canRetry: boolean } | null>(null);
  const [mealText, setMealText] = useState("");
  const [describing, setDescribing] = useState(false);
  const [describeNote, setDescribeNote] = useState<string | null>(null);

  // The save button is far below the messages; bring them into view.
  const messagesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error || warning) messagesRef.current?.scrollIntoView({ block: "center" });
  }, [error, warning]);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function updateExercise(i: number, patch: Partial<ExerciseInput>) {
    setExercises((list) => list.map((ex, idx) => (idx === i ? { ...ex, ...patch } : ex)));
  }
  function updateFood(i: number, patch: Partial<FoodInput>) {
    setFoods((list) => list.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  }

  const cleanFoods = () =>
    foods
      .filter((f) => f.foodName.trim().length > 0)
      .map(({ foodName, quantity, unit }) => ({ foodName, quantity, unit }));

  const currentEstimates = foods
    .filter((f) => f.foodName.trim() && f.estimate && f.estimate.key === foodKey(f))
    .map((f) => f.estimate!);
  const filledFoodCount = foods.filter((f) => f.foodName.trim()).length;
  const allEstimated = filledFoodCount > 0 && currentEstimates.length === filledFoodCount;
  const totals = sumNutrition(currentEstimates);

  // The date field is a draft: typing "12" would otherwise jump to the 1st
  // after the first key. Switch days only on Enter or when leaving the field,
  // and never drop unsaved edits without asking.
  const [dateDraft, setDateDraft] = useState(day.date);
  const formState = (w: string, ex: ExerciseInput[], fs: FoodRow[]) =>
    JSON.stringify({ w, ex, fs: fs.map((f) => [f.foodName, f.quantity, f.unit]) });
  const isDirty = () => formState(weightKg, exercises, foods) !== formState(initial.weightKg, initial.exercises, initial.foods);

  function commitDate() {
    const date = dateDraft;
    if (!isISODate(date) || date === day.date) return;
    if (date > today) {
      setError("You can't log a day that hasn't happened yet.");
      setDateDraft(day.date);
      return;
    }
    if (isDirty() && !window.confirm("Switch days? Your unsaved changes on this day will be lost.")) {
      setDateDraft(day.date);
      return;
    }
    router.push(`/progress/new?date=${date}`);
  }

  async function handleDescribe() {
    setDescribeNote(null);
    const text = mealText.trim();
    if (text.length < 3) {
      setDescribeNote("Describe what you ate first, for example “2 eggs, a bowl of rice, a roti”.");
      return;
    }
    setDescribing(true);
    const res = await fetchJson<{ foods: (FoodInput & Estimate)[]; rejected: { message: string }[] }>("/api/nutrition/describe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    setDescribing(false);
    if (!res.ok || !res.data) {
      setDescribeNote(res.error);
      return;
    }
    const added: FoodRow[] = res.data.foods.map((f) => ({
      foodName: f.foodName,
      quantity: f.quantity,
      unit: f.unit,
      estimate: { ...f, key: foodKey(f) },
    }));
    const kept = foods.filter((f) => f.foodName.trim());
    if (kept.length + added.length > MAX_FOODS) {
      setDescribeNote(`A day can have at most ${MAX_FOODS} foods. Remove some first.`);
      return;
    }
    setFoods([...kept, ...added]);
    setMealText("");
    if (res.data.rejected.length > 0) {
      setDescribeNote(`Not added: ${res.data.rejected.map((r) => r.message).join(" ")}`);
    }
  }

  async function handleEstimate() {
    setError(null);
    const list = cleanFoods();
    if (list.length === 0) {
      setError("Add at least one food to estimate.");
      return;
    }
    const parsed = ProgressInputSchema.safeParse({ logDate: day.date, foods: list });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check your food entries.");
      return;
    }
    setEstimating(true);
    const res = await fetchJson<{ foods: (FoodInput & Estimate)[]; rejected: Rejected[] }>("/api/nutrition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ foods: parsed.data.foods }),
    });
    setEstimating(false);
    if (!res.ok || !res.data) {
      setError(res.error);
      return;
    }
    const { foods: estimated, rejected } = res.data;
    const byKey = new Map(estimated.map((f) => [foodKey(f), f]));
    setFoods((rows) =>
      markRejected(rows, rejected).map((row) => {
        const est = byKey.get(foodKey(row));
        return est ? { ...row, estimate: { ...est, key: foodKey(row) } } : row;
      })
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setWarning(null);
    setSuccess(null);

    // The form shows the whole day, so it always sends the whole day:
    // a cleared weight or removed row is an intentional removal.
    const parsed = ProgressInputSchema.safeParse({
      logDate: day.date,
      weightKg: numberOrNull(weightKg),
      exercises: exercises.filter((ex) => ex.exerciseName.trim().length > 0),
      foods: cleanFoods(),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check your entries.");
      return;
    }

    setSaving(true);
    const res = await fetchJson<SaveResponse>("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
      timeoutMs: 90_000,
    });
    setSaving(false);

    const saved = res.data?.dailyLog ? res.data : null;
    if (!saved) {
      setError(res.error ?? "Something went wrong saving your progress.");
      return;
    }

    router.refresh();
    if (!saved.foodSaved) {
      // Keep the typed food in the form; never auto-redirect past a warning.
      setFoods((rows) => markRejected(rows, saved.rejectedFoods ?? []));
      setWarning({
        text: saved.nutritionWarning ?? "Your food could not be estimated. Your other entries were saved.",
        canRetry: saved.canRetry ?? true,
      });
      return;
    }
    if (saved.rejectedFoods.length > 0) {
      // Saved rows show stored values; rows left out stay as typed, with the reason.
      const left = new Map(saved.rejectedFoods.map((r) => [r.index, r.message]));
      const stored = rowsFromDay(saved).foods;
      setFoods(
        foods
          .filter((f) => f.foodName.trim())
          .map((row, i) => (left.has(i) ? { ...row, problem: { key: foodKey(row), message: left.get(i)! } } : (stored.shift() ?? row)))
      );
      setWarning({ text: saved.nutritionWarning ?? "Some food was not saved.", canRetry: false });
      return;
    }
    // Show stored nutrition for every food row.
    setFoods(rowsFromDay(saved).foods);
    setSuccess("Progress saved! Taking you to your dashboard…");
    setTimeout(() => router.push("/dashboard"), 900);
  }

  async function handleDelete() {
    if (!window.confirm(`Delete everything logged for ${formatISODate(day.date, { weekday: "long", month: "long", day: "numeric" })}?`)) return;
    setError(null);
    setDeleting(true);
    const res = await fetchJson(`/api/progress?date=${day.date}`, { method: "DELETE" });
    setDeleting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push("/progress");
    router.refresh();
  }

  const busy = saving || estimating || deleting || describing;
  const unitOptions = (current: string) =>
    (UNIT_OPTIONS.includes(current) ? UNIT_OPTIONS : [...UNIT_OPTIONS, current]).map((u) => ({ value: u, label: u }));

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={busy || undefined}>
      <div ref={messagesRef} className={styles.messages}>
        {error ? (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        ) : null}
        {warning ? (
          <div className={styles.warningBanner} role="alert">
            <p>{warning.text}</p>
            {warning.canRetry ? (
              <Button type="submit" variant="secondary" size="sm" isLoading={saving}>
                <RotateCcw size={15} aria-hidden="true" /> Retry saving food
              </Button>
            ) : null}
          </div>
        ) : null}
        {success ? (
          <div className={styles.successBanner} role="status">
            {success}
          </div>
        ) : null}
      </div>

      <Card className={styles.section}>
        <h2 className={styles.sectionTitle}>{isExisting ? "Editing a saved day" : "Day"}</h2>
        <div className={styles.row}>
          <Input
            label="Date"
            type="date"
            required
            max={today}
            value={dateDraft}
            hint="Pick a date, then press Enter or move on to open that day"
            onChange={(e) => setDateDraft(e.target.value)}
            onBlur={commitDate}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDate();
              }
            }}
          />
          <Input
            label="Weight (kg)"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={25}
            max={350}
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
          <fieldset key={i} className={styles.exerciseRow}>
            <legend className="visually-hidden">Exercise {i + 1}</legend>
            <div className={styles.exerciseGrid}>
              <Input
                label="Exercise name"
                maxLength={100}
                value={ex.exerciseName}
                onChange={(e) => updateExercise(i, { exerciseName: e.target.value })}
                placeholder="e.g. Squats"
              />
              <Input
                label="Sets"
                type="number"
                inputMode="numeric"
                min={0}
                max={50}
                value={ex.sets ?? ""}
                onChange={(e) => updateExercise(i, { sets: numberOrNull(e.target.value) })}
              />
              <Input
                label="Reps"
                type="number"
                inputMode="numeric"
                min={0}
                max={500}
                value={ex.reps ?? ""}
                onChange={(e) => updateExercise(i, { reps: numberOrNull(e.target.value) })}
              />
              <Input
                label="Duration (min)"
                type="number"
                inputMode="numeric"
                min={0}
                max={600}
                value={ex.durationMinutes ?? ""}
                onChange={(e) => updateExercise(i, { durationMinutes: numberOrNull(e.target.value) })}
              />
              <Select
                label="Intensity"
                options={INTENSITY_OPTIONS}
                value={ex.intensity}
                onChange={(e) => updateExercise(i, { intensity: e.target.value as Intensity })}
              />
            </div>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() =>
                setExercises((list) => (list.length > 1 ? list.filter((_, idx) => idx !== i) : [emptyExercise()]))
              }
              aria-label={`Remove exercise ${i + 1}${ex.exerciseName ? ` (${ex.exerciseName})` : ""}`}
            >
              <Trash2 size={16} aria-hidden="true" /> Remove
            </button>
          </fieldset>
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

        <div className={styles.describe}>
          <Textarea
            label="Describe your meal"
            hint="Adds each food below for you to check before saving"
            placeholder="2 eggs, a bowl of rice, a roti"
            rows={2}
            maxLength={500}
            value={mealText}
            onChange={(e) => setMealText(e.target.value)}
          />
          <Button type="button" variant="secondary" size="sm" onClick={handleDescribe} isLoading={describing} disabled={busy}>
            <Sparkles size={16} aria-hidden="true" /> {describing ? "Reading your meal…" : "Add to food list"}
          </Button>
          {describeNote ? (
            <p className={styles.describeNote} role="alert">
              {describeNote}
            </p>
          ) : null}
        </div>

        {foods.map((f, i) => {
          const est = f.estimate && f.estimate.key === foodKey(f) && f.foodName.trim() ? f.estimate : null;
          const problem = f.problem && f.problem.key === foodKey(f) ? f.problem.message : undefined;
          return (
            <fieldset key={i} className={styles.exerciseRow}>
              <legend className="visually-hidden">Food {i + 1}</legend>
              <div className={styles.foodGrid}>
                <Input
                  label="Food name"
                  maxLength={150}
                  value={f.foodName}
                  onChange={(e) => updateFood(i, { foodName: e.target.value })}
                  placeholder="e.g. Rice"
                />
                <Input
                  label="Quantity"
                  type="number"
                  inputMode="decimal"
                  min={MIN_QUANTITY}
                  max={maxQuantityFor(f.unit)}
                  step="0.1"
                  value={f.quantity}
                  error={problem}
                  onChange={(e) => updateFood(i, { quantity: Number(e.target.value) })}
                />
                <Select
                  label="Unit"
                  options={unitOptions(f.unit)}
                  value={f.unit}
                  onChange={(e) => updateFood(i, { unit: e.target.value })}
                />
              </div>
              {est ? (
                <p className={styles.estimate} aria-live="polite">
                  <span className="mono">~{est.estimatedCalories} kcal</span>
                  <span>
                    P {est.proteinG} g · C {est.carbohydratesG} g · F {est.fatG} g
                  </span>
                  <Badge tone={est.confidence === "low" ? "danger" : est.confidence === "high" ? "primary" : "gold"}>
                    {est.confidence} confidence
                  </Badge>
                </p>
              ) : null}
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => setFoods((list) => (list.length > 1 ? list.filter((_, idx) => idx !== i) : [emptyFood()]))}
                aria-label={`Remove food ${i + 1}${f.foodName ? ` (${f.foodName})` : ""}`}
              >
                <Trash2 size={16} aria-hidden="true" /> Remove
              </button>
            </fieldset>
          );
        })}

        <div className={styles.foodActions}>
          <Button type="button" variant="secondary" size="sm" onClick={() => setFoods((l) => [...l, emptyFood()])}>
            <Plus size={16} aria-hidden="true" /> Add Food
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={handleEstimate} isLoading={estimating} disabled={busy}>
            <Sparkles size={16} aria-hidden="true" /> {estimating ? "Estimating…" : "Estimate nutrition"}
          </Button>
        </div>

        {currentEstimates.length > 0 ? (
          <p className={styles.totals} aria-live="polite">
            {allEstimated ? "Food total" : `Estimated so far (${currentEstimates.length} of ${filledFoodCount})`}:{" "}
            <strong className="mono">~{totals.calories} kcal</strong> · P {totals.proteinG} g · C {totals.carbohydratesG} g · F{" "}
            {totals.fatG} g
          </p>
        ) : null}
      </Card>

      <div className={styles.submitRow}>
        <Button type="submit" size="lg" fullWidth isLoading={saving} disabled={busy}>
          {saving ? "Saving…" : isExisting ? "Save Changes" : "Save Progress"}
        </Button>
        {isExisting ? (
          <Button type="button" variant="danger" size="lg" onClick={handleDelete} isLoading={deleting} disabled={busy}>
            <Trash2 size={16} aria-hidden="true" /> Delete day
          </Button>
        ) : null}
      </div>
    </form>
  );
}
