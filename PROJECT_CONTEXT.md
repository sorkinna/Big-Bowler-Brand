# Big Bowler Brand

BBB is a private club for friends who bowl on Thursday nights, often every other week. Make competition fun across skill levels and give members a reason to revisit their shared history between games. **The alley itself is the navigation interface.** Entering the club should feel like stepping into a familiar place, with minimal interface chrome.

## Permanent development principle

Real-world examples are regression fixtures, not application assumptions. Implement generalized behavior based on domain rules, structured data and explicit validation. Never hardcode player names, aliases, lane numbers, game counts, scoreboard layouts or attendance patterns from test fixtures into production logic.

## Approved direction

Preserve the realistic, lived-in two-lane alley, warm amber light, wood paneling, burgundy seating, cream accents, patterned carpet, club signage and vintage scoring equipment. The approved portrait artwork is `public/images/environment/alley-reference.png` (942 × 1670). Do not crop, stretch, regenerate, replace or edit it without explicit approval.

Keep the fixed-camera 2.5D composition. Navigation moves the whole scene together. Preserve the owner-approved hotspot polygons, camera behavior, CRT placement and appearance, and strike choreography. Keep lanes, seats and ball return noninteractive. Avoid real-time 3D, Three.js and WebGL unless explicitly approved after architectural discussion.

| Object | Destination | Planned purpose |
| --- | --- | --- |
| Both overhead monitors | Scoreboard | Results, rankings, score history and trends |
| Scoring console | Competition | Sessions, manual or balanced teams, matchups, handicaps, final scores and results |
| Ball rack | Players | Profiles, comparisons, personal records, ratings and head-to-head history |
| Trophy cabinet | Hall of Fame | Club records, achievements, championships and recurring honors |
| Bulletin board | Club News | Bowling nights, events and announcements |

## Destination priorities for MVP1

1. Scoreboard — historical statistics and analysis.
2. Competition — organize and record actual bowling sessions.
3. Bulletin board — upcoming events, announcements, attendance visibility and member RSVPs. **Next major assignment.**
4. Trophy cabinet — a limited set of meaningful club records and honors.
5. Ball rack — member identities and personal profiles, with limited scope.

Future events can suggest attendees during Competition setup. Confirm actual attendance independently, including walk-ins and no-shows. Preserve impromptu night creation without an event. Build only features that serve a club need.

## Verified implementation

The default background remains the approved PNG. The alley CRTs use sample scores. Scoreboard opens historical standings, session history, player comparisons and trends. The scoring console opens Competition setup, results submission and completed-night recaps. Players, Hall of Fame and Club News still show placeholders.

- **01 — Scene.** `src/app/page.tsx` renders `EnvironmentScene`. In `src/components/environment/`, the scene measures the safe-area-aware frame with ResizeObserver and fits the entire artwork inside it. Configured dimensions initialize the layout and `EnvironmentBackground` reports natural image dimensions on load. See `src/app/globals.css`, `src/config/environment.ts` and `src/types/environment.ts` for styling, geometry and contracts. Scene positions use 0–1 coordinates relative to the fitted artwork on both axes.
- **02 — Interaction.** `EnvironmentHotspots` maps six SVG polygons to five destinations, with pointer feedback and keyboard-accessible buttons. Both monitor polygons share one action.
- **03 — Navigation.** `EnvironmentCamera` applies bounded Motion pan and zoom to the background, CRTs and hotspots together, in that stacking order. The scene disables hotspots while away from idle and renders the destination dialog outside the transform. Back or Escape returns to the alley and restores focus. Reduced motion removes transition durations.
- **04A — Screens.** `CRTScoreboards` places two SVGs using calibrated normalized bounds and local 320 × 220 glass paths. Curved clipping, blue glow, cream/yellow score text, reflections and scanlines create the CRT appearance. Alignment relies on fixed artwork geometry. There is no moving-camera tracking.
- **04B — Celebrations.** In `src/components/strike-animations/`, `types.ts` and `registry.ts` define the available animation and duration. `StrikeAnimationPlayer` clamps elapsed seconds and renders the same component in the CRT and `StrikeAnimationPreview`. Both callers select `the-spice-must-bowl` explicitly. CRT asset preloading also references `DuneStrike` directly. Adding a celebration currently requires checking these callers as well as the registry and ID type.

