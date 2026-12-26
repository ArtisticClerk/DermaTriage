# DermaTriage

Privacy-first skincare triage and routine tracker. Three facial photos plus a five-question intake produce brand-neutral cosmetic observations, an AM/PM routine built from evidence-backed ingredients, an ingredient clash check, regional shopping links and a progress diary.

**DermaTriage does not diagnose.** When a user reports a red-flag symptom, or the photo step flags something that needs a doctor, product recommendations are paused and the user is directed to a dermatologist.

## Quick start

```bash
npm install
cp .env.example .env.local     # then add your ANTHROPIC_API_KEY
npm run dev                    # http://localhost:3000
```

No API key yet? Set `DERMATRIAGE_MOCK=1` in `.env.local` to get sample trait ratings (clearly labelled "Demo data" in the UI), or use "Skip photos and use my answers only" in the app.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests for the rules engine, clash table, vision sanitiser and request validation |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript |
| `npm run icons` | Regenerate PWA icons |

## How it fits together

```
Browser (React, Tailwind)                    Server (Next.js route handler)
┌──────────────────────────────┐             ┌────────────────────────────────────┐
│ 1 Safety check + 4 questions │             │ POST /api/analyze                  │
│ 2 Three photos               │  JSON over  │  validate consent, intake, images  │
│   resized to 1400px, EXIF    │ ──────────▶ │  Claude Messages API (vision)      │
│   stripped, consent ticked   │   HTTPS     │  sanitise to strict JSON contract  │
│ 3 Routine, clash checker,    │ ◀────────── │  rulesEngine.buildPlan(...)        │
│   product cards, diary       │             │  ANTHROPIC_API_KEY stays here      │
└──────────────────────────────┘             └────────────────────────────────────┘
```

| Path | Purpose |
| --- | --- |
| `src/app/api/analyze/route.ts` | The serverless endpoint. Only place the API key is read. |
| `src/lib/vision.ts` | System prompt, output schema (the JSON contract), request validation, output sanitiser |
| `src/lib/rulesEngine.ts` | Deterministic engine: triage, focus areas, actives, AM/PM routine, weekly night plan, product cards |
| `src/lib/clashes.ts` | Pairwise ingredient interaction table |
| `src/lib/catalog/*.json` | Brand-neutral formulation specs, one retailer file per region, teledermatology partners |
| `src/components/*` | The four tabs: Home, Check-in wizard, Routine (results), Diary |
| `src/lib/claude.ts` | The one call to the Claude API, shared by the app and the accuracy test |
| `tests/*` | Unit tests |
| `eval/*` | Accuracy test against the public SCIN dataset |

### The model observes; the rules decide

Claude is asked only to gate photo quality and rate five visible traits (`none`, `low`, `moderate`, `high`; `mild` is accepted as `low`). Its reply is constrained to a JSON schema (structured outputs), so it is always structured. Every ingredient, routine step and product comes from `rulesEngine.ts`, so the same input always gives the same plan and each recommendation traces to a rule.

The photo step runs in two stages. The medical check looks for 12 visible warning signs, and `src/lib/findings.ts` decides whether each one means see a doctor this week, see a doctor and pause products, or just mention it. The cosmetic stage then rates six areas of the face.

### Regulatory guardrails (SaMD avoidance)

1. The system prompt forbids naming conditions, recommending treatments, or commenting on anything but the skin surface.
2. `sanitizeVision` checks the model's free text against a diagnostic vocabulary. If any term appears, the text is replaced by a sentence generated from the trait ratings, so a diagnosis cannot reach the user even if the model ignores the prompt.
3. Red flags reported in the safety check end the flow before photos are requested: no photos are sent, and the plan contains no actives, routine or products.
4. A photo-level escalation flag has the same effect.
5. Retinoids and leave-on salicylic acid are never suggested when the user reports pregnancy, breastfeeding or trying to conceive. No new actives are suggested alongside a prescription treatment.

These guardrails reduce risk; they are not a regulatory opinion. Get legal review of the copy and claims for each market before a public launch.

### Privacy

- Photos are sent only after an explicit consent tick, and only to `/api/analyze`.
- Photos are re-encoded in the browser first, which downsizes them and removes EXIF data (location, device).
- The server holds photos in memory for the request only. Nothing is written to disk and request bodies are never logged. Responses are `no-store`.
- The browser discards photos as soon as a result exists. The diary stores trait ratings and notes, never images, in `localStorage`.
- "Delete these photos" during a check-in and "Delete all my data" on Home.
- No analytics or ad scripts. The service worker never touches `/api/*`.

