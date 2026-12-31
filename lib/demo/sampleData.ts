import { addDays, WEEKDAYS } from "@/lib/dates";
import type { ProfileFormValues } from "@/lib/validations/schemas";
import type { Confidence, Intensity, WeeklyPlan } from "@/types";

/** Sample account for "Try the demo". Food values are typical estimates, not AI output. */
export const DEMO_PROFILE = {
  age: 29,
  gender: "female",
  heightCm: 165,
  currentWeightKg: 68.4,
  targetWeightKg: 62,
  activityLevel: "moderately_active",
  fitnessGoal: "lose_weight",
  displayName: "Demo",
  dietaryPreference: "eggetarian",
  allergies: "peanuts",
  injuries: "",
} satisfies ProfileFormValues;

interface DemoFood {
  foodName: string;
  quantity: number;
  unit: string;
  estimatedCalories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  confidence: Confidence;
}

interface DemoExercise {
  exerciseName: string;
  sets: number | null;
  reps: number | null;
  durationMinutes: number | null;
  intensity: Intensity;
}

export interface DemoDay {
  date: string;
  weightKg: number | null;
  exercises: DemoExercise[];
  foods: DemoFood[];
}

const food = (
  foodName: string, quantity: number, unit: string,
  estimatedCalories: number, proteinG: number, carbohydratesG: number, fatG: number,
  confidence: Confidence = "medium"
): DemoFood => ({ foodName, quantity, unit, estimatedCalories, proteinG, carbohydratesG, fatG, confidence });

const EGGS = food("boiled eggs", 2, "piece(s)", 155, 12.6, 1.1, 10.6, "high");
const OATS = food("oats with milk", 1, "bowl", 290, 12, 44, 7.5);
const POHA = food("vegetable poha", 1, "bowl", 270, 5.5, 46, 7);
const IDLI = food("idli with sambar", 3, "piece(s)", 290, 10.5, 56, 2.8);
const DAL = food("dal tadka", 1, "bowl", 240, 12.5, 31, 7.5);
const RICE = food("cooked rice", 1, "cup", 205, 4.3, 44.5, 0.4, "high");
const ROTI = food("roti", 3, "piece(s)", 330, 10.5, 64, 4.5);
const PANEER = food("palak paneer", 1, "bowl", 360, 18, 14, 26);
const RAJMA = food("rajma", 1, "bowl", 270, 14, 40, 6);
const CURD = food("curd", 1, "cup", 150, 8.5, 11.4, 8);
const BANANA = food("banana", 1, "piece(s)", 105, 1.3, 27, 0.4, "high");
const ALMONDS = food("almonds", 20, "piece(s)", 140, 5, 5, 12, "high");
const SAMOSA = food("samosa", 2, "piece(s)", 520, 8, 58, 28, "low");
const LASSI = food("sweet lassi", 1, "cup", 220, 7, 36, 5.5, "low");

const ex = (exerciseName: string, durationMinutes: number, intensity: Intensity): DemoExercise => ({
  exerciseName, sets: null, reps: null, durationMinutes, intensity,
});
const lift = (exerciseName: string, sets: number, reps: number): DemoExercise => ({
  exerciseName, sets, reps, durationMinutes: null, intensity: "vigorous",
});

/** [days ago, weight, exercises, foods]. Days 10 and 5 are missing on purpose: charts show them as gaps. */
const DAYS: [number, number | null, DemoExercise[], DemoFood[]][] = [
  [13, 68.4, [ex("Brisk walk", 40, "moderate")], [OATS, DAL, RICE, ROTI, PANEER, CURD]],
  [12, null, [lift("Goblet squat", 4, 12), lift("Push-up", 3, 10), ex("Cycling", 20, "moderate")], [EGGS, OATS, BANANA, RAJMA, RICE, ROTI, CURD]],
  [11, 68.2, [], [POHA, DAL, ROTI, SAMOSA, CURD, RICE]],
  [9, 68.1, [ex("Running", 30, "vigorous")], [OATS, BANANA, PANEER, ROTI, DAL, RICE]],
  [8, null, [lift("Deadlift", 4, 8), ex("Rowing machine", 15, "vigorous")], [EGGS, OATS, RAJMA, RICE, CURD, ROTI, ALMONDS]],
  [7, 67.8, [ex("Yoga", 45, "light")], [IDLI, DAL, RICE, ALMONDS, ROTI, PANEER]],
  [6, 67.9, [], [POHA, SAMOSA, LASSI, DAL, ROTI, CURD]],
  [4, 67.6, [ex("Running", 35, "vigorous")], [OATS, EGGS, RAJMA, RICE, ROTI, CURD, BANANA]],
  [3, null, [lift("Goblet squat", 4, 12), lift("Bent-over row", 4, 10), ex("Cycling", 25, "moderate")], [IDLI, BANANA, PANEER, ROTI, DAL, CURD]],
  [2, 67.3, [ex("Brisk walk", 60, "moderate")], [OATS, EGGS, DAL, RICE, ALMONDS, ROTI, CURD]],
  [1, 67.2, [ex("Swimming", 30, "vigorous")], [EGGS, POHA, RAJMA, ROTI, CURD, BANANA, PANEER]],
  [0, 67.1, [ex("Brisk walk", 30, "moderate")], [OATS, BANANA, DAL, RICE]],
];

