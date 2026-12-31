// Second line of defence for diets and allergies. The plan prompt asks the
// model to respect them; this removes meal items that clearly do not. It works
// on words, so it cannot know every recipe: the UI says to check ingredients.

import type { DayMeals, DietaryPreference, WeeklyPlan } from "@/types";

type Group = "meat" | "fish" | "shellfish" | "egg" | "dairy" | "honey" | "gluten" | "peanut" | "treeNut" | "soy" | "sesame";

const words = (list: string) => new RegExp(`\\b(?:${list})(?:e?s)?\\b`, "i");

const GROUPS: Record<Group, RegExp> = {
  meat: words(
    "meat|meatball|chicken|mutton|lamb|beef|pork|bacon|ham|turkey|duck|goat|veal|venison|keema|kheema|sausage|salami|pepperoni|prosciutto|chorizo|steak|mince|pate|gelatin|kebab|hamburger|cheeseburger|hot dog|bone broth"
  ),
  fish: words("fish|salmon|tuna|cod|tilapia|mackerel|sardine|anchovy|anchovies|trout|haddock|halibut|rohu|hilsa|pomfret|surimi|sushi|seafood"),
  shellfish: words("shellfish|prawn|shrimp|crab|lobster|mussel|clam|oyster|scallop|squid|calamari|seafood"),
  egg: words("egg|omelette|omelet|frittata|quiche|mayonnaise|mayo|meringue|bhurji"),
  dairy: words(
    "milk|milkshake|dairy|cheese|cheddar|mozzarella|parmesan|feta|ricotta|halloumi|paneer|yogurt|yoghurt|curd|dahi|raita|lassi|buttermilk|chaas|butter|ghee|cream|custard|kheer|kefir|whey|casein|khoa|labneh|tzatziki"
  ),
  honey: words("honey"),
  gluten: words(
    "gluten|wheat|bread|toast|roti|chapati|chapatti|naan|paratha|puri|poori|kulcha|pasta|spaghetti|macaroni|noodle|couscous|bulgur|barley|rye|semolina|sooji|suji|rava|upma|seitan|bagel|croissant|muffin|pancake|cracker|biscuit|sandwich|wrap|pita|tortilla|cereal|dalia|maida|pizza|burger|samosa"
  ),
  peanut: words("peanut|groundnut|satay"),
  treeNut: words("nut|almond|cashew|walnut|pistachio|pecan|hazelnut|macadamia|trail mix|praline|marzipan|badam|kaju|pista|akhrot|nutella"),
  soy: words("soy|soya|soybean|tofu|edamame|tempeh|miso|tamari"),
  sesame: words("sesame|tahini|hummus|houmous|til|halwa|halva"),
};

