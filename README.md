# DuoStudy

DuoStudy is an offline-first mobile system design learning app built with **Expo SDK 58**, **TypeScript (`strict: true`, no `any`)**, and **Expo Router**. It runs directly in **Expo Go on iOS and Android** with no accounts, no user backend, no analytics/telemetry, and no API keys in the repository or mobile bundle.

## Features

- **Multiple-Choice & Open Design Questions**:
  - **MCQ**: Single-select options with optional hints, immediate grading, explanations, and a collapsible **Read more** panel.
  - **Open Questions**: Multiline text entry (supporting native iOS/Android keyboard voice dictation), saved draft persistence, and self-grading against an explicit rubric checklist (**>= 70%** coverage passes).
- **Leitner Spaced Repetition & In-Session Retry**:
  - First-try passes advance along Leitner boxes (**1 -> 3 -> 7 -> 14 -> 30 days**).
  - Wrong answers reset to **Box 0** (due again the same day) and return at the end of the active session until cleared, remaining available under **Review failed** on Home.
- **Session Selection & Topic Mixing**:
  - Prioritizes due failures (`box === 0`), then due scheduled reviews (`box >= 1`), then unseen questions, interleaved across topics in round-robin order.
  - Filterable across 18 canonical system design topics in **Settings**.
- **Daily Goal, Local-Date Streak & Local Reminders**:
  - User-chosen daily goal (**1–50** questions/day) and streak tracking anchored to the device's local calendar date (`YYYY-MM-DD`).
  - Local-only reminders (`expo-notifications` + `@react-native-community/datetimepicker`): one repeating daily reminder plus a rolling 14-day window of evening nudges automatically cancelled for today once the daily goal is met, and topped up on launch and foreground resume.
- **Optional Pasted-Text Draft Import**:
  - Paste study notes on `/import` to generate candidate questions via an isolated, stateless Cloudflare Worker (`server/`) holding `GEMINI_API_KEY` solely in server-side Worker secrets. Drafts stay in an on-device **Pending Approval** queue until edited and approved into local SQLite.

---

## Architecture

Application code follows strict layering rules enforced by `AGENTS.md`:

```text
assets/
  data/questions.json         # Bundled question bank (validated at startup & in CI)
content/
  drafts/                     # Staged 20-question topic batches awaiting human approval
docs/
  PLAN.md                     # Architecture & data-model specification
  PROMPTS.md                  # Staged engineering workflow prompts
  RELEASE.md                  # EAS Build, APK/TestFlight & Worker deployment guide
scripts/
  validate-drafts.mjs         # CLI validator & duplicate checker for content/drafts/*.json
  promote-draft-batch.mjs     # Promotes an approved, verified draft batch into questions.json
server/                       # Stateless Cloudflare Worker for pasted-text draft generation
  wrangler.toml
  src/                        # POST /v1/generate-questions, Gemini schema, IP rate limiter
src/
  app/                        # Thin Expo Router route files ONLY (_layout, index, session, summary, settings, import)
  domain/                     # Pure TypeScript domain logic & ports (NO React / RN / Expo imports; TDD)
  data/                       # expo-sqlite/kv-store repository, bundled bank loader, notification & import adapters
  features/                   # Feature screens, context, and hooks (study/, settings/, import/)
  ui/                         # Light/dark tokens, SafeArea + KeyboardAvoiding container, accessible primitives
```

### On-Device Storage (`expo-sqlite/kv-store`)

All state is stored locally behind the `StudyRepository` port with schema versioning (`schemaVersion: 1`) and stable `QuestionId` keys so user progress survives future content edits and additions:

- `duostudy.v1.meta` — `{ "schemaVersion": 1 }`
- `duostudy.v1.progress` — `Record<QuestionId, QuestionProgress>` (Leitner box, due date, attempts, failures)
- `duostudy.v1.streak` — `DailyStreakState` (current/best streak, local `todayDate`, `passedTodayIds`)
- `duostudy.v1.settings` — `UserSettings` (daily goal `1..50`, `selectedTopics`, reminder times)
- `duostudy.v1.drafts` — In-progress open-question answer drafts
- `duostudy.v1.import_drafts` — Unapproved pasted-text candidate questions
- `duostudy.v1.custom_questions` — User-approved imported questions merged into offline study sessions

---

## Usage & Development

### Prerequisites

- Node.js 20+ (tested on Node 24)
- **Expo Go** installed on an iOS or Android device (or an iOS Simulator / Android Emulator)

### Install & Start

```bash
npm install
npm start
```

Scan the terminal QR code with the Camera app (iOS) or Expo Go (Android). Always install new Expo/React Native packages with `npx expo install <package>` so SDK 58-compatible versions are selected.

### Quality Gates

Run all verification scripts before finishing any change:

