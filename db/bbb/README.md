# BBB shared Supabase setup

The Survivor Fantasy project already has live objects. This is an owner-run procedure. Never reset, push a migration directory, change default privileges, change Auth settings or replace exposed schemas. Do not change Survivor credentials. The migration uses plain `create schema bbb` so an existing namespace aborts the transaction. Stop on any collision or unexpected grant. Do not work around it with `if not exists`.

## Local preflight

Use Node 24 and Python 3.10+. Keep `BBB_HISTORY_PROVIDER=json` during setup. From the repository root run the following.

```sh
python3 scripts/verify_bowling.py
node scripts/seed-history.mjs --dry-run
node scripts/verify-history.mjs
```

Generate missing local files first with `python3 scripts/import_bowling.py` from the original private workbook. The dry run checks the independently verified post-exclusion export fingerprint and totals and composes SQL only in memory. It has no Supabase connection, so it cannot detect remote conflicts. The verification script compares every player, season and ranking against the local records and import summary. A changed snapshot needs reconciliation and a reviewed replacement fingerprint. IDs based on worksheet locations require particular care if rows move.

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
| 2 | 2023-12-13 to 2024-03-21 | 7 | 102 | 14,370 | 140.88 | 209 |
| 3 | 2024-11-06 to 2025-02-28 | 6 | 152 | 20,864 | 137.26 | 198 |
| 4 | 2025-11-05 to 2026-01-07 | 5 | 162 | 22,766 | 140.53 | 211 |
| 5 | 2026-11-05 to 2026-12-10 | 4 | 137 | 18,881 | 137.82 | 236 |

After confirmation only, generate a private SQL file locally.

```sh
node scripts/seed-history.mjs --write-sql --owner-confirmed-years=2022-2026
```

Never reuse seed files generated before the permanent Jayla and Banks exclusions. The script refuses to overwrite an existing file. Review `data/normalized/seed.sql` privately. Obtain explicit approval to execute the seed on the verified project. Use an owner-controlled SQL client to execute the full transaction once, keeping in mind that dashboard query history may retain private data. Never use an application key for seeding. The transaction locks only the four BBB tables, inserts missing IDs, and compares all historical fields including nullable numbers. An ID mismatch, source collision or lock conflict aborts the transaction. Investigate instead of overwriting. Reapplying identical input is a no-op. Unrelated rows are never removed.

## Remote verification after approval

- Run all of `db/bbb/verify.sql` as owner. Check all access rows, the season table above and every player against `data/normalized/summary.json`. Expect 18 players, 5 seasons, 34 nights, 721 scores, 98,781 pins, 137.01 average, 236 high and 3 unknown game numbers. For an approved repeat test compare counts and creation times before and after.
- On a private server with the database provider selected, inspect `/api/scoreboard` for six aggregate scopes. Check that score IDs, worksheets, cells, individual games and credentials are absent. Compare the JSON and Supabase results by player ID within season, since row order may differ. Check the leaderboard filters and sorts and confirm no Supabase secret appears in browser requests or client assets.
- A failure to read the database should return 503. Select JSON explicitly and restart for local-only development. Never change Survivor settings to resolve BBB failures.

## 08B — BBB access (initial setup only, owner reports successful login)

No remote step below is automatic. Do not rerun 001 or the seed. Survivor's authentication model is unverified. Treat every shared account, setting, trigger and policy as in use.

1. Verify the project reference and review existing email/password support, session policies (especially single-session enforcement), Auth hooks and user provisioning with the project owner. Signing in can affect other sessions under shared policies. If incompatible, stop. Do not enable providers, change signups or redirects, reset passwords, provision users or edit shared settings. BBB uses no OAuth callback or registration endpoint.
2. Use the existing project URL (`BBB_SUPABASE_URL`) and copy a **publishable** `sb_publishable_…` key from Project Settings → API Keys to `BBB_SUPABASE_PUBLISHABLE_KEY`. The request-scoped SSR client uses only this key. The separate server-only reader needs `BBB_SUPABASE_SECRET_KEY` (`sb_secret_…`) for membership and Supabase history. Never substitute the secret for the publishable key. Configure ignored local or deployment secrets and restart. JSON browsing needs no keys. Use HTTPS in production and a dedicated BBB host, preserve the request origin through trusted proxies and keep shared caching off for /api/auth.
3. After explicit approval, review `migrations/002_accounts.sql` and verify the schema already exists and the table name is free. In the shared project's SQL Editor run **only 002** once. No change to the already exposed schema list. Run the first query in `verify.sql`. Expect 15 passing rows (five tables × three roles). Stop on any discrepancy. No Auth FK is installed, so BBB cannot block shared user maintenance. Review orphaned mappings when accounts change.
4. In Authentication → Users verify the owner's existing confirmed, non-anonymous identity and copy its **User UID**. Cross-check the exact project, UID and verified email with the owner independently. Never use a player ID, user metadata, a browser-supplied UID or an email-only match. If no suitable identity exists, defer bootstrap. Keep player_id null unless separately verified.
5. For the initial owner only, review the following one-time template. Replace the invalid placeholder with that verified UUID. Run as the database owner only after approval. Any existing mapping stops the bootstrap. Never promote on conflict.

