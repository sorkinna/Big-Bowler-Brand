# Big Bowler Brand

BBB is a private club for friends who bowl on Thursday nights, often every other week. Make competition fun across skill levels and give members a reason to revisit their shared history between games. **The alley itself is the navigation interface.** Entering the club should feel like stepping into a familiar place, with minimal interface chrome.

## Approved direction

Preserve the realistic, lived-in two-lane alley, warm amber light, wood paneling, burgundy seating, cream accents, patterned carpet, club signage and vintage scoring equipment. The approved portrait artwork is `public/images/environment/alley-reference.png` (942 × 1670). Do not crop, stretch, regenerate, replace or edit it without explicit approval.

Keep the fixed-camera 2.5D composition. Navigation moves the whole scene together. Preserve the owner-approved hotspot polygons, camera behavior, CRT placement and appearance, and strike choreography. Keep lanes, seats and ball return noninteractive. Avoid real-time 3D, Three.js and WebGL unless explicitly approved after architectural discussion.

| Object | Current placeholder | Planned purpose |
| --- | --- | --- |
| Both overhead monitors | Scoreboard | Results, rankings, score history and trends |
| Scoring console | Competition | Sessions, manual or balanced teams, matchups, handicaps, final scores and results |
| Ball rack | Players | Profiles, comparisons, personal records, ratings and head-to-head history |
| Trophy cabinet | Hall of Fame | Club records, achievements, championships and recurring honors |
| Bulletin board | Club News | Bowling nights, events and announcements |

## Verified implementation through 04B

Source baseline at `5dfad9f`. The README predates the interactive layers. The background is still a PNG. Scores are sample data and destination dialogs are placeholders.

- **01 — Scene.** `src/app/page.tsx` renders `EnvironmentScene`. In `src/components/environment/`, the scene measures the safe-area-aware frame with ResizeObserver and fits the entire artwork inside it. Configured dimensions initialize the layout and `EnvironmentBackground` reports natural image dimensions on load. See `src/app/globals.css`, `src/config/environment.ts` and `src/types/environment.ts` for styling, geometry and contracts. Scene positions use 0–1 coordinates relative to the fitted artwork on both axes.
- **02 — Interaction.** `EnvironmentHotspots` maps six SVG polygons to five destinations, with pointer feedback and keyboard-accessible buttons. Both monitor polygons share one action.
- **03 — Navigation.** `EnvironmentCamera` applies bounded Motion pan and zoom to the background, CRTs and hotspots together, in that stacking order. The scene disables hotspots while away from idle and renders the destination dialog outside the transform. Back or Escape returns to the alley and restores focus. Reduced motion removes transition durations.
- **04A — Screens.** `CRTScoreboards` places two SVGs using calibrated normalized bounds and local 320 × 220 glass paths. Curved clipping, blue glow, cream/yellow score text, reflections and scanlines create the CRT appearance. Alignment relies on fixed artwork geometry. There is no moving-camera tracking.
- **04B — Celebrations.** In `src/components/strike-animations/`, `types.ts` and `registry.ts` define the available animation and duration. `StrikeAnimationPlayer` clamps elapsed seconds and renders the same component in the CRT and `StrikeAnimationPreview`. Both callers select `the-spice-must-bowl` explicitly. CRT asset preloading also references `DuneStrike` directly. Adding a celebration currently requires checking these callers as well as the registry and ID type.

**The Spice Must Bowl** lasts 5.5 seconds. Keep the desert and ten pins, one continuous offscreen-left to offscreen-right pass by the worm and caped bowling ball, scattering pins, then the gold STRIKE title and subtitle. Sprites live in `public/images/strike-animations/dune/`. Extra assets do not imply missing work. Do not revive alternate poses, emergence clipping, complex deformation or elaborate dust effects.

The provisional `useStrikeTimeline` in `CRTScoreboards` uses performance time and animation frames, quantized to 30 fps. It pauses while hidden and skips automatic playback under reduced motion. Each 22-second cycle shows the Lane 1 celebration from 8.0 to 13.5 seconds, then the updated score until reset. Lane 2 stays static. Duration appears in both the registry and timeline settings, with a separate score-update cue.

Development only, via `npm run dev` — `/?debug=hotspots` shows geometry, `/?debug=crt` shows calibration and `/?debug=strike` offers play, pause, replay, scrubbing and looping.

## Proposed Assignment 05 — animated alley

No footage or media synchronization is implemented. Aim for a seamless Lane 1 loop beneath the existing overlays. Keep the recorded viewpoint locked even as navigation transforms the scene.

1. **05A** — Test image-to-video for a credible approach, release and follow-through. Review motion and compare static landmarks against the approved image before extending the sequence. If geometry or anatomy drifts, consider compositing, offline Blender rendering or a hybrid. A prior Blender prototype struggled with camera alignment and character movement.
2. **05B** — Evaluate usable footage inside the same fitted background bounds. Preserve the PNG as a fallback. Check monitor edges, signage, lane lines, foreground occlusion and hotspot alignment at rest and zoomed. Keep video clear of pointer input and CRT graphics out of the footage.
3. **05C** — Complete ball travel, ten-pin impact, pinsetter sweep and reset, ball return and retrieval. Match the ending pose, ball inventory, reflections and pin state to the first frame.
4. **05D** — Prefer video playback time as the single clock. Measure pin impact and loop length from accepted footage. Derive celebration elapsed time and score change from impact and the selected animation duration. Avoid a second free-running timer. Check stalls, seeks, tab changes and loop boundaries.

Review muted inline autoplay, blocked playback, reduced motion, loading failures and mobile decoding cost. Keep the alley navigable with a still image when video is unavailable.

## Later club functionality

Build the destination features in the table after the homepage, including shareable results. MVP uses standard bowling and final game scores. Live frame scoring and novelty modes are out of scope. Rating and handicap formulas, schema, authentication and final destination designs remain open. Supabase/PostgreSQL, Vercel deployment and Vitest for appropriate unit tests are planned. No persistence or authentication is implemented.

## Development workflow

- Installed baseline at review — Next.js App Router 16.5.3, React and React DOM 19.3.1, strict TypeScript 5.9.3, Tailwind CSS and its Turbopack loader 4.3.3, Motion 15.0.3, Lucide React 1.96.0 and ESLint 10.17.0. Check `package.json`, `package-lock.json` and `npm ls --depth=0` for changes. Read the relevant installed Next.js guides per `AGENTS.md` before coding.
- Keep assignments small. The owner reviews technical and creative decisions with ChatGPT assisting planning and direction. Codex inspects, implements, debugs and flags tradeoffs. Keep components reusable, presentation separate from business logic and dependencies minimal.
- Design mobile-first with desktop support. Check safe areas, changing viewport height, keyboard access and reduced motion. Favor simple convincing effects and manual visual review. Keep automated browser checks targeted.
- After implementation run `npm run lint` and `npx tsc --noEmit`. Use `npm run build` when relevant. Do not commit or push without explicit instruction.