**The Spice Must Bowl** lasts 5.5 seconds. Keep the desert and ten pins, one continuous offscreen-left to offscreen-right pass by the worm and caped bowling ball, scattering pins, then the gold STRIKE title and subtitle. Sprites live in `public/images/strike-animations/dune/`. Extra assets do not imply missing work. Do not revive alternate poses, emergence clipping, complex deformation or elaborate dust effects.

On the normal homepage, `useStrikeTimeline` in `CRTScoreboards` uses performance time and animation frames, quantized to 30 fps. It pauses while hidden and skips automatic playback under reduced motion. Each 22-second cycle shows the Lane 1 celebration from 8.0 to 13.5 seconds, then the updated score until reset. Lane 2 stays static. Duration appears in both the registry and timeline settings, with a separate score-update cue.

Development only, via `npm run dev` — `/?debug=hotspots` shows geometry, `/?debug=crt` shows calibration and `/?debug=strike` offers play, pause, replay, scrubbing and looping.

### 05A and experimental 05B — development only

The owner approved the technical integration. The first AI clip remains experimental. Bowling mechanics and the loop cut are unapproved. Run `npm run dev` and open `/?debug=video`. Pause, scrub or restart and use Show still / Show video to compare without changing playback position. The controls render outside the camera and hide during navigation.

`EnvironmentBackground` keeps the PNG mounted. `PrototypeVideo.tsx` layers a muted inline loop beneath CRTs and hotspots only in video debug mode. The 720 × 1280, 24 fps H.264 clip at `public/videos/environment/bowler-prototype.mp4` runs about 8.04 seconds. Centered contain fitting leaves thin PNG edges. Preserve the approved geometry even if footage drifts. Playback pauses in hidden tabs, respects reduced motion and falls back to the PNG on failure. Show still only changes visibility and keeps the preview clock running.

### Video-driven CRT synchronization — implemented in development

- `src/config/bowlers.ts` registers only `prototype`. Each bowler has an ID, display name, video path and impact cue in seconds. Thumbnail, release, pinsetter reset, ball return and final-frame hold are optional.
- The provisional impact is **5.40 s**. Lane 1 pins appear upright at 5.375 s and react by 5.417 s. The physical event stays separate from the scoreboard reaction delay.
- `videoScoreboardSettings.reactionDelay` in `src/config/environment.ts` defaults to **1.75 s** for all bowlers. Lane 1 keeps showing scores until `celebrationStart = pinImpact + reactionDelay` (**7.15 s**). Adjust Impact and Reaction delay independently in `/?debug=video` to see the calculated start. Reload to restore defaults.
- `useVideoTimeline.ts` reads native playback time on animation frames. `PrototypeVideo` derives Lane 1 elapsed time by subtracting the celebration start from environment time and passes it to `CRTScoreboards`, disabling the illustrative clock. Seeking recomputes the current state without firing queued events. Lane 2 stays static. The scene and camera do not own per-frame state.
- With `holdForStrike` enabled, the cycle ends at the later of media end and celebration start plus the registered celebration duration. Only the final-frame hold uses elapsed performance time. The 8.043 s clip holds about 4.61 s until 12.65 s, then both layers reset. Pause and the environment scrubber work through the hold. Restart preserves play/pause state. Omit the flag for full-length footage.

### Foreground scoring console — implemented

`ScoringConsole.tsx` renders a decorative monochrome SVG inside `EnvironmentCamera` above both background modes and the overhead CRT layer, below the unchanged hotspots. Competition remains the sole entry point. The welcome, lane status and start prompt are illustrative. No live scoring or lane availability is connected.

