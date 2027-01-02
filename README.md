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

## Scoreboard photos (08F)

Manual entry remains available without OpenAI. For extraction, use the existing Supabase setup and a verified BBB member on an active night.

1. As the BBB owner, review and run [005_scoreboard_aliases.sql](db/bbb/migrations/005_scoreboard_aliases.sql) once after 004 in the Supabase SQL editor. Run [verify-aliases.sql](db/bbb/verify-aliases.sql) separately. Expect three passing roles. Do not rerun older migrations or grant browser access.
2. Set `OPENAI_API_KEY` in ignored `.env.local` or the host's secret settings and restart. Keep it server-only. `BBB_OPENAI_MODEL` defaults to [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Overrides must accept [images](https://developers.openai.com/api/docs/guides/images-vision) and [strict structured output](https://developers.openai.com/api/docs/guides/structured-outputs) through the Responses API.
3. Competition → active night → Upload Scoreboard Photos. Preview and remove images locally. **Extract scores sends the selected images and locked roster display names to OpenAI and can incur charges.** Use only with club permission. BBB keeps photos in memory, requests `store: false` and does not save them to the database or disk. Provider retention rules still apply. Allow a 60-second provider timeout plus processing time on the host.
4. Recognized photos open stacked score review directly. Resolve any uncertain matches or conflicting scores when prompted. Check Remember alias and confirm to store a club-wide mapping before saving scores. Inspect every game before Submit Results. After confirmation this publishes the whole night and closes it permanently. Apply [migration 006](db/bbb/README.md#006--atomic-results) first.

Choose up to eight JPEG, PNG, WebP or browser-decodable HEIC/HEIF photos at once, up to 20 MB each before conversion. The browser normalizes orientation and adaptively compresses photos starting at a maximum long edge of 2304 pixels. Extract scores sends one request per photo, each under 4.1 MB including base64. Each can incur a separate charge. Retry in the same picker to reuse successful observations. Add more photos from review. Extracted zeroes appear as Did not bowl. Tap the status to enter a real score, including a genuine zero. Blank inputs must be completed or marked absent. Twelve single-photo attempts per verified account per ten minutes per server process. Use provider spend controls and a shared limiter before scaling to multiple instances.

Keep private fixtures under ignored `data/source/scoreboards/`. Run `node scripts/verify-photos.mjs` for synthetic checks or append `--local-images` to decode pic1.jpg and pic2.jpg locally. Both modes mock provider calls. Run `node scripts/verify-paginated.mjs` with the ignored paginated.json and three-games.json matrices in that directory for both real-night regressions, without a provider. A paid accuracy test requires owner approval, configured credentials and the corresponding locked roster. Check the extracted grid against the originals before saving anything.