/** Wording that looks like a group but is not; removed before matching it. */
const NOT_IN_GROUP: Partial<Record<Group, RegExp>> = {
  meat: /\b(?:vegan|veggie|vegetarian|veg|plant[- ]based|meatless|soya?|tofu|mushroom|paneer|jackfruit|mock)[- ]+(?:meat|chicken|beef|bacon|sausage|steak|mince|keema|meatball|kebab)s?\b|\bgoat(?:'s)? (?:cheese|milk)\b/gi,
  egg: /\b(?:vegan|eggless|egg[- ]free)[- ]+(?:egg|omelette|omelet|mayonnaise|mayo|quiche|bhurji)s?\b|\begg[- ]free\b|\b(?:tofu|paneer)[- ]+bhurji\b/gi,
  dairy:
    /\b(?:vegan|plant[- ]based|plant|dairy[- ]free|milk[- ]free|almond|soya?|oat|coconut|rice|cashew|hemp|pea)[- ]+(?:milk|yogurt|yoghurt|curd|cheese|butter|cream|raita|paneer)s?\b|\b(?:peanut|nut|seed|sunflower|apple|body|cocoa|shea)[- ]+butter\b|\bbutter(?:nut| beans?| lettuce)\b|\b(?:dairy|milk)[- ]free\b/gi,
  gluten: /\b(?:gluten|wheat)[- ]free(?:[- ]+\w+)?|\b(?:rice|corn|millet|bajra|jowar|ragi|besan|buckwheat|lettuce|glass)[- ]+(?:noodle|bread|roti|chapati|paratha|pasta|cake|cracker|tortilla|wrap|flour)s?\b/gi,
  peanut: /\b(?:pea)?nut[- ]free\b/gi,
  treeNut: /\bnut[- ]free\b/gi,
  soy: /\bsoya?[- ]free\b/gi,
};

/** What each preference leaves out. In India "vegetarian" excludes eggs. */
const DIET_EXCLUDES: Record<DietaryPreference, Group[]> = {
  none: [],
  vegetarian: ["meat", "fish", "shellfish", "egg"],
  eggetarian: ["meat", "fish", "shellfish"],
  vegan: ["meat", "fish", "shellfish", "egg", "dairy", "honey"],
  pescatarian: ["meat"],
};

/** How people name an allergy → the groups it covers. */
const ALLERGY_GROUPS: [RegExp, Group[]][] = [
  [/pea ?nut|ground ?nut/i, ["peanut"]],
  [/\b(?:tree )?nuts?\b/i, ["treeNut", "peanut"]],
  [/almond|cashew|walnut|pistachio|pecan|hazelnut/i, ["treeNut"]],
  [/milk|dairy|lactose|casein|whey/i, ["dairy"]],
  [/\beggs?\b/i, ["egg"]],
  [/gluten|wheat|coeliac|celiac/i, ["gluten"]],
  [/\bsoya?\b|soybean/i, ["soy"]],
  [/sesame|\btil\b/i, ["sesame"]],
  [/shell ?fish|prawn|shrimp|crab|lobster|crustacean/i, ["shellfish"]],
  [/sea ?food/i, ["fish", "shellfish"]],
  [/(?<!shell ?)fish/i, ["fish"]],
];

const NOTHING = /^(?:none|no|nil|n\/?a|nothing|no (?:known )?allerg(?:y|ies))$/i;

export interface DietaryNeeds {
  dietaryPreference: DietaryPreference;
  allergies: string | null;
}

/** Matches a food word in singular or plural: "strawberries" also finds "strawberry". */
function anyNumber(term: string): RegExp {
  const singular = term.toLowerCase().replace(/ies$/, "y").replace(/oes$/, "o").replace(/(?<=[^s])s$/, "");
  const escaped = singular.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/y$/, "(?:y|ie)");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?:e?s)?(?![\\p{L}\\p{N}])`, "iu");
}

/** Returns a test: does this meal text clearly conflict with the diet or an allergy? */
export function conflictChecker(needs: DietaryNeeds): (item: string) => boolean {
  const groups = new Set<Group>(DIET_EXCLUDES[needs.dietaryPreference]);
  const literals: RegExp[] = [];
  for (const raw of (needs.allergies ?? "").split(/[,;/\n.]|\band\b|&/i)) {
    const term = raw.replace(/\b(?:allerg(?:y|ic|ies)|intoleran(?:t|ce)|to|products?|severe|mild)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (term.length < 2 || NOTHING.test(raw.trim())) continue;
    const known = ALLERGY_GROUPS.find(([re]) => re.test(term));
    if (known) known[1].forEach((g) => groups.add(g));
    else {
      literals.push(anyNumber(term));
    }
  }
  return (item) => {
    // "without nuts" and "no cheese" name what is absent.
    const text = item.replace(/\b(?:without|no) \w+/gi, " ");
    for (const g of groups) {
      const relevant = NOT_IN_GROUP[g] ? text.replace(NOT_IN_GROUP[g], " ") : text;
      if (GROUPS[g].test(relevant)) return true;
    }
    return literals.some((re) => re.test(text));
  };
}

export const EMPTY_MEAL_TEXT = "Pick something that fits your diet and allergies";

/** Removes conflicting meal items. `removed` is for logging. */
export function applyDietaryNeeds(plan: WeeklyPlan, needs: DietaryNeeds): { plan: WeeklyPlan; removed: string[] } {
  const conflicts = conflictChecker(needs);
  const removed: string[] = [];
  const clean = (items: string[]) => {
    const kept = items.filter((i) => {
      if (!conflicts(i)) return true;
      removed.push(i);
      return false;
    });
    return items.length > 0 && kept.length === 0 ? [EMPTY_MEAL_TEXT] : kept;
  };
  const days = plan.days.map((d) => ({
    ...d,
    meals: Object.fromEntries(Object.entries(d.meals).map(([slot, items]) => [slot, clean(items as string[])])) as unknown as DayMeals,
  }));
  return { plan: { ...plan, days }, removed };
}