`src/config/scoringConsole.ts` normalizes the inset glass bounds (722, 1065, 126 × 82 on the 942 × 1670 reference) and defines the curved clip and text tilt. `ScoringConsole.module.css` styles the phosphor text and cursor. The cursor stays solid under reduced motion. The display uses no playback clock. In development, `/?debug=console` outlines the glass in red and the bounding rectangle in gold, with normalized origin and dimensions.

### Future idea — customizable bowlers

Members might eventually choose different characters, bowling styles and footage with independent event markers. Share the same artwork, hotspots, camera and CRT geometry across clips. No picker, additional characters or saved preference exists.

## Remaining Assignment 05 work

Aim for a seamless Lane 1 loop beneath the existing overlays. Keep the recorded viewpoint locked even as navigation transforms the scene.

1. **05A follow-up** — Refine image-to-video for a credible approach, release and follow-through. Review motion and compare static landmarks against the approved image before extending the sequence. If geometry or anatomy drifts, consider compositing, offline Blender rendering or a hybrid. A prior Blender prototype struggled with camera alignment and character movement.
2. **05B follow-up** — Evaluate usable footage inside the same fitted background bounds. Preserve the PNG as a fallback. Check monitor edges, signage, lane lines, foreground occlusion and hotspot alignment at rest and zoomed. Keep video clear of pointer input and CRT graphics out of the footage.
3. **05C** — Complete ball travel, ten-pin impact, pinsetter sweep and reset, ball return and retrieval. Match the ending pose, ball inventory, reflections and pin state to the first frame.
4. **05D follow-up** — Recalibrate impact and loop timing with approved footage, retire the hold when possible and review synchronization on mobile devices.

Review muted inline autoplay, blocked playback, reduced motion, loading failures and mobile decoding cost. Keep the alley navigable with a still image when video is unavailable.

## First functional priority — historical Scoreboard

### Implemented — full-screen Leaderboard

Both monitor hotspots open the same Scoreboard after the camera approach. `src/components/destinations/DestinationShell.tsx` uses a full-viewport native modal outside the camera. The alley stays mounted during navigation. Back and Escape return through the scene’s existing camera and hotspot focus restoration. The shell can host other destinations later.

The server-only `src/lib/history.server.ts` provider selects JSON (local default) or Supabase via `BBB_HISTORY_PROVIDER`. The owner approved Leaderboard functionality. Visuals remain provisional. `src/types/history.ts` describes the import records. `GET /api/scoreboard` uses `src/lib/leaderboard.ts` to send only per-season and all-time player and club aggregates. No game IDs, worksheets or source cell references are sent. Missing data shows an unavailable state. The endpoint has no authentication, so keep deployments with real standings private.

`Scoreboard.tsx` defaults to all seasons, no minimum and descending average. Minimum games (0, 10, 25 or 50) filter only standings within the selected scope. Averages use total pins divided by individual games. Rankings compare unrounded values, share ranks on exact ties and order tied players alphabetically. High score, game count and pin total are alternate descending sorts. The pins column appears when sorting by pins.

### 07D.3 — Scoreboard control consistency and Compare

Scoreboard tabs are **Leaderboard, Game History, Compare, Trends**. After physical mobile review the owner approved Leaderboard functionality and the Bowling Nights session browser. Game History now uses that browser unchanged apart from the rename and mobile sizing. The former individual-game browsing UI was removed. Its paginated `view=games` API remains available for compatibility.

The owner approved Game History as the control reference after the 54px experiment felt too tall on a physical phone. Use the shared panel select and `action` button styles in `Scoreboard.module.css` for all tabs, including future Trends controls. Native selects are 44px high with 7px horizontal padding and 14px Arial. Standard text actions have a 44px minimum height and bold 13px mobile or 14px desktop type. Keep tabs, player chips and icon buttons sized for their own roles. Limit horizontal scrolling to wide table containers, preserve sticky columns and favor concise sports labels.

