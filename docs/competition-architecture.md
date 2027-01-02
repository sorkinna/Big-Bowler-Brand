# Competition MVP1 — 08G.1 participation and atomic results

**Approved direction.** Keep unfinished nights separate. Publish one session and every individual raw score in a single transaction. The Scoreboard continues to read finalized history. Competition derives winners and standings from scores and locked rules, without storing a second set of totals.

## Existing boundaries

Reviewed `db/bbb/migrations/001_history.sql`, the workbook importer, seed guard, history types, providers and Leaderboard. The local baseline has **18 players, 5 seasons, 34 sessions and 721 scores** (98,781 pins). Preserve every ID, repeated score, source coordinate and all three unknown game numbers. Keep Jayla and Banks excluded from imports and seeds. The pinned JSON snapshot remains a read-only regression fixture. Never reseed to publish a night.

The existing unique season/date pair allows one session per season per America/New_York date. Use the night’s starting date even past midnight. Select the maximum configured season ID in the creation transaction. A retry of an existing UUID retains its original season. A BBB administrator explicitly provisions the next positive season ID before its first night. Never derive it from the calendar year or the workbook’s inferred fall rollover. Reject collisions with imported or published history.

## Relations in 003 and 004

All objects belong to `bbb`. Use restrictive foreign keys, creation timestamps and checks on required fields. Keep the legacy keeper columns for compatibility only. Lane numbers 1 and 2 identify the two teams for the night.

| New table | Keys and responsibility |
| --- | --- |
| `bbb.competition_nights` | UUID primary key, season FK to `bbb.seasons`, local date, unique season/date excluding cancelled rows (partial unique index), legacy keeper FKs to `bbb.accounts.user_id`, state, integer revision, updated time. Store assignment method, counting mode, nullable N, handicap enabled flag and two integer lane allowances of 0–300 pins per game defaulting to zero. Unique nullable published session FK to `bbb.bowling_sessions` and finalization time are both required exactly when finalized. |
| `bbb.competition_participants` | Primary key (night FK, player FK to `bbb.players`). Lane may be unassigned during setup only. One row represents actual attendance and the fixed team assignment. |
| `bbb.competition_draft_scores` | Primary key (night, game number, player), composite FK (night, player) to participants. Positive smallint game number and required integer score 0–300. Each save covers one complete game. |
| `bbb.competition_activity` | Owner-only log keyed by (night, revision). Record actor UUID, operation and timestamp in the same transaction. Start at creation for new nights or the next accepted revision for older nights. Never infer earlier identities. |

**Existing tables.** Keep `bbb.players`, `bbb.seasons` and `bbb.bowling_sessions` unchanged. Registration creates a durable player with an opaque, stable text ID, independent of login and display name. Search existing names and confirmed aliases first, warn on possible duplicates and require explicit disambiguation. Never merge by name. The Competition roster reads players directly because standings omit players without games.

In `bbb.game_scores`, add a required origin with workbook as the existing-row and legacy seed default. Allow nullable worksheet and cell with a paired constraint. Workbook rows require both valid fields and retain the existing unique pair. Competition rows require both null and a known positive game number. Keep the score check and FKs. Add uniqueness on (session, player, game number) **only for competition rows**. Link to the night through its published session. Only the finalizer may create competition scores or attach a newly created session.

Keep workbook provenance mandatory in import verification. Split the shared score type into raw scoring fields and import-only metadata. Omit worksheet and cell from Supabase scoring reads and keep internal IDs out of API responses. After publication compare the workbook subset by original IDs against the pinned fixture, then verify new sessions separately. Whole-database equality to JSON will cease to be expected.

## Night and scoring rules

1. **Setup.** Any BBB member or administrator creates a night, selects attendees and chooses settings. Only administrators register newcomers. Assign manually, shuffle once and split evenly, or balance using each player’s all-time raw average from finalized games. Use the all-time club average for newcomers and manual/random if no history exists. For balance, consider splits differing by at most one player, minimize the gap in projected counted pins under the chosen mode, and use stable IDs to resolve equal choices. At this roster size fix one player on one side to avoid mirrored splits. Permit manual adjustments. Persist the chosen lanes so resume never rerolls.
2. **In progress.** Keep date, season, roster, lanes and scoring rules locked. Resume existing drafts and review all games locally. Submit one complete ordered matrix of scores and absences. A failed transaction leaves the original state intact.
3. **Cancelled.** An administrator can abandon setup or in-progress nights. Retain the cancelled record, exclude it from history and release its date for a replacement. No reopen.
4. **Finalized.** Require at least one complete game and explicit confirmation. Freeze the night permanently for MVP1. Read results from the published session plus retained participants and rules. No reopen, deletion or post-finalization edits through the app.

