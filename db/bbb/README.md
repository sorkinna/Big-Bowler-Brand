# BBB shared Supabase setup

The Survivor Fantasy project already has live objects. This is an owner-run procedure. Never reset, push a migration directory, change default privileges, change Auth settings or replace exposed schemas. Do not change Survivor credentials. The migration uses plain `create schema bbb` so an existing namespace aborts the transaction. Stop on any collision or unexpected grant. Do not work around it with `if not exists`.

## Local preflight

Use Node 24 and Python 3.10+. Keep `BBB_HISTORY_PROVIDER=json` during setup. From the repository root run the following.

```sh
python3 scripts/verify_bowling.py
node scripts/seed-history.mjs --dry-run
node scripts/verify-history.mjs
```

Generate missing local files first with `python3 scripts/import_bowling.py` from the original private workbook. The dry run checks the independently verified 07A export fingerprint and totals and composes SQL only in memory. It has no Supabase connection, so it cannot detect remote conflicts. The verification script compares every player, season and ranking against the local records and import summary. A changed snapshot needs reconciliation and a reviewed replacement fingerprint. IDs based on worksheet locations require particular care if rows move.

## Owner-only dashboard steps

1. In Supabase Dashboard select the existing shared project. Check the project reference against the owner's Survivor project. In **SQL Editor → New query**, run `select pg_catalog.to_regnamespace('bbb');`. Continue only if the result is null.
2. Read `db/bbb/migrations/001_history.sql`. In a fresh SQL Editor query run the entire transaction once as the database owner. Run the first query from `db/bbb/verify.sql`. Require 12 rows and every pass value true. This checks effective grants and RLS before exposing the schema. Inherited privileges may differ in a shared project. Stop and investigate any failure without changing shared roles.
3. Open [Integrations → Data API → Settings](https://supabase.com/dashboard/project/_/integrations/data_api/settings) for that same project. Confirm the Data API is already enabled. Record the current **Exposed schemas** list. Append `bbb` to that field, retain every existing entry in order, leave extra search path and all other settings alone, then **Save**. Reopen and compare. If the API is disabled, stop for owner review. Follow the [custom schema documentation](https://supabase.com/docs/guides/api/using-custom-schemas) for the dashboard location only. Do not copy its broad example grants.
4. In **Settings → API Keys → Secret keys** create a separate named BBB server secret (`sb_secret_…`) or use an existing dedicated BBB secret. Never rotate or disable Survivor keys. Copy the project URL from **Connect**. Keep the secret in server environment storage only. See [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).
5. Copy the variable names from `.env.example` into the ignored `.env.local`. Set `BBB_SUPABASE_URL=https://<project-ref>.supabase.co` and `BBB_SUPABASE_SECRET_KEY`. Do not use a publishable key, a browser variable or a shared client session. Set `BBB_HISTORY_PROVIDER=supabase` and restart Next.js only when ready to read the database. JSON is the local default. Unknown provider values and Supabase errors return an unavailable response without switching data sources.

The client explicitly uses schema `bbb`. The database grants `service_role` schema usage and table SELECT only on the four new objects. This role bypasses RLS. No policies or access grants are provided to `anon` or `authenticated`. **The secret remains project-wide and may access Survivor as well.** Schema selection is not a credential boundary. Never log the key, put it in SQL, commit it or use a NEXT_PUBLIC_ prefix. Block public access to the app and its API until authorization protects `/api/scoreboard`. RLS does not protect that server endpoint from callers.

## Permanent seed requires separate owner approval

All workbook years are inferred after the confirmed December 2022 start. Confirm these date ranges and the Season 3 November 21 game date (November 22 is a leaderboard snapshot) before generating SQL.

| Season | First to last session | Nights | Games | Pins | Average | High |
|---|---|---:|---:|---:|---:|---:|
| 1 | 2022-12-13 to 2023-04-04 | 12 | 168 | 21,900 | 130.36 | 217 |
| 2 | 2023-12-13 to 2024-03-21 | 7 | 112 | 15,493 | 138.33 | 209 |
| 3 | 2024-11-06 to 2025-02-28 | 6 | 152 | 20,864 | 137.26 | 198 |
| 4 | 2025-11-05 to 2026-01-07 | 5 | 162 | 22,766 | 140.53 | 211 |
| 5 | 2026-11-05 to 2026-12-10 | 4 | 137 | 18,881 | 137.82 | 236 |

After confirmation only, generate a private SQL file locally.

```sh
node scripts/seed-history.mjs --write-sql --owner-confirmed-years=2022-2026
```

The script refuses to overwrite an existing file. Review `data/normalized/seed.sql` privately. Obtain explicit approval to execute the seed on the verified project. Use an owner-controlled SQL client to execute the full transaction once, keeping in mind that dashboard query history may retain private data. Never use an application key for seeding. The transaction locks only the four BBB tables, inserts missing IDs, and compares all historical fields including nullable numbers. An ID mismatch, source collision or lock conflict aborts the transaction. Investigate instead of overwriting. Reapplying identical input is a no-op. Unrelated rows are never removed.

## Remote verification after approval

- Run all of `db/bbb/verify.sql` as owner. Check all access rows, the season table above and every player against `data/normalized/summary.json`. Expect 20 players, 5 seasons, 34 nights, 731 scores, 99,904 pins, 136.67 average, 236 high and 3 unknown game numbers. For an approved repeat test compare counts and creation times before and after.
- On a private server with the database provider selected, inspect `/api/scoreboard` for six aggregate scopes. Check that score IDs, worksheets, cells, individual games and credentials are absent. Compare the JSON and Supabase results by player ID within season, since row order may differ. Check the leaderboard filters and sorts and confirm no Supabase secret appears in browser requests or client assets.
- A failure to read the database should return 503. Select JSON explicitly and restart for local-only development. Never change Survivor settings to resolve BBB failures.