- `GET /api/scoreboard?view=nights` accepts season and session ID and defaults to the latest night. Game History preserves all recorded scores, including zeroes and repeated entries. Missing games display dashes, unnumbered scores share an Unknown column, and high-game and average highlights recognize ties.
- `view=compare` accepts repeated player IDs (at least two distinct roster members), and an optional season. Compare always includes all recorded games for each player within that scope. The shared-night toggle has been removed. `src/lib/comparison.ts` computes statistics server-side. The optional `shared=1` API filter remains available for compatibility only. No source cells, worksheets or score IDs leave the server.
- Compare shows average bars on a fixed 0–300 scale. Performance leaders use unrounded values and include ties. Attendance is descriptive. Score Variation is population standard deviation. Lower values lead. The recent average uses up to ten filtered games ordered by date and game number. Within a session unnumbered games sort before numbered ones and private IDs break unresolved ordering ties. This is a deterministic convention where exact order is unknown.
- Exactly two players also receive a retrospective head-to-head comparison. Count only sessions and known game numbers with exactly one score per player in the slot. Unknown or ambiguous slots never produce matchups. Win percentages include ties in the denominator. Ties reset the chronological win streak. These comparisons convey no official results, handicaps or team assignments.
- With Node 24 and the private normalized snapshot, run `node scripts/verify-history.mjs`, `node scripts/verify-history-views.mjs` and `node scripts/verify-comparison.mjs`. The filtered snapshot has 721 scores across 34 sessions. A read-only live check matched JSON across all history pages, nights and 36 comparison cases.

The provisional design and in-memory server aggregation remain appropriate for the current dataset. Each query reloads history from the configured provider. Protect all Scoreboard API views before public deployment.

### 07E.1 — simplified interactive Trends

All four Scoreboard tabs are functional. Trends and Compare share the same roster, colors and removable chips through `PlayerPicker.tsx`. Trends takes one or more players. `GET /api/scoreboard?view=trends` accepts repeated player IDs, chart, season and rolling window. `src/lib/trends.ts` computes points on the server with either provider. Only player IDs, axis values and relevant point details reach the chart.

- **Season Averages** defaults to all seasons. Average all individual games per player and season, show game counts on inspection and leave gaps for missed seasons.
- **Bowling Night Averages** defaults to the latest season and supports individual seasons or all seasons. Average every recorded game per player and session, including repeated and unnumbered scores. Omit unattended nights. Connect points by actual date within each season only. Inspection shows the date, player, average and game count.

After mobile review only these two charts appear in the selector. The API and tests retain individual scores, full-window 5/10/20-game rolling averages and career personal bests with season carry-forward.

`TrendChart.tsx` draws one responsive SVG. `scoreAxis.ts` pads the selected values and rounds outward, typically spanning 50–80 pins for nearby averages and expanding to include outliers. Tap or click the nearest populated season or date, or use Previous and Next. Keep shared 44px controls and native vertical scrolling. Run `node scripts/verify-trends.mjs` with Node 24 and the private normalized snapshot.

### Shared Supabase project — live (07C approved)

BBB shares the Survivor Fantasy project. All BBB objects belong exclusively to `bbb`. Preserve Survivor, Auth configuration, existing exposed schemas and shared privileges. Never reset or automatically push migrations. See [manual setup and verification](db/bbb/README.md). The owner created the BBB schema, passed all 12 permission checks, imported the historical records and confirmed the live Scoreboard. The setup guide describes initial provisioning. Do not rerun the migration on the live project.

The official server-only client uses `BBB_SUPABASE_URL` and `BBB_SUPABASE_SECRET_KEY`, explicitly targets `bbb`, and reads through the Data API without JSON fallback on failure. RLS is enabled by migration with no anonymous or authenticated grants. The project-wide secret may access both apps. Protect the Scoreboard API before public deployment. Any further seeding requires explicit owner approval.

