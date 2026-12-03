# The Recipe Board

A web app where families save, organize and share recipes in Drive-style cookbooks.
Stack: React + TypeScript (Vite), Supabase (Postgres, Auth, Storage), Vercel.

## Database

All tables live in the `recipes` schema, inside the same Supabase project as the poker tracker.

- `supabase/migrations/` — schema, access rules (RLS), triggers, server functions, photo bucket
- `supabase/rls-tests/rls_test.sql` — access-rule tests; runs in a transaction and rolls back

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
psql -d recipes_test -f supabase/migrations/20261203000000_recipes_schema.sql
psql -d recipes_test -f supabase/rls-tests/rls_test.sql
```

The run ends with `ALL_TESTS_PASSED`, or stops at the first `FAIL`.

### After applying to the hosted project

1. Project Settings → API → add `recipes` to **Exposed schemas**.
2. Authentication → URL Configuration → add `https://therecipeboard.vercel.app` (and `http://localhost:5173`) to the redirect URLs.
3. From the app, query with `supabase.schema('recipes')`.
