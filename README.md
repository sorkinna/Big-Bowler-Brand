# Big Bowler Brand

Big Bowler Brand is a private bowling club experience set inside a nostalgic neighborhood bowling alley. The homepage uses the approved alley artwork as a fixed-camera 2.5D environment rather than a conventional website layout.

## Development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Run the available checks and production build:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

## Environment architecture

- `src/components/environment/EnvironmentScene.tsx` owns the safe-area-aware viewport frame and measures the rendered artwork plane.
- `src/components/environment/EnvironmentBackground.tsx` renders the approved background image.
- `src/config/environment.ts` stores artwork settings and the normalized `0..1` SVG scene coordinate system.
- Future video, CRT treatments, camera transforms, and interactive SVG layers should share the artwork plane so they remain registered to the image at every viewport size.

The approved image is `public/images/environment/alley-reference.png`. Its native dimensions are read from the loaded image, so the scene preserves its aspect ratio without requiring a guessed ratio in configuration.

## Historical Scoreboard

Use Node 24 for the verification scripts. Local development defaults to the private JSON export. See [BBB database setup](db/bbb/README.md) for the shared Supabase project, review-only migration, calendar confirmation and offline seed dry run. Keep the application private until the Scoreboard API is protected.