### Offline historical import

From the repository root with Python 3.10+ (standard library), run `python3 scripts/import_bowling.py`, then `python3 scripts/verify_bowling.py`. Keep the original `data/source/Bowling.xlsx` read-only. The source and `data/normalized/` outputs are Git-ignored and must stay outside public assets. The importer validates before replacing `history.json` and `summary.json`. If it fails, previous output may remain. The independent verifier scans numeric literals outside formulas and reconstructs years by month rollover to compare every source cell.

- Import Seasons 1–5 only. Skip A&J entirely, ignore blank cells and dashes, and exclude formulas, averages, best-game rows and leaderboard snapshots. Averages weight each game equally.
- Permanently exclude Jayla (`player-jayla`, six scores) and Banks (`player-banks`, four scores) from every import and seed. Retain the original workbook, all session records and the remaining source coordinates. Never reuse pre-exclusion seed SQL.
- After exclusions, JSON and live BBB history contain 18 players, 5 seasons, 34 sessions and 721 scores (168, 102, 152, 162, 137 by season). The club recorded 98,781 pins, a 137.01 average and a 236 high. No sessions became empty. Three game numbers remain unknown.
- Merge Nick into Sorkin, Robert into Rob and Ryan into Powers. Keep all other headers distinct, including Nock. Review new names with the owner before updating the roster or aliases.
- Game labels omit years. December 2022 is confirmed. The working interpretation uses consecutive fall starts in 2022–2026 with January rollovers. Season 3 games say November 21 while a leaderboard snapshot says November 22. Use the game labels. Preserve these imported dates unless the owner confirms a correction.
- Typed Python records use canonical player IDs, season plus ISO date for sessions, and season plus source cell for game scores. Preserve worksheet, cell, integer scores from 0–300 and null game numbers for `Game ?`. Equal scores in separate cells remain separate games. Reimporting the same layout produces stable IDs. Reconcile moved cells before using a restructured workbook for incremental updates.

## 08B — authentication foundation and Competition direction

Scoreboard is functionally complete for MVP1. The alley and read-only Scoreboard browsing remain unchanged. Shared Supabase Auth supplies identity through /login and /api/auth. The server-only `@supabase/ssr` client uses the publishable key and HTTP-only BBB cookies. Verify with getUser and load fresh `bbb.accounts` permissions via the separate privileged reader. Unmapped users remain visitors. Only mapped accounts have member or administrator permissions, independent of optional player links. No signup or claiming. Initially bootstrap only the verified owner as administrator. The owner reports successful live administrator authentication after 08B. Do not repeat provisioning. See [setup](db/bbb/README.md) and run `node scripts/verify-auth.mjs` for mocked checks. Survivor authentication is unverified. Never modify shared Auth settings or other apps.

[Competition design](docs/competition-architecture.md) is approved. Under 004, authenticated BBB members and administrators collaborate on nights. Only administrators register players, provision seasons and cancel nights. Use the America/New_York date, fixed teams, club-average estimates for newcomers, optional 0–300 whole handicap pins per team per game and ties without tiebreakers. Keep incomplete game forms local, allow corrections until finalization and publish every raw score once.


## 08C — Competition backend

`db/bbb/migrations/003_competition.sql` introduces three RLS-protected tables, ten restricted commands, two authorized Competition reads and the single-statement `bbb.history_snapshot()` reader. **The owner reports 003 applied and live application verification successful. Do not rerun it.** See [manual rollout](db/bbb/README.md) and `db/bbb/verify-competition.sql`. Existing workbook history remains the pinned regression subset. Competition publications have a distinct origin, known game numbers and no spreadsheet provenance. JSON remains read-only.

