"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ProfileSchema, type ProfileFormValues } from "@/lib/validations/schemas";
import { ACTIVITY_LEVEL_LABELS, FITNESS_GOAL_LABELS } from "@/types";
import type { Profile } from "@/types";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import styles from "./ProfileForm.module.css";

const activityOptions = Object.entries(ACTIVITY_LEVEL_LABELS).map(([value, label]) => ({
  value,
  label,
}));
const goalOptions = Object.entries(FITNESS_GOAL_LABELS).map(([value, label]) => ({ value, label }));
const genderOptions = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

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
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileFormValues, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function update<K extends keyof typeof values>(key: K, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const parsed = ProfileSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof ProfileFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof ProfileFormValues;
        fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setLoading(true);

    const res = await fetch("/api/profile", {
      method: mode === "onboarding" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });

    setLoading(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setSubmitError(body?.error || "Something went wrong saving your profile. Please try again.");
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
        onChange={(e) => update("fitnessGoal", e.target.value)}
      />

      <Button type="submit" size="lg" fullWidth isLoading={loading}>
        {mode === "onboarding" ? "Complete profile" : "Save changes"}
      </Button>
    </form>
  );
}
