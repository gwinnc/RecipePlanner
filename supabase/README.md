# Supabase setup

1. For a brand-new Supabase project, run `migrations/20261204200000_households_and_recipes.sql` in **SQL Editor** first. This creates the household and recipe tables, security policies, and household invite functions. If that setup has already been run, do not run it again.
2. For recipe photos, run `migrations/20261207150000_recipe_photos.sql` as a separate query. This adds the private Storage bucket, the recipe image-path column, and household-only storage policies.
3. For household recipe ratings and rating filters, run `migrations/20261207160000_recipe_ratings.sql` as a separate query. Each member can set one 1–5 star rating per recipe; members see the household average.
4. In **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` and add `http://localhost:5173` to the Redirect URLs list.
5. During development, the app uses Supabase's default magic-link email flow. Custom SMTP and OTP email-template changes are not required for local development.
6. Keep the Supabase project URL and publishable key in the local `.env.local` file at the project root. Never use a secret or `service_role` key in this browser app.
7. Restart Vite after changing `.env.local`, then refresh `http://localhost:5173/` and request a sign-in link.

The app's first signed-in user creates the household and can generate a private invite code. Family members sign in with their own email and enter that code to join. Invite codes expire after seven days. Recipes are accessible only to authenticated members of the associated household through row-level security.