Photos do pass through Anthropic's API. Review Anthropic's current data-retention terms for your account and reflect them in your privacy policy.

## Deploy (Vercel)

1. Push this repository to GitHub and import it at vercel.com/new. The framework is detected as Next.js.
2. In Project > Settings > Environment Variables add `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`).
3. Deploy. The URL is installable as a PWA: "Add to Home Screen" on iOS Safari, "Install app" on Android Chrome and desktop.

Netlify also works with its Next.js runtime; set the same environment variables.

**Never** put the key in client code or commit it. `.env*` is git-ignored except `.env.example`.

Before a public launch, put a real rate limiter in front of `/api/analyze` (Vercel Firewall, Upstash, or similar). The built-in limiter is per-instance and best-effort, and each scan costs API credit.

## Android APK (optional)

The APK is a thin Capacitor shell that loads your deployed site, so the API key stays on the server.

```bash
export CAP_SERVER_URL=https://your-app.vercel.app
npx cap add android          # first time only; creates android/
npx cap sync android
npx cap open android         # Android Studio: Build > Build APK(s)
# or from the command line:
cd android && ./gradlew assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
```

Requires Android Studio (its bundled JDK is fine). To let the photo picker open the camera inside the WebView, add `<uses-permission android:name="android.permission.CAMERA" />` to `android/app/src/main/AndroidManifest.xml`. For a Play Store build, create a signing key and use `./gradlew bundleRelease`.

## Accuracy test

Checks the photo step against [SCIN](https://github.com/google-research-datasets/scin), a public dataset of skin photos with dermatologist labels. It uses the same prompt, model and output filter as the app.

On Windows, double-click `run-accuracy-test.cmd`. Elsewhere:

```bash
npm run test:accuracy                               # 20 cases, stops at $1
npm run test:accuracy -- --cases 205 --max-usd 10   # every usable case
npm run test:accuracy -- --repeat 5                 # also re-reads 10 cases five times
npm run test:accuracy -- --plan                     # shows the sample, spends nothing
```

It reads `ANTHROPIC_API_KEY` from `.env.local`, downloads photos to `eval/data`, and writes `eval/results/scorecard.html` and `cases.csv`. Both folders are git-ignored. Finished cases are saved, so running it again continues without paying twice.

- `eval/referral-key.csv` decides which conditions count as `refer`, `cosmetic` or `unsure`. **It is a draft and needs a dermatologist's review.** Editing it re-scores finished cases for free.
- With the draft key SCIN has 205 usable face, head and neck cases: 197 refer (14 on dark skin) and 8 cosmetic. That is enough to measure missed referrals, but not false alarms or differences on dark skin.
- SCIN photos are close-ups, so the test tells Claude not to reject them for missing views. The three-photo check-in itself is not tested.
- The photos show medical conditions and some are graphic. SCIN's licence forbids trying to identify anyone in them.

## Languages

English and Arabic, switched from the header and remembered on the device. A first visit follows the browser's language.

- `src/lib/ar.ts` holds all Arabic text, keyed by the English. **It is a draft: have a native speaker and a dermatologist review it.** A test fails if any interface text is missing.
- Claude writes its photo notes in the language chosen at check-in. If the user switches later, those notes are hidden and the summary is rebuilt from the ratings.
- The filter that blocks condition names covers both languages (`containsDiagnosis` in `src/lib/vision.ts`).

## Customising

- **Retailers and affiliate tags:** `src/lib/catalog/<region>.json`. `searchUrl` is the retailer's search template and `affiliateParam` is appended to every link. The search URL patterns were written from each retailer's public site structure and should be clicked through once before launch.
- **Teledermatology partners:** add `{ "name", "url", "note" }` entries to `dermPartners.json`; they appear at the top of the "See a dermatologist" sheet. Until then the sheet offers a local map search.
- **Ingredient rules:** `ACTIVES` and `CANDIDATES` in `rulesEngine.ts`, and `RULES` in `clashes.ts`. Have a dermatologist review these tables before launch.

## Not built yet

- Payments or subscription gating for the diary and clash checker
- Accounts or cross-device sync (the diary is per-browser by design)
- Languages other than English and Arabic

---

DermaTriage provides cosmetic skincare information. It is not a medical device and does not replace advice from a licensed dermatologist.
