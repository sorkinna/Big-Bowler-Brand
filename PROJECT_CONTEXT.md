# Big Bowler Brand

BBB is a private club for friends who bowl on Thursday nights, often every other week. Make competition fun across skill levels and give members a reason to revisit their shared history between games. **The alley itself is the navigation interface.** Entering the club should feel like stepping into a familiar place, with minimal interface chrome.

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

## Verified implementation

The README predates the interactive layers. The default background remains the approved PNG. The alley CRTs use sample scores. Scoreboard opens real historical standings. Other destinations still show placeholders.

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

The server-only `src/lib/history.server.ts` provider selects JSON (local default) or Supabase via `BBB_HISTORY_PROVIDER`. The owner approved Leaderboard functionality. Visuals remain provisional. `src/types/history.ts` describes the import records. `GET /api/scoreboard` uses `src/lib/leaderboard.ts` to send only per-season and all-time player and club aggregates. No game IDs, worksheets, cell references or workbook contents are sent. Missing data shows an unavailable state. The endpoint has no authentication, so keep deployments with real standings private.

`Scoreboard.tsx` defaults to all seasons, no minimum and descending average. Minimum games (0, 10, 25 or 50) filter only standings within the selected scope. Averages use total pins divided by individual games. Rankings compare unrounded values, share ranks on exact ties and order tied players alphabetically. High score, game count and pin total are alternate descending sorts. The pins column appears when sorting by pins.

**Next** — Game History, Bowling Nights and Trends are placeholder tabs. Add scoped provider queries when those views are designed. Remote setup, owner-approved seeding and application authorization remain outstanding.

### Shared Supabase project — prepared locally

BBB shares the Survivor Fantasy project. All BBB objects belong exclusively to `bbb`. Preserve Survivor, Auth configuration, existing exposed schemas and shared privileges. Never reset or automatically push migrations. See [manual setup and verification](db/bbb/README.md). The migration and offline seed generator are ready for owner review. No remote execution is implied.

The official server-only client uses `BBB_SUPABASE_URL` and `BBB_SUPABASE_SECRET_KEY`, explicitly targets `bbb`, and reads through the Data API without JSON fallback on failure. RLS is enabled by migration with no anonymous or authenticated grants. The project-wide secret may access both apps. Protect the Scoreboard API before public deployment. Seed only after calendar confirmation and explicit owner approval.

### Offline historical import

From the repository root with Python 3.10+ (standard library), run `python3 scripts/import_bowling.py`, then `python3 scripts/verify_bowling.py`. Keep the original `data/source/Bowling.xlsx` read-only. The source and `data/normalized/` outputs are Git-ignored and must stay outside public assets. The importer validates before replacing `history.json` and `summary.json`. If it fails, previous output may remain. The independent verifier scans numeric literals outside formulas and reconstructs years by month rollover to compare every source cell.

- Import Seasons 1–5 only. Skip A&J entirely, ignore blank cells and dashes, and exclude formulas, averages, best-game rows and leaderboard snapshots. Averages weight each game equally.
- Merge Nick into Sorkin, Robert into Rob and Ryan into Powers. Keep all other headers distinct, including Nock. Review new names with the owner before updating the roster or aliases.
- Game labels omit years. December 2022 is confirmed. The working interpretation uses consecutive fall starts in 2022–2026 with January rollovers. Season 3 games say November 21 while a leaderboard snapshot says November 22. Use the game labels. Review year assignments with the owner before seeding.
- Typed Python records use canonical player IDs, season plus ISO date for sessions, and season plus source cell for game scores. Preserve worksheet, cell, integer scores from 0–300 and null game numbers for `Game ?`. Equal scores in separate cells remain separate games. Reimporting the same layout produces stable IDs. Reconcile moved cells before using a restructured workbook for incremental updates.

## Later club functionality

Build the destination features in the table after the homepage, including shareable results. MVP uses standard bowling and final game scores. Live frame scoring and novelty modes are out of scope. Rating and handicap formulas, schema, authentication and final destination designs remain open. Supabase read support is prepared. Vercel deployment, authentication and Vitest for appropriate unit tests remain planned.

## Development workflow

- Installed baseline at review — Next.js App Router 16.5.3, React and React DOM 19.3.1, strict TypeScript 5.9.3, Tailwind CSS and its Turbopack loader 4.3.3, Motion 15.0.3, Lucide React 1.96.0 and ESLint 10.17.0. Check `package.json`, `package-lock.json` and `npm ls --depth=0` for changes. Read the relevant installed Next.js guides per `AGENTS.md` before coding.
- Keep assignments small. The owner reviews technical and creative decisions with ChatGPT assisting planning and direction. Codex inspects, implements, debugs and flags tradeoffs. Keep components reusable, presentation separate from business logic and dependencies minimal.
- Design mobile-first with desktop support. Check safe areas, changing viewport height, keyboard access and reduced motion. Favor simple convincing effects and manual visual review. Keep automated browser checks targeted.
- After implementation run `npm run lint` and `npx tsc --noEmit`. Use `npm run build` when relevant. Do not commit or push without explicit instruction.