export function demoDays(today: string): DemoDay[] {
  return DAYS.map(([ago, weightKg, exercises, foods]) => ({ date: addDays(today, -ago), weightKg, exercises, foods }));
}

const move = (name: string, sets: number | null, reps: number | null, durationMinutes: number | null, intensity: Intensity) => ({
  name, sets, reps, durationMinutes, intensity,
});

export function demoPlan(calorieTarget: number): WeeklyPlan {
  const days: Omit<WeeklyPlan["days"][number], "day">[] = [
    { workout: { focus: "Lower body strength", exercises: [move("Goblet squat", 4, 12, null, "vigorous"), move("Glute bridge", 3, 15, null, "moderate"), move("Calf raise", 3, 15, null, "light")] },
      meals: { breakfast: ["Oats with milk and banana"], lunch: ["Dal, rice and cucumber salad"], dinner: ["Palak paneer with 2 rotis"], snacks: ["Curd with berries"] } },
    { workout: { focus: "Easy run", exercises: [move("Easy run", null, null, 30, "moderate"), move("Stretching", null, null, 10, "light")] },
      meals: { breakfast: ["2 boiled eggs and toast"], lunch: ["Rajma with rice"], dinner: ["Vegetable khichdi with curd"], snacks: ["Apple", "A few almonds"] } },
    { workout: { focus: "Upper body strength", exercises: [move("Push-up", 4, 10, null, "vigorous"), move("Bent-over row", 4, 10, null, "vigorous"), move("Plank", 3, null, 1, "moderate")] },
      meals: { breakfast: ["Vegetable poha"], lunch: ["Chole with 2 rotis and salad"], dinner: ["Egg curry with rice"], snacks: ["Buttermilk"] } },
    { workout: { focus: "Rest / Active Recovery", exercises: [] },
      meals: { breakfast: ["Idli with sambar"], lunch: ["Dal, 2 rotis and sautéed greens"], dinner: ["Paneer tikka with salad"], snacks: ["Orange"] } },
    { workout: { focus: "Full body strength", exercises: [move("Deadlift", 4, 8, null, "vigorous"), move("Overhead press", 3, 10, null, "vigorous"), move("Side plank", 3, null, 1, "moderate")] },
      meals: { breakfast: ["Vegetable omelette and toast"], lunch: ["Curd rice with vegetables"], dinner: ["Mixed dal with 2 rotis"], snacks: ["Roasted chana"] } },
    { workout: { focus: "Long easy cardio", exercises: [move("Cycling or brisk walk", null, null, 50, "moderate")] },
      meals: { breakfast: ["Besan chilla with mint chutney"], lunch: ["Vegetable pulao with raita"], dinner: ["Tofu stir-fry with rice"], snacks: ["Banana"] } },
    { workout: { focus: "Mobility", exercises: [move("Yoga", null, null, 30, "light")] },
      meals: { breakfast: ["Dosa with sambar"], lunch: ["Rajma salad bowl"], dinner: ["Light vegetable soup and paneer sandwich"], snacks: ["Curd with fruit"] } },
  ];
  return {
    weekGoal: "Lose weight steadily while keeping strength",
    dailyCalorieTarget: calorieTarget,
    summary: "Three strength days, two cardio days and two easier days, with egg and vegetarian meals.",
    whyThisPlan:
      "This is a sample plan. It keeps the running and squats from the last two weeks, adds a rest day after two hard days, and leaves out peanuts.",
    days: WEEKDAYS.map((day, i) => ({ day, ...days[i] })),
  };
}