Equal-size lanes count all scores. Uneven lanes default to the highest N scores, where N is the smaller roster size. Allow all scores or a smaller valid N. Revalidate after every roster or lane change. Never rewrite already started nights. Require the same N from 1 through the smaller roster size, otherwise leave N null in all-scores mode. Equal cutoff scores contribute identical pins. Use stable player ID only to mark which tied entry counted. Add the lane’s manual handicap **once per game** after selection, zero when disabled. Never cap a team result at 300 or adjust an individual score.

Use unrounded projections under the current counting rule before handicaps. Best-N projections are estimates. `HANDICAP_THRESHOLD` is 20 pins inclusive and `HANDICAP_PERCENTAGE` is 0.5. Above the threshold, round half the gap to the nearest five (half up), cap at 300, and offer that allowance to the weaker lane. Apply copies the current suggestion, None disables allowances and Custom permits manual edits. Recompute suggestions on changes without replacing entered pins. Display adjusted projections separately from actual results.

The higher adjusted total wins the game. Show individual high scorers by raw score, including ties. Sum adjusted totals across saved games to determine night standings, independent of games won. Equal totals tie. For example, with best two, 180/150/120 plus 10 ties 170/170 plus zero at 340. All five raw scores enter history.

## Authorized commands and publication

Setup and game operations use authenticated Next.js Route Handlers under `/api/competition`. Return only authorized roster, game, revision and derived result data. Never trust client-supplied totals, actor IDs or publication status.

| Request | Purpose |
| --- | --- |
| GET landing | Member-only setup choices and resumable nights in one request. |
| GET options, nights, nights/{id} | Load setup choices, list resumable nights and recover the latest committed state. |
| PUT players/{uuid}, nights/{uuid} | Administrator registers a player. Any member creates setup with only a date. Reuse a stable request UUID on retry. |
| PUT nights/{id}/setup, POST nights/{id}/start | Save full setup and lock it after validation. |
| PUT nights/{id}/games/{number} | Atomically save or correct a complete game. |
| POST nights/{id}/cancel | Administrator only during setup or play. |
| POST nights/{id}/submit | Confirm the entire reviewed matrix, close the night and return recorded counts. |

Each mutation calls one narrowly scoped database function in one transaction. Lock the night row, check actor and state, compare the expected revision, validate and increment on change. Identical retries return existing state without incrementing. Reject conflicting create IDs or stale changes with HTTP 409 and refetch. Reject duplicate players, extraneous fields, invalid dates, out-of-range integers and unauthorized transitions. Never append a game on the basis of a retry alone.

For finalization, use the single transaction described under 08G.1. Session IDs retain the s{season}-{ISO date} convention. Never attach an existing session to resolve a collision.

Refresh the Scoreboard after success. The Supabase provider now calls `bbb.history_snapshot()` once. It reads all three projections in one statement without provenance. This scalar response fits the current club dataset. Apply 003 before deploying the updated provider. JSON mode stays read-only.

## Security boundary

