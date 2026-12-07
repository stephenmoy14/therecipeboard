# The Recipe Board

A web app where families save, organize and share recipes in Drive-style cookbooks.
Stack: React + TypeScript (Vite), Supabase (Postgres, Auth, Storage), Vercel.

## Run the app

```sh
npm install
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm run dev                  # http://localhost:5173
```

Sign-in uses Supabase Auth, shared with the poker tracker: Google's own button and One Tap
(`signInWithIdToken`, so Google shows this app's domain) plus an email magic link. The Google
OAuth client's Authorized JavaScript origins must include `http://localhost`,
`http://localhost:5173` and `https://therecipeboard.vercel.app`.
On first sign-in the app creates a `recipes.profiles` row from the Google name.

### Server functions (`/api`)

Two small Vercel functions, plain JavaScript, only callable by signed-in users:

- `api/import-url.js` reads a recipe from a web page (schema.org Recipe data) and brings its photo.
- `api/scan.js` reads recipe-card photos, or tidies pasted text, with Google's Gemini API.
  Needs `GEMINI_API_KEY` (from aistudio.google.com) in the Vercel environment variables.
  Optional `GEMINI_MODEL` pins a model (default `gemini-flash-latest`); when it is overloaded the
  function retries, then falls back to `GEMINI_FALLBACK_MODEL` (default `gemini-flash-lite-latest`).

`npm run dev` doesn't run these. To try import or scanning locally, use `npx vercel dev`
(with the same environment variables in `.env.local`).

### Deploy (Vercel)

Import the repo as a new Vercel project named `therecipeboard`, add `VITE_SUPABASE_URL`,
`VITE_SUPABASE_KEY` and `VITE_GOOGLE_CLIENT_ID` as environment variables, and deploy. `vercel.json` sends every
path to `index.html` so client-side routes work on refresh.

## Database

All tables live in the `recipes` schema, inside the same Supabase project as the poker tracker.

- `supabase/migrations/` — schema, access rules (RLS), triggers, server functions, photo bucket.
  Apply new files in order (SQL Editor, or `supabase db push`); each one runs once.
- `supabase/rls-tests/rls_test.sql` — access-rule tests; runs in a transaction and rolls back
- `supabase/rls-tests/feature_test.sql` — recipe history, meal plan and account deletion
- `supabase/rls-tests/moderation_test.sql` — reports, admin tools, 24-hour rule, imported photos
- `supabase/rls-tests/sections_test.sql` — sections inside cookbooks
- `supabase/rls-tests/groceries_diet_test.sql` — diet labels and grocery list

### Run the tests

With local Supabase (Docker):

```sh
supabase start
supabase db reset
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/rls-tests/rls_test.sql
```

With plain Postgres (no Docker), using stand-ins for Supabase's `auth` and `storage` schemas:

```sh
createdb recipes_test
psql -d recipes_test -f supabase/rls-tests/supabase_stubs.sql
for f in supabase/migrations/*.sql; do psql -d recipes_test -f "$f"; done
psql -d recipes_test -f supabase/rls-tests/rls_test.sql
psql -d recipes_test -f supabase/rls-tests/feature_test.sql
psql -d recipes_test -f supabase/rls-tests/moderation_test.sql
psql -d recipes_test -f supabase/rls-tests/sections_test.sql
psql -d recipes_test -f supabase/rls-tests/groceries_diet_test.sql
```

Each run ends with `ALL_TESTS_PASSED`, or stops at the first `FAIL`.

### After applying to the hosted project

0. Make yourself an admin (once): `insert into recipes.admins (user_id) select id from auth.users where email = '<your email>';`

1. Project Settings → API → add `recipes` to **Exposed schemas**.
2. Authentication → URL Configuration → add `https://therecipeboard.vercel.app` (and `http://localhost:5173`) to the redirect URLs.
3. From the app, query with `supabase.schema('recipes')`.
