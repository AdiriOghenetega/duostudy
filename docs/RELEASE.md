# DuoStudy Release Guide

## 1. Pre-Release Quality Gates

Run all four checks locally from a clean working tree before creating any build:

```bash
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

All checks must pass with zero errors.

---

## 2. App Identity & Placeholder Icons (`app.json`)

Current identifiers configured in `app.json`:

- **App Name**: `DuoStudy`
- **Slug / URL Scheme**: `duostudy`
- **iOS Bundle Identifier**: `com.duostudy.app`
- **Android Package Name**: `com.duostudy.app`
- **Version**: `1.0.0` (build numbers auto-increment remotely via EAS `"appVersionSource": "remote"`)

### Replacing Placeholder Icon & Splash Assets Before Store Launch

Swap the placeholder PNGs at the exact paths below while keeping the same filenames:

| Asset Path | Purpose | Required Specs |
| --- | --- | --- |
| `assets/images/icon.png` | Universal & iOS App Store icon | `1024×1024` PNG, **no alpha/transparency** (opaque background required by App Store Connect) |
| `assets/images/android-icon-foreground.png` | Android adaptive icon foreground | `1024×1024` PNG (keep artwork inside the centered `66%` safe circle) |
| `assets/images/android-icon-background.png` | Android adaptive icon background | `1024×1024` PNG (or solid brand color `#1D4ED8` in `app.json`) |
| `assets/images/android-icon-monochrome.png` | Android 13+ themed monochrome icon | `1024×1024` single-color silhouette on transparent background |
| `assets/images/splash-icon.png` | Launch splash logo | Square PNG (e.g. `512×512`) centered over `#1D4ED8` |
| `assets/images/favicon.png` | Web favicon | `48×48` PNG |

---

## 3. One-Time EAS CLI Setup

```bash
npm install -g eas-cli
eas login
eas init
```

`eas init` links the repository to your Expo account and writes `expo.extra.eas.projectId` into `app.json`. Commit the updated `app.json` afterwards.

> **Push Notifications Note**: DuoStudy uses **local device notifications only** (`expo-notifications` with no remote push server). `eas.json` sets `"promptToConfigurePushNotifications": false` so EAS CLI does not prompt for APNs or FCM push credentials.

---

## 4. Android Preview Build (Installable `.apk`)

The `preview` profile in `eas.json` builds a standalone self-contained `.apk` (`"android": { "buildType": "apk" }`, `"distribution": "internal"`) that can be installed directly onto physical Android phones or emulators without Google Play.

```bash
eas build --platform android --profile preview
```

### Installing & Smoke-Testing the APK
1. Open the EAS build URL or scan the terminal QR code on an Android phone (or download the `.apk` and run `adb install path/to/build.apk`).
2. Complete 1 MCQ and 1 Open question (verify keyboard dictation + checklist self-grading).
3. Force-close and reopen the app to verify SQLite progress and streak persistence.
4. Enable **Local Reminders** in **Settings**, verify the **Daily Study Reminders** notification channel is created in Android **App Info -> Notifications**, and test the native Android time picker dialog.

---

## 5. iOS Production Build (TestFlight & App Store)

Requires an active **Apple Developer Program** membership.

### Build the Signed `.ipa`

```bash
eas build --platform ios --profile production
```

EAS CLI manages your Apple Distribution Certificate and App Store Provisioning Profile for `com.duostudy.app`. `app.json` already sets `ITSAppUsesNonExemptEncryption: false` so TestFlight builds skip manual export-compliance holds.

### Submit to TestFlight / App Store Connect

```bash
eas submit --platform ios --profile production
```

*(Alternatively, run `npx testflight` to build and upload to TestFlight in one workflow.)*

### App Store Connect Privacy Questionnaire
Because DuoStudy is **100% offline-first** with no backend, no user accounts, no analytics/telemetry, and no third-party ad/tracking SDKs:
- **Data Collection**: Select **"No, we do not collect data from this app."**
- **Tracking (`NSUserTrackingUsageDescription`)**: Not used.

---

## 6. Safe Content & Schema Updates in Future Releases

- **Updating `assets/data/questions.json`**:
  - Keep existing `id` values (`mcq-001`, `open-001`, etc.) immutable when editing prompts, options, hints, or explanations so user Leitner boxes and due dates carry over seamlessly.
  - Give brand-new questions unused IDs.
  - Removed question IDs are automatically ignored by `selectSessionQuestions` and `getDailyGoalStatus`.
  - Always run `npm test` after editing `assets/data/questions.json` to execute `validateQuestionBank` against the bundled JSON.
- **Storage Schema Changes**:
  - If the persisted shape in `src/data/study-repository.ts` ever changes incompatibly, increment `STORAGE_SCHEMA_VERSION` and add a forward migration step in `ensureSchemaVersion` before releasing.

---

## 7. Optional Stateless Import Worker (`server/`) & Curriculum Draft Batches

### Deploying the Pasted-Text Draft Worker (`server/`)
1. Store your Gemini API key exclusively as a Cloudflare Worker secret (never in `app.json` or `.env` committed to git):
   ```bash
   npx wrangler secret put GEMINI_API_KEY --config server/wrangler.toml
   npx wrangler deploy --config server/wrangler.toml
   ```
2. Provide the public Worker base URL at build/dev time via `EXPO_PUBLIC_IMPORT_API_URL` (e.g. `https://duostudy-import.<account>.workers.dev`). All core study features continue working offline when unset or disconnected.

### Validating & Promoting Staged Topic Batches (`content/drafts/`)
1. Validate all 20-question topic draft batches (schema, `https://` `sourceUrl`, and cross-bank duplicate checks):
   ```bash
   npm run validate:drafts
   ```
2. After reviewing a batch file and setting `"status": "approved"` (with zero `"unverified"` URLs), promote it into `assets/data/questions.json`:
   ```bash
   npm run promote:batch -- content/drafts/01-fundamentals.json
   ```
