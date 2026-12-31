# FitTrack AI user guide

Screenshots use sample data and the mock AI.

## 1. Create an account

1. Select **Sign up** on the landing page.
2. Enter an email address and a password of at least eight characters, then confirm the password.

   ![Sign-up form with email, password and confirm password fields](images/02-sign-up-form.png)

3. Select **Sign up**.

   Expected result: a message asks you to check your email.

   ![Sign-up page showing the account created message asking to confirm by email](images/03-sign-up-check-email.png)

4. Open the email and select the confirmation link in the same browser.

   Expected result: you are signed in and taken to onboarding.

## 2. Complete onboarding

1. Enter an optional display name, age, gender, height, current and target weight, activity level and fitness goal. You can also set your diet, food allergies, and injuries or conditions; weekly plans take them into account.
2. Check the time zone. It is pre-selected from the browser and decides which calendar day your logs belong to.

   ![Onboarding form with display name, body measurements, activity level, goal and time zone](images/04-onboarding-profile.png)

3. Select **Complete profile**.

   Expected result: the dashboard opens.

## 3. Read the dashboard

The dashboard shows a greeting with your display name, today's calories consumed and burned, current and target weight, BMI and the calculated daily calorie target.

![Dashboard with greeting and summary cards](images/05-dashboard-summary.png)

Below are the calorie and weight charts (7, 14 or 30 days) and AI insights. Days without a log are gaps. The weight chart shows a dashed line at the target weight.

If your BMI is below the healthy range, you are under 18, or you have reached your target, the calorie target keeps your weight steady and the dashboard says why.

![Calorie and weight charts with a target line, and a list of AI insights](images/06-dashboard-charts-insights.png)

## 4. Log a day

1. Select **Input Your Progress**. The form opens for today; to log another past day, pick the date and press Enter.

   ![Empty log form with date, weight, workout and food sections](images/07-log-day-empty-form.png)

2. Enter the weight (optional) and exercises. For food, type what you ate under **Describe your meal** ("2 eggs, a bowl of rice, a roti") and select **Add to food list**, or fill in the rows yourself.
3. Check the rows. Select **Estimate nutrition** to preview estimates for rows you typed or changed.

   Expected result: each food shows estimated calories, protein, carbohydrates, fat and a confidence level, and a food total appears.

   ![Food section with per-item estimates, confidence badges and a food total](images/08-nutrition-preview.png)

4. Select **Save Progress**.

   Expected result: a confirmation appears and the dashboard opens with updated totals.

## 5. Recover from a food estimation failure

If the AI service is unavailable or the daily limit is reached, the weight and exercises are still saved and the stored food is left unchanged.

1. Read the warning at the top of the form. The food you typed is still in the form.

   ![Warning that the food list was not changed, with a Retry saving food button](images/09-save-warning-retry.png)

2. Select **Retry saving food**, or correct the food and save again.

If one food has an amount that cannot be right (for example 40 oat bars), only that food is left out. Its row stays in the form with the reason, so you can correct it.

The screenshot was produced with the mock provider's failure marker; real failures show the same warning.

## 6. View, edit or delete a day

1. Select **Progress** in the navigation to see charts and recent entries.

   ![Progress page with charts and a list of recent daily entries](images/11-progress-history.png)

2. Select a day to open its detail page.

   Expected result: tables of exercises and food with calories, macronutrients, confidence and totals.

   ![Day detail with exercise and food tables and totals](images/12-day-detail.png)

3. Select **Edit this day**. The form opens pre-filled with the stored day.

   ![Edit form pre-filled with a saved day's weight, exercises and food estimates](images/10-edit-day-prefilled.png)

4. Change or remove entries and select **Save Changes**. Removing a row and saving deletes it.
5. To delete the whole day, select **Delete day** and confirm.

## 7. Generate a weekly plan

1. Select **Plans**, then **Suggest My Fitness Plan**.

   Expected result: the plan for the current week (Monday to Sunday) opens with a summary, an explanation and day-by-day workouts and meals. The daily calorie target is the calculated value.

   ![Plan detail with summary, explanation and expandable days](images/14-plan-detail.png)

2. Return to **Plans** to see the history. Select **Regenerate This Week's Plan** to replace the current week's plan. If your goal, diet, allergies, injuries or weight have changed since the plan was made, it is marked **Out of date** and the button reads **Update This Week's Plan**.

   ![Plans list with this week's and last week's plans and the regenerate button](images/13-plans-list.png)

## 8. Update the profile

1. Select **Profile**, change any field and select **Save changes**.

   ![Profile and settings form](images/15-profile-settings.png)

   Expected result: the dashboard opens and reflects the changes.

## 9. Reset a forgotten password

1. On the login page, select **Forgot your password?**.
2. Enter your email address and select **Send reset link**.

   ![Reset your password form with an email field](images/16-forgot-password.png)

3. Open the email, select the link, choose a new password and log in with it.

## 10. Use on a mobile phone

The layout adapts to narrow screens. The navigation moves to a second row.

![Dashboard on a 360 pixel wide screen](images/17-mobile-dashboard.png)
