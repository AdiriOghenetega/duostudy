# System Design Learning App — Version 1 Plan

## 1. Scope & Assumptions

Version 1 is an offline-first mobile app (Expo SDK 58, TypeScript `strict: true`, Expo Router) that runs in **Expo Go on iOS and Android** with no backend, login, analytics, app blocking, or secrets.

### Explicit Assumptions
- **Bundled content**: `assets/data/questions.json` (currently v1: 114 `mcq` + 21 `open` = 135 questions, with optional `module` integer `1..60` on curriculum-mapped items) is bundled statically and validated at startup.
- **Voice input**: Handled natively by the OS keyboard dictation button inside a standard React Native multiline `TextInput` (no audio/speech SDK or microphone permission needed).
- **Open-question pass rule**: Self-graded against the question's `checklist`; ticking **>= 70%** of checklist items (`checkedCount / checklist.length >= 0.7`) counts as a pass.
- **Daily goal & streak rule**: Each unique question counts toward today's goal once **passed** in a session (either on first try or after an in-session retry). The daily streak increments when today's passed count reaches `effectiveDailyGoal = Math.min(dailyGoal, activeQuestionCount)` (when `activeQuestionCount > 0`).
- **Leitner retry rule**: Answering wrong on the first attempt in a session sets the question to **Box 0 (`dueDate = today`)** and re-queues it at the end of the active session until passed (or the user exits). Passing an in-session retry clears it from the session and counts toward today's goal, while leaving `box = 0` (`dueDate = today`) so `"Review Failed"` can reinforce it later; passing on the first attempt of a subsequent session advances its box (`1, 3, 7, 14, 30` days).
- **Dependencies to add (in later implementation tasks via `npx expo install`)**: `expo-sqlite` (for `expo-sqlite/kv-store`), `expo-notifications` (local notifications only), and `@react-native-community/datetimepicker` (native iOS/Android time pickers). All three are bundled in Expo Go for SDK 58; no custom native build is required.

---

## 2. Folder Structure

Starter template demo files (`explore.tsx`, `app-tabs*`, `animated-icon*`, `web-badge.tsx`) are removed during UI implementation so `src/` strictly follows `AGENTS.md`:

```text
assets/
  data/
    questions.json              # Bundled v1 question bank
docs/
  PLAN.md                       # Canonical in-repo copy of this plan
  PROMPTS.md                    # Staged build prompts
src/
  app/                          # Thin Expo Router route files ONLY
    _layout.tsx                 # Root providers, theme, notification tap observer, Stack
    index.tsx                   # -> HomeScreen
    session.tsx                 # -> SessionScreen (?mode=daily | ?mode=failed)
    summary.tsx                 # -> SummaryScreen
    settings.tsx                # -> SettingsScreen
  domain/                       # Pure TypeScript business logic (NO React / RN / Expo)
    types.ts                    # Domain models, Clock, repository & scheduler ports
    clock.ts                    # Local-date utilities (YYYY-MM-DD) & system Clock
    validator.ts                # Runtime validator & type narrowing for questions.json
    leitner.ts                  # Leitner box intervals [1, 3, 7, 14, 30] & grading transitions
    session-selector.ts         # Due failures -> due reviews -> new items, topic mixing
    streak.ts                   # Daily goal progress & streak state transitions
    reminders.ts                # Pure local-reminder schedule planner
    __tests__/                  # TDD unit tests for all pure domain modules
      validator.test.ts
      leitner.test.ts
      session-selector.test.ts
      streak.test.ts
      reminders.test.ts
  data/                         # Persistence, bundled content, OS notification adapter
    question-bank.ts            # Loads & validates assets/data/questions.json
    study-repository.ts         # expo-sqlite/kv-store implementation + schema migration
    notification-scheduler.ts   # expo-notifications local scheduling adapter
    __tests__/
      study-repository.test.ts
      notification-scheduler.test.ts
  features/                     # Screens, view-models, and hooks
    study/
      study-context.tsx         # App-level study state & repository/clock wiring
      use-quiz-session.ts       # Active session queue, retry loop, answer grading
      home-screen.tsx
      session-screen.tsx
      summary-screen.tsx
      components/
        mcq-card.tsx
        open-question-card.tsx
        explanation-panel.tsx   # Result banner, explanation, collapsible "Read more"
      __tests__/
        mcq-flow.test.tsx
        open-flow.test.tsx
        session-retry.test.tsx
    settings/
      settings-screen.tsx
      __tests__/
        settings-screen.test.tsx
  ui/                           # Reusable presentational primitives & design tokens
    tokens.ts                   # Colors (light/dark), spacing, typography, radii
    screen-container.tsx        # SafeAreaView + optional KeyboardAvoidingView/ScrollView
    button.tsx
    card.tsx
    progress-bar.tsx
    checkbox-row.tsx
__tests__/
  smoke-test.tsx                # Existing project smoke test
```