`src/lib/competition.server.ts` supplies the verified actor. SQL checks membership, state and revision under lock. Retry the last command with the original revision. Publication atomically creates one session with all raw scores, then clears staged scores. `src/lib/competition.ts` implements manual validation, random and balanced splits, per-game results and cumulative standings. Balance searches near-equal splits by projected counted pins for up to 22 attendees.

08C.1 adds `listResumableCompetitions` and `loadCompetition` to the server-only adapter. 004 extends these reads to every mapped member. Resume lists exclude cancelled and finalized nights. Detail uses a single snapshot for rules, lanes, revision and scores. Finalized results use published raw scores and the existing standings calculation.

Local checks use `scripts/verify-competition.mjs`, mocked Auth and RPC transport in `scripts/verify-auth.mjs`, and an isolated PostgreSQL 17 cluster via `scripts/verify-competition-db.mjs`. The database suite checks the imported baseline, all Scoreboard views, effective permissions, retries, collisions, rollback and concurrent publication.

## 08D.1 — collaborative Competition setup

**The owner confirms migration 004 was applied successfully.** See [owner rollout and read-only checks](db/bbb/README.md). Do not reapply 003 or 004. New night revisions record the verified actor and operation in the owner-only activity table. Legacy keeper fields grant no privileges.

The scoring console opens the shared full-screen DestinationShell. Keep the green terminal theme, 44px standard controls and native date calendar. The server chooses the highest configured season at creation. The Competition UI has no season or keeper management. A member can resume any open night. Attendance taps fill the smaller lane and tapping a player on a lane moves them. Preserve manual, random and balanced splits, duplicate-name warnings and explicit administrator registration.

Equal lanes count all scores. Uneven lanes default to the smaller roster size for best N, with an all-scores override. Calculate projections using individual averages and club estimates for newcomers. Recommend zero through a 20-pin gap, otherwise half the gap rounded to five, capped at 300 for the weaker side. Recommendations require explicit acceptance. Edits never replace manual allowances automatically.

Valid drafts save after 650 ms idle. Start Bowling drains pending work, persists the current setup and starts at the returned revision. Conflicts require reload. Only administrators can cancel. `src/app/api/competition/[...path]/route.ts` verifies identity and accepts setup and complete-game operations, with same-origin JSON up to 16 KiB for mutations. No live writes during implementation. JSON mode stays read-only.

## 08E — end-of-night score review

Members enter results together at the end of the night. ActiveNight shows locked teams and rules. ScoreReview starts empty nights with three blank games or restores committed games on resume. Members can add games, remove games after review and correct saved scores. Keep partial entries in memory. Use the common standings calculation for complete games and show a night winner only after every game is complete. Cumulative adjusted pins decide the night.

08G.1 supersedes the temporary per-game saving workflow. Earlier complete draft games can still be resumed and corrected before submission.

## 08F — scoreboard photo review

