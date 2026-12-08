# Supabase setup

1. For a brand-new Supabase project, run `migrations/20261204200000_households_and_recipes.sql` in **SQL Editor** first. This creates the household and recipe tables, security policies, and household invite functions. If that setup has already been run, do not run it again.
2. For recipe photos, run `migrations/20261207150000_recipe_photos.sql` as a separate query. This adds the private Storage bucket, the recipe image-path column, and household-only storage policies.
3. For household recipe ratings and rating filters, run `migrations/20261207160000_recipe_ratings.sql` as a separate query. Each member can set one 1–5 star rating per recipe; members see the household average.
4. For the two-week meal planner and scheduled prep steps, run `migrations/20261208090000_meal_planning.sql` as a separate query. Meals and prep tasks are shared with household members; this migration does not need to be rerun after applying it.
5. To allow multiple recipes of the same meal type on one day, run `migrations/20261208093000_allow_multiple_meals_per_type.sql` after the meal-planning migration. This removes the one-meal-per-type restriction while preserving all planned meals.
6. To edit recurring meal schedules, run `migrations/20261208100000_edit_meal_repeats.sql` after the multiple-meals migration. It stores repeat patterns and groups existing matching meals within a two-week period so their schedules can be edited together.
7. For the shared grocery checklist and household staple preferences, run `migrations/20261208110000_grocery_list.sql` after the meal-planning migrations.
8. For manually added grocery items, run `migrations/20261208120000_manual_grocery_items.sql` after the grocery-list migration.
9. For store assignments on grocery items, run `migrations/20261208130000_grocery_item_stores.sql` after the manual grocery-items migration. Whole Foods is the default store; items can be reassigned individually.
10. For optional purchase/package notes on grocery items, run `migrations/20261208140000_grocery_item_notes.sql` after the store-assignment migration.
11. In **Authentication → URL Configuration**, set the Site URL to `https://gwinnc.github.io/RecipePlanner/` after deployment. Add `http://localhost:5173/**` and `https://gwinnc.github.io/RecipePlanner/**` to the Redirect URLs list. The app supports password sign-in, password recovery, and email sign-in links.
12. During development, the app uses Supabase's default email flow. Custom SMTP and OTP email-template changes are not required for local development.
13. Keep the Supabase project URL and publishable key in the local `.env.local` file at the project root. Never use a secret or `service_role` key in this browser app.
14. GitHub Pages publishes a public website. Recipe and household data must remain protected by Supabase Auth and Row Level Security. The publishable key is designed for browser use; never use a secret or `service_role` key.
15. In GitHub repository **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the same public values as `.env.local`. The Pages workflow builds and deploys `master` when these variables are present.
16. In GitHub repository **Settings → Pages**, set the build and deployment source to **GitHub Actions**. After pushing the workflow and app changes to `master`, check the **Actions** tab for deployment status.
16. Restart Vite after changing `.env.local`, then refresh `http://localhost:5173/` and request a sign-in link.

The app's first signed-in user creates the household and can generate a private invite code. Family members sign in with their own email and enter that code to join. Invite codes expire after seven days. Recipes are accessible only to authenticated members of the associated household through row-level security.