- Shared Supabase Auth verifies identity. Only a `bbb.accounts` mapping confers membership or administrator authority. The owner is the sole initial administrator. An optional player link carries no permissions. See [manual setup](../db/bbb/README.md). Preserve shared Auth settings and all other applications.
- A verified Supabase identity without a BBB mapping has no Competition access. Both mapped roles can read all nights, configure, start, score, correct and finalize. Restrict player registration, season provisioning and cancellation to administrators. No assignment or takeover is required.
- Enforce same-origin requests and CSRF protection for cookie sessions, secure cookies, request limits and server-side schema validation. Log actor, action, night, revision and outcome without secrets. No generic update/delete endpoint.
- Preserve current SELECT-only table grants. Enable RLS on new tables, deny direct client access and revoke default function execution from PUBLIC, anon and authenticated on each new function. Grant only required function execution to the server role. For privileged functions require a reviewed least-privilege owner, fixed empty search path, qualified references, static statements and explicit checks. The server supplies the verified actor. Verify effective permissions before launch.
- The existing server-only secret is project-wide and bypasses RLS. Schema selection alone cannot contain a leaked key. Keep it out of browser bundles and logs. Review whether this shared credential risk is acceptable before enabling writes. Never alter Survivor, public objects, shared roles, default privileges or Auth settings. See [Supabase API keys](https://supabase.com/docs/guides/api/api-keys) and [function security](https://supabase.com/docs/guides/database/functions).

## 08D.1 implementation and review

[003](../db/bbb/migrations/003_competition.sql) was applied and verified live according to the owner. Do not rerun it. [004](../db/bbb/migrations/004_collaboration.sql) was also applied successfully according to the owner. It retires service access to the previous creation and reassignment signatures and keeps the 003 historical publication function unchanged. See [owner rollout](../db/bbb/README.md). `src/lib/competition.server.ts` accepts typed internal commands, verifies the request with 08B authorization and injects the actor. Only the trusted server has the project secret. The database trusts that identity assertion and independently locks and checks the account and night. Never pass arbitrary request bodies or procedure names through this adapter.

| Command in bbb | Caller and result |
| --- | --- |
| register_player, create_season | Administrator. Season management remains a database operation only. |
| create_club_night | Member or administrator. Persist date and latest configured season with a stable night UUID. |
| update_setup, start_competition | Member or administrator. Replace the full roster and rules in setup. Each roster item has playerId and lane (1, 2 or null). Start checks both lanes and best N. |
| save_game, correct_game | Member or administrator. Send one complete array of playerId and score pairs. Append the next numbered game or replace an existing one. |
| cancel_competition | Administrator. Only unfinished nights. |
| submit_results | Member or administrator. Atomically stage, publish and return a receipt. Migration 006 retires service access to finalize_competition. |

New nights begin at revision 0. Successful changes return the next revision except finalization. Reuse the original expected revision and identical payload, including array order, on a transport retry. The night retains only the last accepted command for replay detection. Older or conflicting updates fail with a conflict and require a fresh read. Cancellation keeps draft records outside history. Publication removes staged scores after copying all raw values. Failed transactions roll back the revision, too.

`src/lib/competition.ts` validates assignments and computes splits and standings from raw data. Exact split enumeration fixes the lowest ID on lane one and uses deterministic traversal for ties. The implementation limits this exponential search to 22 attendees. Larger groups can use manual or random teams. Balance uses projected counted pins before discretionary handicaps. The locked manual allowances apply per game when calculating actual results.

### Collaborative reads and draft persistence

`bbb.list_resumable_competitions` returns setup and in-progress nights. `bbb.load_competition` returns a consistent snapshot including rules, lanes, participants, revision and draft or published scores. Neither exposes accounts, command payloads nor activity records. Standings derive from raw games on the server.

Debounce valid edits for 650 ms. Serialize all requests per open editor and read the next expected revision only after the previous response. Start Bowling clears the timer, waits for outstanding saves, flushes the latest valid snapshot and submits start. A failed save blocks that start. A failed start preserves the committed setup for retry or resume. Revision conflicts require a reload before another change can succeed. No silent merge or last-writer overwrite.

Defer ratings and rating history, automated handicaps, official head-to-head and other formats. Stable player IDs and raw scores support those later. Keep future events, chat links and RSVPs separate from actual attendance. Optional account links preserve independent historical identities.


## 08E end-of-night review

Collect scores in one sitting after bowling. The active screen shows the date, fixed rosters and rules. Manual entry opens three blank games for a new submission or restores the committed games. Keep incomplete entries in component memory across game switches and failed requests. Leaving the editor discards unsaved changes after confirmation. Removing a saved or populated game requires confirmation and renumbers later games locally. No draft rows change until submission.

`src/lib/score-review.ts` represents each game as a sparse map from player ID to input text. Blank and invalid cells differ from a valid zero. The same draft supports partial lane observations across games, warnings and unresolved mappings from photos. Require resolved mappings and one score or explicit absence per player and game. Compute previews locally with the shared standings utility. Keep excluded scores visible. Show the cumulative result only for a complete night.

The earlier sequential game-saving UI is retired. The reviewed matrix is authoritative. A shorter submission requires explicit removal and a final confirmation showing both counts. If the revision changes after removal, reload with consent and review again. Never merge renumbered games by index across revisions.

## 08F photo-assisted entry

The primary action opens PhotoReview inside ScoreReview. Camera and multi-select inputs use the same preview queue. Re-encode oriented images before sending. POST nights/{id}/photos accepts only a bounded JSON images array. The same-origin server verifies membership, loads an active competition and applies a per-account process-local rate limit. Sharp checks JPEG format, dimensions, pixel count and decode integrity, strips metadata and rejects repeated images. The server sends images and roster names to the configured OpenAI model with storage disabled. No photo storage, model tools or database commands are available to the provider. See [limits, privacy and setup](../README.md#scoreboard-photos-08f).

The server-only vision adapter constrains and revalidates structured output, including column counts. Return only monitor observations, active roster aliases and token counts. Treat all photo content as untrusted. Resolve logical lanes by unambiguous roster matches. Physical lane labels are independent. Prefix suggestions require a human choice. Unknown game columns need manual numbering. Ignore unrelated rows explicitly. Preserve blanks, genuine zeroes and existing entries. Aggregate overlapping candidates by player and game, requiring an explicit choice for conflicts.

Reconcile displayed player sums, game pins, +HDCP, adjusted totals and cumulative columns independently. Mark checks passed, failed or unavailable. Missing participants and unreadable scores can be completed manually. Only raw individual pins feed the normal editable review. Keep BBB handicaps separate. The review action merges into local state. Submit Results requires human confirmation.

Migration 005 adds an RLS-protected BBB alias table and two restricted service-role RPCs. The read returns mappings only for active participants. Explicit Remember alias confirmation POSTs a normalized key and selected participant to nights/{id}/alias. The server supplies the actor. SQL verifies membership and locks the active night, records who confirmed the mapping and rejects reassignment. No alias creation during extraction. Conflicting mappings require owner reconciliation. No night revision or historical scores change.

## 08F.1 review flow

Resolve unique identities, lanes and game columns automatically. If confirmation is necessary, summarize matches and show only unresolved selectors by default. Duplicate or unknown game numbers get targeted inputs. Resolve conflicting scores before merging. Explicitly selected Remember alias checkboxes use the chosen player and normalized source label. Confirm the batch before writing. Existing mappings cannot be replaced. A roster name collision alone does not disqualify a manual alias. Competing exact and alias identities still need human resolution.

Keep full checks separate from concise review feedback. Development diagnostics contain token counts and check statuses only. Blank scores remain editable and visibly missing. Photo review stacks all games using the same game rendering, standings, revision and save logic as manual tabs. The roster remains locked. Future participant correction requires a separately authorized workflow.

## 08F.2 — multi-photo extraction

The previous single JSON payload could exceed 4.1 MB after base64 expansion. Normalize orientation and adapt JPEG quality before reducing resolution. 08F.3 supersedes the earlier multi-image grouping. Send up to eight selected photos sequentially, one image per request. Each request still verifies membership, night, rate limit, bytes and decoded images. Show photo progress and retain successful observations in memory for retry. Removing a photo invalidates its observation. Merge all responses through the existing matching and conflict checks before any score submission.

Keep each monitor's mapped game columns, displayed pins, allowances and totals with the open draft. Check a page subtotal only against those columns. For explicitly running totals use games 1 through the last displayed game when complete. An unknown later-page scope or unavailable allowance cannot establish a discrepancy. Recompute from edits, preserve independent pages and replace stale readings on a matching rescan. The earlier zero-confirmation policy is superseded by 08G.1.

## 08F.3 — paginated monitors

Prioritize correct individual history over team results and minimizing requests. The former multi-image response schema allowed fewer observations than submitted photos. One high-detail image per provider request isolates failures and gives each photo its own 6,000-token output budget and 60-second timeout. Validate the structured response and require a usable grid. Retain bounded payloads, authenticated active-night checks and a twelve-request per account, per process, ten-minute limit. Cache successes for retries in the open editor only.

Group physical lane, normalized monitor label and explicit ordinal game header before matching. Keep unknown lanes and duplicate names on a single monitor separate. Preserve the source row and column for every observation. Repeated cells agree or require an explicit conflict choice, including conflicts with manual entries. A selected identity applies to all matching pages and later additions within this review, independent of alias persistence. Derive the logical lane from the locked roster and ask when evidence is insufficient.

Read explicit game labels independently of layout. Record the stated scope of player and lane totals in rangeStart and rangeEnd. Leave unknown scope unavailable. A page may show only a subset of that interval. The per-photo column limit does not constrain later game numbers. Reject excessive unobserved gaps before expanding a sparse review grid. Never add repeated totals. Validate visible columns from raw scores, then check each full-range value once against the complete relevant matrix. An unknown range or incomplete coverage leaves that comparison unavailable. Keep missing cells blank and surface actual discrepancies at the game or end of the relevant range. See 08G.1 for zero and absence semantics.

## 08G.1 — participation and atomic results

**Review.** The owner accepted AI extraction for MVP1. The sparse draft uses blank or undefined for missing input, null for Did not bowl and numeric text for a genuine score. Extracted zero becomes an editable absence automatically. Preserve the monitor observation for arithmetic and protect already entered or saved genuine zeroes. Tap Did not bowl to correct it, or clear a score and mark the player absent. Never infer absence from an unreadable value. Every game needs at least one genuine score.

**Competition.** Keep the original roster and lanes. On contested games, count all participating bowlers or the same best N on both sides, capped at the smaller participating lane. Apply each locked handicap once. Preserve every raw score including best-N exclusions. If either lane is empty, record individual scores only, with no team pins, handicap, win or tie. Cumulative adjusted pins decide the winner across contested games. Without a contested game, there is no team result.

**Submission.** After explicit confirmation, POST expected and games to /api/competition/nights/{id}/submit as same-origin JSON up to 1 MiB. Only a deliberate reduction includes the original saved count in `confirmed_draft_games`. Under the revision lock the RPC checks this against the last contiguous draft game number before replacement. Include the same confirmation on retries. Array position defines game number. Each entry contains playerId and exactly one of score (integer 0–300) or didNotBowl (true). The server validates shape, verifies BBB membership and injects the actor. No caller-supplied totals or actor. Existing draft endpoints cannot publish.

**Migration 006.** bbb.submit_results uses bbb._advance to lock the night, check the verified member, in-progress state and revision, and audit finalization. It replaces staged scores in the transaction. Distinct IDs, exact cardinality, exclusive shapes and participant foreign keys ensure complete disjoint coverage. bbb.competition_game_absences records night, game, player, actor and timestamp with RLS and no direct client grants. Only genuine scores go into a fresh historical session. Verify publication counts, finalize and clear staging together. Any failure rolls back the audit, revision, draft replacement and publication. Retry the identical ordered payload as the same actor at the original revision to receive the same counts. Other stale submissions conflict.

**History and receipt.** Count distinct scoring players, game numbers and raw rows. Only a confirmed RPC response shows success. View completed night calls bbb.load_competition, which returns scores and absent IDs per game without audit identities. Historical views use the existing single-snapshot score provider. Absences contribute no record, pins, average or game count. Game History renders an empty game cell as a dash. The four-photo case must publish 41 scores and retain one absence. No existing zero is reclassified.

Keep the post-MVP1 reduced-motion-aware bowling progress concept tied to actual stages and a confirmed commit.

## Completed-night box score (08G.2)

The member-only options response lists published nights newest first. Reuse the existing setup history snapshot and extract one night UUID per published session from the deterministic competition score IDs defined by migrations 003 and 006. Return only night ID, date and season. Workbook sessions have no competition roster and stay in Scoreboard. If publication IDs change, update this projection or provide a dedicated listing RPC.

Opening a recap requires the usual authorized load_competition read. For finalized results only, aggregate one server-side history snapshot across all sessions strictly earlier than the night’s club date. Calculate the difference between game-weighted night and prior averages before rounding. Players without earlier games have no comparison or record. Report each qualifying player's highest game once, including all ties for leaders.

Use finalized raw scores for individual results, including best-N exclusions and uncontested games. Show every assigned player in lane rosters and only actual bowlers in performance tables. Reuse standings for wins, adjusted scores and cumulative margin. A wholly uncontested night has no team result. No additional writes or persisted aggregates.

## 08H — landing performance

The original landing screen awaited options and then nights. Each request verified the Supabase user and queried BBB membership before its own RPC. GET landing performs those checks once, then runs history_snapshot and list_resumable_competitions concurrently. The latter retains its database membership check. Both must succeed. The response stays private and no-store. Existing individual routes remain available. The two reads are separate statements, so reopen the list if another member finalizes during loading.

One historical snapshot supplies both roster averages and completed-night references. A fresh authorized detail read establishes finalization before fetching history for a recap. Active nights avoid that history read. Keep this ordering to avoid a premature historical snapshot during publication.

Local Next.js measurements in milliseconds used real HTTP route handlers and SDKs on loopback with synthetic upstream responses delayed 60 ms each, a valid mock session without refresh and 721 synthetic scores. Each warm value is the median of five requests or request pairs. First landing is a single first route hit on a running server, including on-demand compilation in development. It excludes server startup, camera movement and browser rendering.

| Local mode | First landing before → after | Warm landing before → after | Warm recap before → after |
| --- | --- | --- | --- |
| Development | 4143 → 1604 | 380 → 195 | 253 → 255 |
| Production build | 507 → 299 | 396 → 201 | 262 → 264 |

Landing went from two HTTP requests and six serial upstream calls to one request and four calls across three sequential stages. First-hit variation includes compiler and filesystem warmup. Do not attribute the entire cold difference to the change. Separately, median local Node processing over 200 runs on the pinned history was under 0.1 ms each for roster estimates, completed-night discovery and a synthetic recap. These timings exclude data transfer. The owner's eight-second experience remains unconfirmed on live infrastructure.
