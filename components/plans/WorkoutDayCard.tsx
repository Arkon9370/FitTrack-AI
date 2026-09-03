"use client";

import { useState } from "react";
import { ChevronDown, Dumbbell, UtensilsCrossed } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { WorkoutDay } from "@/types";
import styles from "./WeeklyPlan.module.css";

export function WorkoutDayCard({ day, defaultOpen }: { day: WorkoutDay; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const hasExercises = day.workout.exercises.length > 0;
  const mealSections: [string, string[]][] = [
    ["Breakfast", day.meals.breakfast],
    ["Lunch", day.meals.lunch],
    ["Dinner", day.meals.dinner],
    ["Snacks", day.meals.snacks],
  ];

  return (
    <Card className={styles.dayCard} padded={false}>
      <button
        type="button"
        className={styles.dayHeader}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <div>
          <p className={styles.dayLabel}>{day.day}</p>
          <p className={styles.dayFocus}>{hasExercises ? day.workout.focus : "Rest / Active Recovery"}</p>
        </div>
        <ChevronDown size={18} className={open ? styles.chevronOpen : ""} aria-hidden="true" />
      </button>

      {open ? (
        <div className={styles.dayBody}>
          {hasExercises ? (
            <div className={styles.subsection}>
              <div className={styles.subsectionHeading}>
                <Dumbbell size={15} color="var(--color-primary)" aria-hidden="true" />
                <span>Workout</span>
              </div>
              <ul className={styles.exerciseList}>
                {day.workout.exercises.map((ex, i) => (
                  <li key={i} className={styles.exerciseItem}>
                    <span className={styles.exerciseName}>{ex.name}</span>
                    <span className={styles.exerciseDetail}>
                      {ex.sets && ex.reps
                        ? `${ex.sets} × ${ex.reps}`
                        : ex.durationMinutes
                          ? `${ex.durationMinutes} min`
                          : ""}
                      {ex.intensity ? ` · ${ex.intensity}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={styles.subsection}>
            <div className={styles.subsectionHeading}>
              <UtensilsCrossed size={15} color="var(--color-accent)" aria-hidden="true" />
              <span>Meals</span>
            </div>
            <div className={styles.mealsGrid}>
              {mealSections.map(([label, items]) =>
                items.length > 0 ? (
                  <div key={label}>
                    <p className={styles.mealLabel}>{label}</p>
                    <ul className={styles.mealList}>
                      {items.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
