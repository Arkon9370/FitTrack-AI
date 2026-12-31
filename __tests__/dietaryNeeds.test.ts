import { describe, expect, it } from "vitest";
import { applyDietaryNeeds, conflictChecker, EMPTY_MEAL_TEXT } from "@/lib/dietaryNeeds";
import { demoPlan, DEMO_PROFILE } from "@/lib/demo/sampleData";
import type { DietaryPreference } from "@/types";

const conflicts = (item: string, dietaryPreference: DietaryPreference, allergies: string | null = null) =>
  conflictChecker({ dietaryPreference, allergies })(item);

describe("diets", () => {
  it.each<[DietaryPreference, string, boolean]>([
    ["none", "Grilled chicken", false],
    ["vegetarian", "Grilled chicken with rice", true],
    ["vegetarian", "Boiled eggs", true],
    ["vegetarian", "Eggplant curry", false],
    ["vegetarian", "Paneer egg curry", true],
    ["vegetarian", "Paneer bhurji", false],
    ["vegetarian", "Paneer tikka", false],
    ["vegetarian", "Soya chicken wrap", false],
    ["eggetarian", "Vegetable omelette", false],
    ["eggetarian", "Fish curry", true],
    ["vegan", "Curd rice", true],
    ["vegan", "Oats with almond milk", false],
    ["vegan", "Toast with peanut butter", false],
    ["vegan", "Butter chicken", true],
    ["vegan", "Butternut squash soup", false],
    ["vegan", "Tea with honey", true],
    ["pescatarian", "Grilled salmon", false],
    ["pescatarian", "Turkey sandwich", true],
  ])("%s: %s → conflict %s", (diet, item, expected) => {
    expect(conflicts(item, diet)).toBe(expected);
  });
});

describe("allergies", () => {
  it.each<[string, string, boolean]>([
    ["peanuts", "Toast with peanut butter", true],
    ["peanuts", "A handful of almonds", false],
    ["nuts", "Trail mix", true],
    ["tree nuts", "Coconut chutney", false],
    ["milk", "Paneer tikka", true],
    ["milk", "Fat-free yogurt", true],
    ["milk", "Lactose-free milk", true],
    ["lactose intolerant", "Lassi", true],
    ["dairy", "Oats with soy milk", false],
    ["gluten", "2 rotis with dal", true],
    ["gluten", "Gluten-free bread", false],
    ["gluten", "Rice noodles", false],
    ["shellfish", "Prawn curry", true],
    ["shellfish", "Fish curry", false],
    ["fish", "Prawn curry", false],
    ["soy", "Tofu stir-fry", true],
    ["strawberries", "Strawberry smoothie", true],
    ["tomatoes", "Tomato soup", true],
    ["grapes", "Grape juice", true],
    ["none", "Anything with nuts", false],
    ["No known allergies", "Peanut chikki", false],
    ["eggs and sesame", "Hummus", true],
    ["milk (severe); kiwi", "Kiwi", true],
    ["nuts", "Granola without nuts", false],
  ])("%s: %s → conflict %s", (allergy, item, expected) => {
    expect(conflicts(item, "none", allergy)).toBe(expected);
  });

  it("treats regex characters in the text as plain text", () => {
    expect(() => conflicts("Dal", "none", "((a+)+$, [x, *")).not.toThrow();
  });
});

describe("applyDietaryNeeds", () => {
  it("removes conflicting items, keeps the rest, and never leaves a meal silently empty", () => {
    const plan = demoPlan(1800);
    plan.days[0].meals = { breakfast: ["Omelette"], lunch: ["Dal and rice", "Chicken curry"], dinner: ["Salad"], snacks: [] };
    const r = applyDietaryNeeds(plan, { dietaryPreference: "vegetarian", allergies: null });
    expect(r.plan.days[0].meals).toEqual({ breakfast: [EMPTY_MEAL_TEXT], lunch: ["Dal and rice"], dinner: ["Salad"], snacks: [] });
    expect(r.removed).toEqual(expect.arrayContaining(["Omelette", "Chicken curry"]));
    expect(plan.days[0].meals.breakfast).toEqual(["Omelette"]);
  });

  it("the demo plan already fits the demo profile", () => {
    expect(applyDietaryNeeds(demoPlan(1800), DEMO_PROFILE).removed).toEqual([]);
  });
});