---

## 3. Data Types (`src/domain/types.ts`)

All types are strict TypeScript with discriminated unions and zero `any`:

```ts
export type QuestionId = string;
export type TopicId = string;
export type Difficulty = 1 | 2 | 3;

/** Local calendar date in 'YYYY-MM-DD' using device local timezone. */
export type LocalDateString = `${number}-${number}-${number}`;

/** 24-hour local wall-clock time 'HH:mm' (00:00 - 23:59). */
export type TimeOfDay = `${number}:${number}`;

export interface BaseQuestion {
  readonly id: QuestionId;
  readonly topic: TopicId;
  readonly module?: number;            // optional integer, 1 <= module <= 60
  readonly difficulty: Difficulty;
  readonly prompt: string;
  readonly hint: string;
  readonly explanation: string;
  readonly sourceUrl?: string;
}

export interface McqQuestion extends BaseQuestion {
  readonly type: 'mcq';
  readonly options: readonly string[]; // length >= 2
  readonly answerIndex: number;        // integer, 0 <= answerIndex < options.length
}

export interface OpenQuestion extends BaseQuestion {
  readonly type: 'open';
  readonly checklist: readonly string[]; // length >= 1
}

export type Question = McqQuestion | OpenQuestion;

export interface QuestionBank {
  readonly version: number;
  readonly questions: readonly Question[];
}

/** Box 0 = failed / due today; Boxes 1..5 = 1, 3, 7, 14, 30 day intervals. */
export type LeitnerBox = 0 | 1 | 2 | 3 | 4 | 5;

export interface QuestionProgress {
  readonly questionId: QuestionId;
  readonly box: LeitnerBox;
  readonly dueDate: LocalDateString;
  readonly lastReviewedDate: LocalDateString;
  readonly attempts: number;
  readonly failures: number;
  readonly lastOpenAnswer?: string;
}

export interface DailyStreakState {
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly lastGoalMetDate: LocalDateString | null;
  readonly todayDate: LocalDateString;
  readonly passedTodayIds: readonly QuestionId[];
}

export interface ReminderSettings {
  readonly enabled: boolean;
  readonly dailyTime: TimeOfDay; // default '09:00'
  readonly nudgeTime: TimeOfDay; // default '20:00'
}

export interface UserSettings {
  readonly dailyGoal: number;                  // integer 1..50, default 5
  readonly selectedTopics: readonly TopicId[]; // empty array = all topics enabled
  readonly reminders: ReminderSettings;
}

export type SessionMode = 'daily' | 'failed';

export interface SessionSummary {
  readonly mode: SessionMode;
  readonly totalQuestions: number;
  readonly passedFirstTryCount: number;
  readonly retriedCount: number;
  readonly completedCount: number;
  readonly goalMetToday: boolean;
  readonly currentStreak: number;
}

/** Injected clock port so domain logic and tests control date/time deterministically. */
export interface Clock {
  now(): Date;
  today(): LocalDateString;
}

/** Storage port implemented by src/data/study-repository.ts. */
export interface StudyRepository {
  loadState(): Promise<PersistedStudyState>;
  saveProgress(progress: Readonly<Record<QuestionId, QuestionProgress>>): Promise<void>;
  saveStreak(streak: DailyStreakState): Promise<void>;
  saveSettings(settings: UserSettings): Promise<void>;
  resetProgress(): Promise<void>;
}

export interface PersistedStudyState {
  readonly schemaVersion: 1;
  readonly progressById: Readonly<Record<QuestionId, QuestionProgress>>;
  readonly streak: DailyStreakState;
  readonly settings: UserSettings;
}
```

