import type { FitnessPlanPromptInput, InsightsPromptInput } from "./provider";

const SAFETY_RULES = `
Safety rules you must always follow:
- Never provide medical advice, diagnoses, or medication guidance.
- Never recommend a daily calorie intake below 1200 kcal.
- Never prescribe extreme, unsafe, or injury-risking exercise volume.
- Encourage consulting a doctor, dietitian, or certified trainer for
  personalized medical or nutrition guidance when appropriate.
- Do not invent false precision. If information is ambiguous, say so via a
  lower confidence value rather than guessing with unwarranted certainty.
`;

export function buildNutritionPrompt(foodDescriptions: string[]): string {
  return `You are a nutrition estimation assistant inside a fitness app.

The user logged the following food items for one day, in their own words:
${foodDescriptions.map((f, i) => `${i + 1}. ${f}`).join("\n")}

Task: estimate calories, protein, carbohydrates, and fat for EACH item, plus
overall totals.

Rules:
- User-provided quantities may be approximate (e.g. "a bowl", "a handful").
  Use reasonable, common-sense assumptions for typical serving sizes.
- Do not invent unwarranted precision — round to sensible whole numbers for
  calories and one decimal place for macros.
- Assign a "confidence" of "low", "medium", or "high" per item. Use "low"
  whenever the quantity or food identity is ambiguous.
- These are estimates for informational purposes only, not verified lab
  values.
${SAFETY_RULES}
Return ONLY the structured JSON described by the response schema — no
markdown, no commentary, no code fences.`;
}

export function buildFitnessPlanPrompt(input: FitnessPlanPromptInput): string {
  const {
    age,
    gender,
    heightCm,
    currentWeightKg,
    targetWeightKg,
    activityLevel,
    fitnessGoal,
    calorieTarget,
    recentWeights,
    recentWorkouts,
    recentFoods,
  } = input;

  return `You are a certified-trainer-style assistant generating a personalized,
one-week fitness and nutrition plan for a user of a fitness tracking app.

USER PROFILE
- Age: ${age}
- Gender: ${gender}
- Height: ${heightCm} cm
- Current weight: ${currentWeightKg} kg
- Target weight: ${targetWeightKg} kg
- Activity level: ${activityLevel}
- Goal: ${fitnessGoal}
- Daily calorie target (already computed deterministically — treat as fixed,
  do not change it): ${calorieTarget} kcal

RECENT WEIGHT HISTORY (most recent first, may be empty)
${recentWeights.length ? recentWeights.map((w) => `- ${w.date}: ${w.weightKg} kg`).join("\n") : "- No recent weight data"}

RECENT WORKOUTS (may be empty)
${recentWorkouts.length ? recentWorkouts.map((w) => `- ${w.date}: ${w.exerciseName} (${w.intensity})`).join("\n") : "- No recent workout data"}

RECENT FOOD LOG (may be empty)
${recentFoods.length ? recentFoods.map((f) => `- ${f.date}: ${f.foodName} (~${f.calories} kcal)`).join("\n") : "- No recent food data"}

TASK
Generate a 7-day plan (Monday through Sunday) with:
- A short overall summary and a "whyThisPlan" explanation referencing the
  user's recent activity/goal in plain language.
- For each day: a workout focus + list of exercises (name, sets, reps,
  durationMinutes, intensity — use null for fields that don't apply), and
  suggested meals (breakfast/lunch/dinner/snacks as short text items, not
  exact recipes).
- Use "dailyCalorieTarget" equal to the fixed target given above.
- Vary workout focus across the week and include at least one rest or
  active-recovery day.
- If recent history shows very little activity, ease in gradually rather
  than prescribing an aggressive jump in volume.
${SAFETY_RULES}
Return ONLY the structured JSON described by the response schema — no
markdown, no commentary, no code fences.`;
}

export function buildInsightsPrompt(input: InsightsPromptInput): string {
  const { dailyLogs, workoutCount, goal } = input;
  return `You are analyzing a fitness app user's recent history to produce a short
list of factual, encouraging observations.

GOAL: ${goal}
WORKOUTS LOGGED IN PERIOD: ${workoutCount}

DAILY LOGS (chronological)
${dailyLogs
  .map(
    (d) =>
      `- ${d.date}: weight=${d.weightKg ?? "n/a"}kg, consumed=${d.caloriesConsumed}kcal, burned=${d.caloriesBurned}kcal`
  )
  .join("\n")}

TASK
Produce 3-5 short insight strings (one sentence each) that are directly
supported by the numbers above. Examples of the style (not to be copied
verbatim, generate your own based on the real data):
- "Your average calorie intake decreased this week."
- "You completed four workouts this week."
- "Your average weight changed by approximately 0.4 kg."

Rules:
- Only state things that are actually computable from the data given.
- Do not fabricate trends if there isn't enough data — instead note that
  more logging will improve insights.
- Do not give medical advice or diagnose anything.
${SAFETY_RULES}
Return ONLY the structured JSON described by the response schema.`;
}