Upload Scoreboard Photos is the primary end-of-night action. Manual entry stays available. Camera and library photos are previewed locally. Explicit extraction sends re-encoded images and roster names to OpenAI. See [server configuration and privacy](README.md#scoreboard-photos-08f). No BBB image storage. Keep original fixtures in ignored data/source/scoreboards, outside public assets.

The server requires verified membership and an active night. The model transcribes physical lanes, game columns, individual raw scores and monitor totals. Application code reconciles roster identities, game numbers, conflicts and arithmetic. Monitor handicaps never affect BBB settings. Confirm matches and review the editable matrix before Submit Results. AI never writes scores. Migration 005 enables explicitly remembered aliases restricted to the current roster on read. Local tests use synthetic responses. The owner reports accurate, quick real extraction with two monitor photos.

## 08F.1 — photo submission usability

Upload photos, confirm only unresolved matches or conflicts, then review all games vertically. Reliable lane and game mappings need no selectors. Summarize recognized players. Remember alias is explicit and based on the selected identity, even when another roster name resembles the scoreboard label. Keep conflicting aliases protected. Show missing scores inline and flag consequential discrepancies. Keep provider metadata, arithmetic logs and informational warnings off the review screen. Manual entry retains game tabs. Both paths use the same calculations and Submit Results.

Deferred work includes controlled roster correction for a missing participant during submission. Keep started rosters locked until those permissions and safeguards are designed.

## 08F.2 — multi-photo review

The owner successfully extracted a seven-player, six-game night from four photos using incremental uploads. One selection now accepts up to eight photos. Extract scores compresses oriented images and keeps successful responses in the open picker for retry. 08F.3 isolates each photo in its own request. Review merges by player and game. Compare displayed columns separately from explicitly running totals and recalculate discrepancies from current entries. 08G.1 supersedes the extracted-zero confirmation policy.

**Post-MVP1 backlog.** Preserve the game-by-game save progress. Eventually roll a bowling ball left to right as real processing stages complete, with pin impact only after confirmed database success. Provide reduced-motion status. Keep controlled roster correction on the backlog.

## 08F.3 — reliable individual history

**Accurate historical individual scores come first. Team competition results are secondary.** One action now sends one photo per request. Accumulate responses and group rows by physical lane, normalized label and explicit game column before asking for identities. A selection applies across that submission. Remember alias alone opts into reuse on future nights. Never infer an individual score from a total.

Use explicit game labels and the stated scope of each total regardless of their screen positions. A displayed total can cover games beyond the visible page. Validate columns immediately, defer range checks until relevant cells are complete and report discrepancies beside the affected game. Keep the displayed zero for arithmetic only.

The ignored private fixtures include the original three-game night and four paginated photos. Run `node scripts/verify-paginated.mjs` locally. All 24 orderings yield 42 displayed cells, 6,081 pins and three unambiguous identity prompts without saved aliases. The owner accepted real four-photo extraction for MVP1. Preserve the deferred bowling-themed submission animation.

## 08G.1 — participation and publication

The owner approved automatic Did not bowl for extracted zeroes. Tapping that status reopens score entry. A manually entered zero and existing historical zeroes remain genuine scores. Blank or unreadable cells require a score or explicit absence. All-absent games are invalid. Only contested games contribute adjusted team pins, wins and ties. Count all participating players or reduce best N to the smaller available count. Retain individual scores even for uncontested games and best-N exclusions.

Individual historical accuracy takes priority over team results. Removing a saved game changes only the local review until publication. A shorter submission requires explicit confirmation of the original draft count and the matching revision. A concurrent edit requires renewed review.

One confirmed Submit Results sends the entire ordered matrix to a single transactional RPC. The receipt counts distinct players with genuine scores, games and scores. View completed night reads the published record. Absences remain separate from history. The seven-player acceptance fixture has 41 genuine scores, one absence and 6,081 pins. Griffin's five games total 725 and average 145.

The owner confirmed live manual submission, atomic finalization and historical Scoreboard integration. Preserve the post-MVP1 progress animation backlog.

## 08G.2 — completed-night recap

Members open a read-only box score from Completed nights or the submission receipt. Count bowlers with at least one raw score and average all recorded games, including genuine zeroes. Show absences as dashes. Compare each night average with the player's game-weighted average strictly before the club date. Highlight tied leaders, positive improvements and personal bests that beat an existing record. Keep adjusted lane results separate using the locked rules and existing standings utility. Run `node scripts/verify-recap.mjs` for synthetic regression checks.

## 08H — Competition MVP1 closeout

Competition is functionally complete for MVP1. The member-only landing request verifies identity and BBB membership once, then reads history and resumable nights concurrently. The same history snapshot supplies roster estimates and completed-night discovery. No shared private caching. See [performance measurements](docs/competition-architecture.md#08h--landing-performance).

The intermittent eight-second live delay was not reproduced locally. Check physical-device load time and accept the live recap during the next genuine bowling night. If delays persist, measure real network, session refresh and database timings before further optimization. Defer visual polish, controlled roster correction and bowling-themed progress feedback. The bulletin board is next.