---

## 4. Screens

1. **Home (`src/features/study/home-screen.tsx`)**
   - Displays today's goal progress (`passedToday / effectiveDailyGoal` + progress bar) and current/best streak.
   - Primary CTA: **Start Session** (starts `'daily'` session targeting remaining daily goal, or a standard practice set of `min(dailyGoal, activeBankCount)` once today's goal is already met).
   - Secondary CTA: **Review Failed (`count`)** (starts `'failed'` session with `box === 0` items; disabled with clear copy when count is `0`).
   - Header action to open **Settings**.
   - Handles loading state, empty topic-filter state (with quick link to Settings), and malformed `questions.json` error banner.

2. **Session (`src/features/study/session-screen.tsx`)**
   - Header with session progress (`completed / total`), topic & difficulty label, and close button (confirms before discarding an active mid-question draft).
   - **MCQ flow**: Question prompt -> optional **Show hint** toggle -> single-select option cards -> **Submit** -> pass/fail state, correct option highlight, `explanation`, collapsible **Read more** panel (key trade-off recap + `sourceUrl` if present) -> **Next**.
   - **Open flow**: Question prompt -> optional **Show hint** toggle -> multiline `TextInput` (supports OS keyboard dictation, keyboard-avoiding scroll layout) -> **Save & Show Checklist** -> displays saved user answer alongside interactive checklist checkboxes -> **Complete Self-Grade** (`>= 70%` checked = pass, `< 70%` = fail) -> pass/fail banner, `explanation`, collapsible **Read more** panel -> **Next**.
   - **Retry behavior**: Any failed item is recorded as `box = 0, dueDate = today` immediately and appended to the end of the in-memory session queue so the learner retries it before reaching Summary.

3. **Summary (`src/features/study/summary-screen.tsx`)**
   - Shows completed count, first-try accuracy, retries cleared, updated daily goal status, and current streak.
   - Actions: **Back to Home** (primary) and **Practice More** (secondary).

4. **Settings (`src/features/settings/settings-screen.tsx`)**
   - **Daily Goal**: Stepper/selector constrained to `1..50` (default `5`).
   - **Topic Filter**: Multi-select chips for all topics present in `questions.json` (`All topics` toggle + individual topics).
   - **Local Reminders**: Enable switch, daily reminder time selector (`HH:mm`), later nudge time selector (`HH:mm`), and clear non-blocking status banner + instruction to enable notifications in OS Settings if permission is denied.
   - **Reset Progress**: Destructive button guarded by a confirmation alert; clears `progressById` and `streak` while keeping user settings (and re-syncs reminders).

All screens support light/dark themes, safe areas, minimum 44x44pt touch targets, and explicit `accessibilityRole` / `accessibilityLabel` / `accessibilityState` props.

---

## 5. Navigation (`src/app/`)

Single native `Stack` navigator via Expo Router:

| Route file | URL | Purpose | Navigation rule |
| --- | --- | --- | --- |
| `src/app/_layout.tsx` | — | Root providers (`StudyProvider`, `ThemeProvider`), notification tap listener, `<Stack />` | Tapping a reminder routes to `/` |
| `src/app/index.tsx` | `/` | `HomeScreen` | Root route |
| `src/app/session.tsx` | `/session?mode=daily\|failed` | `SessionScreen` | Pushed from Home (`router.push`); guarded with `usePreventRemove` when an unsaved open draft exists |
| `src/app/summary.tsx` | `/summary` | `SummaryScreen` | Reached via `router.replace('/summary')` on session completion so hardware/gesture back returns to `/` |
| `src/app/settings.tsx` | `/settings` | `SettingsScreen` | Pushed from Home (`router.push('/settings')`) |

---

## 6. Storage & Local Reminders (`src/data/`)

### Storage (`expo-sqlite/kv-store`)
- Uses `Storage` from `expo-sqlite/kv-store` behind `StudyRepository`.
- **Keys**:
  - `duostudy.v1.meta` -> `{ "schemaVersion": 1 }`
  - `duostudy.v1.progress` -> `Record<QuestionId, QuestionProgress>`
  - `duostudy.v1.streak` -> `DailyStreakState`
  - `duostudy.v1.settings` -> `UserSettings`
  - `duostudy.v1.drafts` -> `Record<QuestionId, string>` (in-progress open-question answers before pass completion)
- **Content-update safety**: Progress is keyed by stable string `QuestionId` (`mcq-001`, `open-001`, etc.), never by array index. When `questions.json` is updated in future versions:
  - New questions have no entry yet and naturally enter the `"new"` pool.
  - Edited questions keep their existing Leitner box and due date.
  - Removed question IDs in persisted progress/today-passed sets are ignored when computing active queues.
- **Migration & corruption safety**: On load, `migrateIfNeeded()` inspects `schemaVersion` (defaulting fresh installs to v1). Malformed JSON in any key falls back to safe default state for that key instead of crashing startup.

### Local Reminders (`expo-notifications`)
- Local notifications only (no push token registration, no remote server, works in Expo Go on iOS and Android).
- Creates Android notification channel `study-reminders` (`AndroidImportance.DEFAULT`) before requesting permissions (required on Android 13+). Treats iOS `granted` and `PROVISIONAL` as authorized.
- **Two-tier scheduling strategy (no background tasks needed)**:
  1. **Primary daily reminder**: Scheduled as one repeating `SchedulableTriggerInputTypes.DAILY` trigger at `dailyTime`.
  2. **Same-day cancellable nudge**: Because cancelling a repeating `DAILY` trigger would permanently stop future days if the user does not reopen the app tomorrow, the later nudge is scheduled as a rolling **14-day window of one-off `SchedulableTriggerInputTypes.DATE` triggers** at `nudgeTime` (15 total scheduled notifications, well below the iOS 64-notification limit).
  3. **Re-sync points**: Reminder schedule is reconciled on app launch, when daily goal is met (immediately cancelling today's `DATE` nudge), when reminder settings change, and on progress reset.

---

## 7. Test Plan

Every task must pass `npm run typecheck`, `npm run lint`, and `npm test` without deleting or weakening tests.

1. **Domain Unit Tests (`src/domain/__tests__/`, strict TDD — write failing tests first)**
   - **Validator**: Accepts bundled `assets/data/questions.json` (including questions with and without `module`); preserves optional `module` (`1..60`) and rejects non-integer or out-of-range `module` (`< 1` or `> 60`); rejects duplicate IDs, `answerIndex < 0` or `>= options.length` or non-integer, MCQ with `< 2` options, Open with empty `checklist`, empty prompt/hint/explanation, and invalid `type` / `difficulty`.
   - **Leitner scheduler**: Verifies intervals `1 -> 3 -> 7 -> 14 -> 30 -> 30` days on first-try pass; failure resets to `box = 0, dueDate = today`; in-session retry pass marks session item complete while keeping `box = 0, dueDate = today`.
   - **Session selector**: Orders due failures (`box === 0`) -> due reviews (`box >= 1, dueDate <= today`) -> unseen questions; interleaves topics; respects topic filter and `'failed'` mode; handles empty bank (`[]`) and `dailyGoal > bank.length` (no duplicate IDs).
   - **Daily goal & streak (injected `Clock`)**: Covers local midnight rollover (`23:59` -> `00:01` local time), consecutive-day increments, idempotency once today's goal is already met, missed-day streak reset (`bestStreak` preserved), empty bank, and `dailyGoal > activeQuestionCount`.
   - **Reminder planner (injected `Clock`)**: Generates daily trigger + rolling nudge dates; omits today's nudge when goal is met or `now >= todayNudgeTime`; returns empty plan when disabled or permission denied; handles `nudgeTime <= dailyTime` validation.

2. **Data & Adapter Tests (`src/data/__tests__/`)**
   - `StudyRepository` with mocked/in-memory KV store: schema v1 bootstrap, round-trip persistence, survival across added/removed question IDs, corrupt JSON fallback, and `resetProgress()`.
   - `NotificationScheduler` with mocked `expo-notifications`: channel setup, denied permission handling, cancellation and rescheduling calls when goal transitions from unmet to met.

3. **Feature & Component Tests (`src/features/**/__tests__/`, `@testing-library/react-native` v14)**
   - **MCQ card & session**: Render prompt, reveal hint, select wrong vs right option, verify explanation and `"Read more"` disclosure.
   - **Open card & self-grading**: Enter/dictate text, save answer, reveal checklist, verify `< 70%` (e.g., 3/5) fails and `>= 70%` (e.g., 4/5) passes, verify explanation and `"Read more"`.
   - **Session retry loop**: Fail a question, verify it returns at the end of the session, pass on retry, and transition to Summary with updated goal/streak.
   - **Settings**: Update daily goal (`1..50`), filter topics, display denied-permission state, and confirm destructive reset.

4. **Manual Device Verification (Expo Go on physical iPhone & Android)**
   - Native keyboard dictation into Open question input and keyboard avoidance on smaller screens.
   - Notification permission flow, scheduled banner delivery, and nudge suppression after meeting daily goal.
   - Dark mode contrast, safe-area insets, and VoiceOver / TalkBack navigation order.

---

## 8. Key Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **UTC vs local midnight bug** (`toISOString()` uses UTC) | Streak breaks or advances at the wrong hour outside UTC | Format `YYYY-MM-DD` strictly from `Date.getFullYear()`, `getMonth() + 1`, `getDate()` inside `Clock`; test non-UTC midnight transitions. |
| **Cancelling a repeating nudge kills future days** | If user meets goal today and skips opening app tomorrow, tomorrow's nudge never fires | Use repeating `DAILY` for primary reminder and a rolling 14-day window of one-off `DATE` triggers for the nudge (15 notifications < iOS 64 limit). If unopened for >14 days, primary daily reminder continues firing. |
| **Android 12–14+ exact alarm restrictions & Android 13+ channels** | Crashes if requesting exact alarms without manifest permission, or silent prompt failure without a channel | Create notification channel before `requestPermissionsAsync`; use default `bestEffort` delivery instead of `SCHEDULE_EXACT_ALARM`. |
| **Expo Go SDK 58 limitations** | Remote push APIs on Android Expo Go and `SQLCipher` are unsupported | Never call `getExpoPushTokenAsync` or enable `useSQLCipher`; restrict usage to local `expo-notifications` triggers and `expo-sqlite/kv-store`. |
| **Soft keyboard / dictation UI covers Open question controls** | User cannot tap "Save & Show Checklist" while typing/dictating | Wrap Open card in `KeyboardAvoidingView` (`padding` on iOS, native resize/`height` fallback on Android) + `ScrollView` with `keyboardShouldPersistTaps="handled"`. |
| **Progress loss on future `questions.json` updates** | Index shifts or removed questions break saved state | Key all progress by immutable `QuestionId`, store `schemaVersion: 1`, and filter out unknown IDs at read/selection time. |

---

## 9. Phase 2 Expansion: 18-Topic Curriculum Drafts & Stateless Pasted-Text Import

- **18 Canonical Topics (`CANONICAL_TOPICS`)**: `fundamentals`, `networking-and-dns`, `load-balancing`, `caching`, `cdn`, `databases`, `replication`, `partitioning`, `consistency-and-consensus`, `messaging`, `api-design`, `reliability`, `observability`, `security`, `search`, `storage`, `mobile-system-design`, and `case-studies`.
- **135-Question Baseline Migration**: All 135 existing IDs (`mcq-001`..`mcq-114`, `open-001`..`open-021`) and `module` numbers (`1..60`) remain immutable, with each question's previous granular `topic` slug preserved in optional `subtopic?: string`.
- **Staged Curriculum Drafts (`content/drafts/<nn>-<topic>.json`)**: Authored 20 questions per batch with required `https://` `sourceUrl`, explicit `sourceStatus: 'verified' | 'unverified'`, and duplicate/near-duplicate prompt checks (`npm run validate:drafts`). Draft batches remain in `content/drafts/` until explicitly approved (`npm run promote:batch`).
- **Stateless Pasted-Text Import (`server/` + `/import`)**: A zero-dependency Cloudflare Worker (`server/`) calls Google Gemini structured outputs using `env.GEMINI_API_KEY` (Worker secret only), enforcing input length caps (`80..12,000` chars), max `5` questions/request, and per-IP rate limiting. Returned drafts are validated on-device, staged in `duostudy.v1.import_drafts` until reviewed/edited/approved by the user, and saved to `duostudy.v1.custom_questions` for offline Leitner study.