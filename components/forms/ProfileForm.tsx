"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ProfileSchema, type ProfileFormValues } from "@/lib/validations/schemas";
import { ACTIVITY_LEVEL_LABELS, DIETARY_PREFERENCE_LABELS, FITNESS_GOAL_LABELS } from "@/types";
import type { Profile } from "@/types";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { fetchJson } from "@/lib/http";
import { canonicalTimeZone, DEFAULT_TIME_ZONE, resolveTimeZone } from "@/lib/dates";
import styles from "./ProfileForm.module.css";

const activityOptions = Object.entries(ACTIVITY_LEVEL_LABELS).map(([value, label]) => ({
  value,
  label,
}));
const goalOptions = Object.entries(FITNESS_GOAL_LABELS).map(([value, label]) => ({ value, label }));
const dietOptions = Object.entries(DIETARY_PREFERENCE_LABELS).map(([value, label]) => ({ value, label }));
const genderOptions = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

function detectTimeZone(): string {
  try {
    return canonicalTimeZone(resolveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone));
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function timeZoneOptions(current: string) {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [];
  }
  const all = Array.from(new Set([current, DEFAULT_TIME_ZONE, ...zones].map(canonicalTimeZone))).sort();
  return all.map((z) => ({ value: z, label: z.replaceAll("_", " ") }));
}

/** Number inputs hold strings; an empty one must read as missing, not as 0. */
const NUMBER_FIELDS = ["age", "heightCm", "currentWeightKg", "targetWeightKg"] as const;

/** Allowed, but probably not what the user meant. */
function goalHint(goal: string, current: string, target: string): string | undefined {
  if (!current || !target) return undefined;
  const mismatch =
    (goal === "lose_weight" && Number(target) >= Number(current)) || (goal === "gain_weight" && Number(target) <= Number(current));
  return mismatch
    ? `Your target is not ${goal === "lose_weight" ? "below" : "above"} your current weight, so your calorie target will keep your weight steady.`
    : undefined;
}

const noopSubscribe = () => () => {};

interface ProfileFormProps {
  existingProfile?: Profile | null;
  mode: "onboarding" | "edit";
}

export function ProfileForm({ existingProfile, mode }: ProfileFormProps) {
  const router = useRouter();
  const [values, setValues] = useState({
    age: existingProfile?.age?.toString() ?? "",
    gender: existingProfile?.gender ?? "female",
    heightCm: existingProfile?.heightCm?.toString() ?? "",
    currentWeightKg: existingProfile?.currentWeightKg?.toString() ?? "",
    targetWeightKg: existingProfile?.targetWeightKg?.toString() ?? "",
    activityLevel: existingProfile?.activityLevel ?? "moderately_active",
    fitnessGoal: existingProfile?.fitnessGoal ?? "improve_fitness",
    displayName: existingProfile?.displayName ?? "",
    dietaryPreference: existingProfile?.dietaryPreference ?? "none",
    allergies: existingProfile?.allergies ?? "",
    injuries: existingProfile?.injuries ?? "",
    // The browser zone is only known on the client; the select is rendered
    // after hydration (see `mounted`) so server and client markup match.
    timezone: existingProfile?.timezone ?? (typeof window === "undefined" ? DEFAULT_TIME_ZONE : detectTimeZone()),
  });
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileFormValues, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function update<K extends keyof typeof values>(key: K, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const parsed = ProfileSchema.safeParse({
      ...values,
      ...Object.fromEntries(NUMBER_FIELDS.map((k) => [k, values[k].trim() === "" ? undefined : values[k]])),
    });
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof ProfileFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof ProfileFormValues;
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setLoading(true);

    const res = await fetchJson("/api/profile", {
      method: mode === "onboarding" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });

    setLoading(false);
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {submitError ? (
        <div className={styles.errorBanner} role="alert">
          {submitError}
        </div>
      ) : null}

      <Input
        label="Display name"
        hint="Optional — used to greet you on the dashboard"
        autoComplete="nickname"
        maxLength={50}
        value={values.displayName}
        error={errors.displayName}
        onChange={(e) => update("displayName", e.target.value)}
      />

      <div className={styles.row}>
        <Input
          label="Age"
          type="number"
          required
          min={13}
          max={100}
          value={values.age}
          error={errors.age}
          onChange={(e) => update("age", e.target.value)}
        />
        <Select
          label="Gender"
          required
          options={genderOptions}
          value={values.gender}
          onChange={(e) => update("gender", e.target.value)}
        />
      </div>

      <div className={styles.row}>
        <Input
          label="Height (cm)"
          type="number"
          required
          min={90}
          max={250}
          step="0.1"
          value={values.heightCm}
          error={errors.heightCm}
          onChange={(e) => update("heightCm", e.target.value)}
        />
      </div>

      <div className={styles.row}>
        <Input
          label="Current weight (kg)"
          type="number"
          required
          min={25}
          max={350}
          step="0.1"
          value={values.currentWeightKg}
          error={errors.currentWeightKg}
          onChange={(e) => update("currentWeightKg", e.target.value)}
        />
        <Input
          label="Target weight (kg)"
          type="number"
          required
          min={25}
          max={350}
          step="0.1"
          value={values.targetWeightKg}
          error={errors.targetWeightKg}
          onChange={(e) => update("targetWeightKg", e.target.value)}
        />
      </div>

      <Select
        label="Activity level"
        required
        options={activityOptions}
        value={values.activityLevel}
        onChange={(e) => update("activityLevel", e.target.value)}
      />

      <Select
        label="Fitness goal"
        required
        options={goalOptions}
        value={values.fitnessGoal}
        hint={goalHint(values.fitnessGoal, values.currentWeightKg, values.targetWeightKg)}
        onChange={(e) => update("fitnessGoal", e.target.value)}
      />

      <Select
        label="Diet"
        hint="Your weekly plan only suggests meals that fit"
        options={dietOptions}
        value={values.dietaryPreference}
        onChange={(e) => update("dietaryPreference", e.target.value)}
      />

      <Input
        label="Food allergies"
        hint="Optional, separated by commas. Left out of suggested meals"
        placeholder="e.g. peanuts, milk"
        maxLength={200}
        value={values.allergies}
        error={errors.allergies}
        onChange={(e) => update("allergies", e.target.value)}
      />

      <Input
        label="Injuries or conditions"
        hint="Optional. Your workouts will avoid straining them"
        placeholder="e.g. sore left knee"
        maxLength={200}
        value={values.injuries}
        error={errors.injuries}
        onChange={(e) => update("injuries", e.target.value)}
      />

      {mounted ? (
        <Select
          label="Time zone"
          hint="Decides which calendar day your logs belong to"
          required
          options={timeZoneOptions(values.timezone)}
          value={values.timezone}
          error={errors.timezone}
          onChange={(e) => update("timezone", e.target.value)}
        />
      ) : null}

      <Button type="submit" size="lg" fullWidth isLoading={loading}>
        {mode === "onboarding" ? "Complete profile" : "Save changes"}
      </Button>
    </form>
  );
}
