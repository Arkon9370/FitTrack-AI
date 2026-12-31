# Nutrition accuracy benchmark

Measures how close the AI's calorie and macro estimates are to published values.

**Status: not run against Gemini yet.** It needs an API key. Until a file from a
real run is in `evals/nutrition/results/`, the app's accuracy is unknown.

```bash
GEMINI_API_KEY=... npm run eval:nutrition                       # default model
GEMINI_API_KEY=... GEMINI_MODEL=<id> npm run eval:nutrition     # another model
AI_PROVIDER=mock npm run eval:nutrition                         # checks the script only
```

A real run makes 28 calls with a pause between them.

## Data

`nutrition/dataset.json` has 64 foods (25 of them Indian dishes) and 12 meals
written as sentences. Calories and macros come from USDA FoodData Central
(FNDDS 2021-2023, public domain): the per-100 g values times the grams of the
stated portion. Every food keeps its USDA id (`fdcId`), so it can be checked at
`https://fdc.nal.usda.gov/food-details/<fdcId>/nutrients`.

## What it reports

- Mean and median calorie error, share within 20%, and bias (high or low).
- The same split by Indian and general foods, and by the model's own
  confidence. If "high" is not more accurate than "low", the label is useless.
- Macro error in grams.
- The app's prompt next to a two-line baseline prompt.
- Sentences: total calories, and whether the right number of foods was found.
- Response time, tokens and cost per 1,000 calls.

## Limits

- USDA portions are averages. A cup of dal at home can differ a lot from the
  USDA recipe, so some of the measured error is in the reference.
- The model may have seen USDA data in training. That makes common foods easier
  than real, messy entries.
- 64 foods are enough to compare prompts and models, not to promise a
  precise error rate.