```bash
npm run typecheck        # TypeScript strict check (tsc --noEmit)
npm run lint             # ESLint flat config check (expo lint, forbids explicit `any`)
npm test                 # Jest (jest-expo) + React Native Testing Library suite
npm run validate:drafts  # Validates staged 20-question batches in content/drafts/
npx expo-doctor          # Expo SDK 58 configuration & dependency health check
```

For building an installable Android `.apk` (`preview` profile) or submitting an iOS production build (`production` profile), see [`docs/RELEASE.md`](docs/RELEASE.md).

---

## How to Grow the Question Bank

DuoStudy supports two complementary ways to expand questions without risking broken schemas, duplicate prompts, or lost user progress.

### 1. Authoring Curated 20-Question Topic Batches (`content/drafts/`)

Curated repo batches expand `assets/data/questions.json` topic by topic across the **18 canonical topic slugs**:

`fundamentals`, `networking-and-dns`, `load-balancing`, `caching`, `cdn`, `databases`, `replication`, `partitioning`, `consistency-and-consensus`, `messaging`, `api-design`, `reliability`, `observability`, `security`, `search`, `storage`, `mobile-system-design`, `case-studies`.

#### Workflow

1. **Create a draft batch file** at `content/drafts/<nn>-<topic>.json` (for example `content/drafts/01-fundamentals.json`) with `"status": "draft"` and **20 questions** matching the batch's canonical `topic`:
   ```json
   {
     "batchId": "02-networking-and-dns",
     "topic": "networking-and-dns",
     "status": "draft",
     "questions": [
       {
         "id": "net-mcq-001",
         "type": "mcq",
         "topic": "networking-and-dns",
         "subtopic": "dns-resolution",
         "difficulty": 2,
         "prompt": "...",
         "options": ["...", "...", "...", "..."],
         "answerIndex": 1,
         "hint": "...",
         "explanation": "...",
         "sourceUrl": "https://datatracker.ietf.org/doc/html/rfc1034",
         "sourceStatus": "verified",
         "sourceNote": "Verified in RFC 1034 Section 5."
       }
     ]
   }
   ```
2. **Verify every `sourceUrl`**:
   - Never invent or guess a URL. Open each `sourceUrl` and confirm the page directly supports the answer and explanation, then set `"sourceStatus": "verified"`.
   - If a URL cannot be opened or confirmed, mark `"sourceStatus": "unverified"` with an explanation in `"sourceNote"`.
3. **Run the draft validator**:
   ```bash
   npm run validate:drafts
   ```
   This checks the 20-question count, canonical topic match, required `https://` `sourceUrl`, MCQ `answerIndex` bounds / Open `checklist`, globally unique IDs, and near-duplicate prompt similarity against `assets/data/questions.json` and all other draft files.
4. **Approve & promote into `assets/data/questions.json`**:
   - Review the draft file and change `"status": "draft"` to `"status": "approved"` (resolving any `"unverified"` URLs first).
   - Run:
     ```bash
     npm run promote:batch -- content/drafts/02-networking-and-dns.json
     npm test
     ```
   - Promotion refuses any batch still marked `"draft"` or containing `"unverified"` items, strips draft-only fields (`sourceStatus`, `sourceNote`), and appends the verified questions to `assets/data/questions.json`.
   - **Baseline Preservation Rule**: Never delete or renumber existing question IDs in `assets/data/questions.json` (enforced by `src/domain/__tests__/question-bank-integrity.test.ts`).

### 2. Importing Pasted Study Notes On-Device (`server/` + `/import`)

To generate personal study questions from pasted notes or articles without embedding an API key in the mobile app:

1. **Deploy (or run locally) the stateless Cloudflare Worker in `server/`**:
   ```bash
   npx wrangler secret put GEMINI_API_KEY --config server/wrangler.toml
   npx wrangler deploy --config server/wrangler.toml
   ```
   *(For local development, put `GEMINI_API_KEY=...` inside gitignored `server/.dev.vars` and run `npx wrangler dev --config server/wrangler.toml`.)*
2. **Start the app with the public Worker URL**:
   ```bash
   EXPO_PUBLIC_IMPORT_API_URL=https://duostudy-import.<your-subdomain>.workers.dev npx expo start
   ```
3. **Generate, review, and approve on your phone**:
   - Tap **Import notes** on the Home screen, paste `80–12,000` characters of notes (plus an optional `https://` source URL and topic), and tap **Generate Drafts**.
   - Returned candidates are validated on-device, filtered against duplicate prompts, and held in **Pending Approval** (`duostudy.v1.import_drafts`).
   - Edit any prompt or explanation as needed and tap **Approve** to add the question to `duostudy.v1.custom_questions` for offline Leitner study sessions.