```sql
begin;
lock table bbb.accounts in share row exclusive mode;
insert into bbb.accounts (user_id, role)
select '<verified-owner-uuid>'::uuid, 'administrator'
where not exists (select 1 from bbb.accounts)
returning user_id, role;
commit;
```

Verify exactly one returned row and compare the UID again. Zero rows means stop and investigate. Check /login shows administrator only for that identity. Other valid identities without a row retain visitor access. No membership management endpoint exists. For an erroneous administrator grant, review downgrading that BBB role and correcting active keeper assignments. After 003, historical references may prevent deleting a mapping. Do not delete or alter the shared Auth user.

### Runtime and local verification

Visit /login for email/password sign-in and current-session logout. Use `createAuth(request)` in each protected Route Handler, call `authorize("member")` or `authorize("administrator")`, return any denial immediately and send successful responses through `reply` to preserve refresh cookies. On verification failures return an unavailable response and never proceed. Check the server-loaded night with `canKeepScore` and repeat checks under the transaction lock before future scoring writes. Never authorize from the UI role label.

The [Supabase SSR client](https://supabase.com/docs/guides/auth/server-side/nextjs) runs only in cookie-writable Route Handlers. [getUser](https://supabase.com/docs/reference/javascript/auth-getuser) verifies identity on the server. No Server Component or browser SDK consumes the tokens. Refresh occurs on authenticated requests. [Local sign-out](https://supabase.com/docs/reference/javascript/auth-signout) targets this session, clears BBB cookies and leaves other sessions alone. Previously issued access tokens may remain valid until expiry. Confirm rate limits at the deployment edge before exposure, especially for password attempts. Keep historical endpoints private pending public-content approval.

Run `node scripts/verify-auth.mjs` on Node 24. It replaces network requests with synthetic responses and inspects migration text. It does not test live grants, Auth policies or SQL execution.

## 08C — Competition, owner-run rollout only

**Order matters.** The owner reports successful administrator login. Leave 001, 002, the bootstrap and historical seed alone. Keep the prior application release on the shared project until 003 passes verification. The new Supabase reader requires `bbb.history_snapshot()` and returns unavailable without it. For offline work use `BBB_HISTORY_PROVIDER=json`. JSON mode refuses competition commands.

### Before applying

1. Verify the project reference, backups and recovery procedure. Review the complete [migration](migrations/003_competition.sql) and [command contract](../../docs/competition-architecture.md). Use a quiet window for the table lock. Check `verify.sql` for 15 passing permission rows, the expected historical totals and player results. Confirm the administrator mapping privately.
2. In SQL Editor run the read-only preflight below. Expect five BBB tables, no routines or competition objects yet, and the same approved owner for the schema, tables and executing identity. Review that identity's privileges carefully. Functions run as this existing owner for the ten commands and two authorized Competition reads. If it has project-wide authority, explicitly assess that risk before proceeding. Do not create a shared role, grant extra rights, change default privileges or change object ownership to bypass a failure.

```sql
select current_user, pg_catalog.pg_get_userbyid(nspowner) as schema_owner
from pg_catalog.pg_namespace where nspname='bbb';
select tablename, tableowner from pg_catalog.pg_tables where schemaname='bbb';
select oid::regprocedure from pg_catalog.pg_proc where pronamespace='bbb'::regnamespace;
```

3. Only after owner approval, use a fresh SQL Editor query and execute **all** of `db/bbb/migrations/003_competition.sql` once, including the transaction boundaries. Do not run other migrations or push the migration directory. Stop on any error, collision or unexpected grant. Inspect the transaction outcome before considering a retry. Never reset the project.
4. Run [verify-competition.sql](verify-competition.sql) read-only. Require 24 table and 51 routine role checks (17 functions across three roles), every pass true, reviewed owners and empty search paths. Expect 18 workbook players, 5 seasons, 34 sessions, 721 scores, 98,781 pins, three unknown game numbers, 721 source pairs and no publication issues. Compare `verify.sql` results with preflight. After real competitions begin only the workbook subset should match the baseline. Do not test writes on the shared project.
5. Verify the Data API sees the snapshot through the private app and inspect the four Scoreboard views. No additional schema exposure, Auth settings or keys are required. Retain the prior release if verification fails and investigate without reverting shared objects or reseeding. Never expose the service key. No Competition HTTP endpoints ship in 08C.

The three new tables have RLS and no client or service-role table grants. Only the ten command routines, list_resumable_competitions, load_competition and invoker history snapshot are executable by service_role. Four helpers are owner-only. Follow [PostgreSQL's security-definer guidance](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY). A holder of the project secret can assert an actor UUID. The **server** must verify identity and supply it. Database checks independently enforce BBB authority and assignment under lock. Keeper references restrict deleting account mappings. Review revocation and retention before wider membership rollout.

### Reproducing local tests

Use Node 24 and the pinned private JSON. Run `node scripts/verify-competition.mjs` and `node scripts/verify-auth.mjs` for scoring and mocked SDK checks. For real database checks use a non-root local account, a separate temporary npm directory containing `pg`, and PostgreSQL 17 binaries (initdb, pg_ctl, postgres). Supply absolute paths, e.g.

```sh
node scripts/verify-competition-db.mjs /path/to/test-tools /path/to/postgresql/bin
```

The first path contains node_modules/pg. The harness creates its own private socket-only cluster under /tmp with synthetic roles, applies 001, loads the pinned fixture in that disposable cluster, applies 002 and 003, checks real grants, compares all four views and races two connections. It stops and removes its own temporary cluster. No connection string or live credentials are accepted. This tests PostgreSQL directly. Supabase Auth and Data API transport are mocked separately, and shared project policies and owners still require manual verification.

## 08D.1 — owner rollout for collaborative nights

003 is already live. **Do not rerun 001–003 or seed history.** 004 is pending. The new client requires 004 and older clients still call retired operations, so coordinate migration and deployment during a quiet window. All BBB members will gain competition access. Review the existing BBB mappings and current backup before approval. No Auth or schema exposure changes are needed.

1. Confirm the shared project reference. In SQL Editor as the reviewed BBB schema owner, run the read-only `db/bbb/verify-competition.sql` from 003. Require 24 table and 51 routine checks passing. Confirm the owner and that `select to_regclass('bbb.competition_activity')` returns null. Stop on unexpected objects or grants.
2. After separate approval, review and execute only [004_collaboration.sql](migrations/004_collaboration.sql) as a complete transaction once. Do not modify shared grants or roles to work around failures. The application supplies verified identities. Existing season creation stays administrator-only through `bbb.create_season`; provision the next positive ID before opening nights for that season.
3. Run [verify-collaboration.sql](verify-collaboration.sql) as owner. Require 27 table and 54 routine role checks all true. The activity log has RLS and no client or service table privileges. Legacy creation and reassignment are owner-only. Check workbook totals (18 players, 5 seasons, 34 nights, 721 scores, 98,781 pins, 3 unnumbered games, 721 source pairs) and zero publication or audit issues.
4. Deploy the matching application after verification. Check the member resume list and existing history read-only. Do not create live test nights. On errors pause Competition access and review the transaction and grants without resetting or reseeding.

The isolated database harness above now runs 003 regressions first, upgrades existing fixtures to 004 and verifies collaborative access, concurrent edits, publication and audit history. Use `verify-collaboration.sql` for the post-004 database.

## 006 — atomic results

1. Confirm 001–005 are already applied. Review [006_submit_results.sql](migrations/006_submit_results.sql) as the owner of the BBB schema. The migration is additive, replaces the BBB snapshot reader and retires service execution of the previous finalize-only RPC. The optional fifth submit_results argument confirms the prior draft count only when shortening a night. It does not publish open nights or rewrite historical data.
2. In the shared project's Supabase SQL Editor, run only migration 006 once as that owner. Keep existing exposed schemas, authentication and shared settings unchanged. No reseed or database reset.
3. Run [verify-results.sql](verify-results.sql) separately as a read-only check. Require three passing roles and zero integrity rows. Stop deployment on unexpected grants, ownership or search path drift, incorrect publication sources, incomplete roster coverage, overlapping entries or residual staging data. Earlier migration-specific checks reflect their own rollout state and assume no absences. Use this check for finalized nights after 006.
4. Deploy the matching app. No new environment variables. Existing authenticated members can review prior drafts. Submit Results is permanent after confirmation. If a response is interrupted, retry the same reviewed matrix without editing it. On conflict, inspect the latest saved state before retrying. Never rerun a migration to retry a submission.

For isolated regression testing, the PostgreSQL harness now also reads the ignored data/source/scoreboards/paginated.json private fixture. No database connection string is used. The four-photo case asserts the atomic receipt, retained absence, genuine zero preservation, collision rollback, stale rejection, concurrent exactly-once publication and all four Scoreboard views.
