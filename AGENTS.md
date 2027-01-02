<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Big Bowler Brand (BBB)

Before substantial assignments, read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for approved decisions, verified implementation status, the roadmap, and development workflow.

## Permanent development principle

Real-world examples are regression fixtures, not application assumptions. Implement generalized behavior based on domain rules, structured data and explicit validation. Never hardcode player names, aliases, lane numbers, game counts, scoreboard layouts or attendance patterns from test fixtures into production logic.

## Product vision

BBB is a private bowling club application for recreational bowlers who meet approximately every Thursday or every other Thursday. The homepage is an interactive, realistic vintage neighborhood bowling alley that should feel like entering a video game environment, not a conventional website or administrative dashboard.

## Artistic direction

- Create a nostalgic, realistic, cozy club atmosphere with warm amber lighting, burgundy, cream, and natural wood materials, plus vintage CRT monitors and scoring equipment.
- Keep the experience immersive and cinematic with minimal conventional UI. Avoid generic dashboard styling, futuristic elements, and excessive neon.
- The approved homepage artwork is `public/images/environment/alley-reference.png`. Do not modify, regenerate, stretch, or overwrite it without permission.
- Bowling lanes, seating, and the ball return are environmental elements, not interactive destinations.

## Navigation

The five primary interactive objects are overhead monitors (scores, statistics, rankings, and historical results), scoring console (team creation, matchups, handicaps, and score entry), ball rack (player profiles and comparisons), trophy cabinet (records, achievements, and championship history), and bulletin board (upcoming events and announcements). Preserve these object roles when navigation is implemented.

## Environment and animation architecture

- Use a fixed-camera 2.5D environment, not real-time 3D rendering.
- The future scene may combine the approved background image, optional looping bowling video, independently animated CRT screens, perspective-correct screen overlays, synchronized strike graphics, interactive SVG hotspots, and cinematic camera pan/zoom transitions.
- Keep all visual layers in one scene coordinate system. Position overlays relative to the actual rendered artwork bounds, not the browser viewport, so image, video, SVG, and camera transforms remain aligned across viewport sizes.
- Store scene geometry and object placement in configuration files. Establish normalized coordinates from 0 to 1 on both axes.
- Keep environmental presentation separate from business logic and build reusable components without premature abstractions.
- Respect reduced-motion preferences and provide accessible navigation alternatives to visual hotspots.

## Technical stack and development constraints

- Use Next.js App Router, TypeScript, and Tailwind CSS v4.
- Use Motion for interactive transitions and Lucide React icons where appropriate.
- Supabase will be introduced later; Vercel is the planned deployment platform.
- Develop mobile-first, account for safe areas and mobile browser viewport behavior, and preserve artwork proportions.
- Avoid unnecessary dependencies. Do not introduce Three.js, WebGL, or another real-time 3D engine.
- Do not introduce authentication or database functionality yet.
- Keep the experience focused on entering the bowling alley; do not add conventional navigation chrome or unrelated UI.
