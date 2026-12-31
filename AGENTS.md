# AGENTS.md

## Stack & Language

- **Expo SDK 58**, **TypeScript (`strict: true`)**, **Expo Router**.
- **No `any`**. Use explicit types, generics, `unknown` with type narrowing, or discriminated unions instead.
- Before using any Expo, Expo Router, or React Native API, verify it against the **Expo SDK 58 documentation** (`https://docs.expo.dev/versions/v58.0.0/` and `https://docs.expo.dev/llms.txt`). Do not rely on unverified training memory.

## Runtime & Dependencies

- **Expo Go compatibility**: The app must run in **Expo Go on both iOS and Android**.
- **Ask first** before adding any library that requires custom native code, config plugins that alter native binaries, or a custom development build.
- Always install packages with `npx expo install <package>` so Expo resolves SDK 58-compatible versions.
- Do not create or hand-edit `ios/` or `android/` directories.

## Architecture & Layers

Organize application code into strict layers under `src/` (with `src/app/` reserved solely for thin Expo Router route and `_layout.tsx` files):

- `src/domain` — Pure business/domain logic and types. **No React, no React Native, no Expo imports.**
- `src/data` — Local persistence, storage adapters, and static/bundled content.
- `src/features` — Feature screens, view-models, and hooks composed from `domain`, `data`, and `ui`.
- `src/ui` — Reusable presentational UI components, design tokens, and styling primitives.

## Product & Privacy Constraints

- **Offline-first**: All core study sessions, Leitner scheduling, progress, streaks, and local reminders must work completely offline on-device.
- **No user backend, no login/authentication, no analytics/telemetry, and no secrets/API keys** in the repository or mobile runtime bundle.
- **Stateless draft-generation Worker exception**: An optional pasted-text Import screen may call an isolated, stateless Cloudflare Worker (`server/`) via a public `EXPO_PUBLIC_IMPORT_API_URL` endpoint to generate draft questions for local on-device user approval. Any LLM API key (`GEMINI_API_KEY`) must live exclusively in server-side Worker secrets (never in the repository, `app.json`, or `EXPO_PUBLIC_*` variables).

## Testing

- Test stack: **Jest (`jest-expo`)** and **React Native Testing Library (`@testing-library/react-native`)**.
- **Domain logic (`src/domain`) is test-driven (TDD)**: write or update unit tests first, then implement pure domain logic to make them pass.
- Keep test files outside `src/app/` (use `__tests__/` or colocated `*.test.ts(x)` / `*-test.ts(x)` inside `src/domain`, `src/data`, `src/features`, or `src/ui`).
- **Never delete, skip, or weaken a test just to make the suite pass.**

## Workflow & Quality Gates

- Keep changes **small and focused** on the requested task.
- **State assumptions** explicitly. **Ask** whenever a requirement is ambiguous or unclear rather than guessing.
- Before finishing **any** task, run all three checks and **report the real command output/results**:
  - `npm run typecheck`
  - `npm run lint`
  - `npm test`
