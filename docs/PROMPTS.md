# Build prompts for Kilo Code

Run one prompt per new task. Don't move on until its checks pass on your phone, then commit.
Use **Plan** for prompts 1 and 6, and **Code** for the rest.

## Manual steps before you start
1. Install Node.js LTS, Git and VS Code with Kilo Code (already done if you use it).
2. Create a free account at expo.dev. Install **Expo Go** on your phone.
3. In a terminal: `npx create-expo-app@latest sysdesign --template default@sdk-58`
4. Open the `sysdesign` folder. Put `questions.json` in `assets/data/` and this file in `docs/`.
5. Run `git init` if the folder isn't a repository yet, then commit.
6. Run `npx expo start` and scan the QR code. If the phone can't connect, use `npx expo start --tunnel`.

## Prompt 0: project rules
```
Act as a senior mobile software engineer. Create AGENTS.md at the project root with these rules:
- Expo SDK 58, TypeScript strict, Expo Router. No `any`.
- Must run in Expo Go on iOS and Android. Ask before adding any library that needs a custom native build.
- Install packages with `npx expo install`. Check the SDK 58 docs before using an API.
- Layers: src/domain (pure logic, no React), src/data (storage, content), src/features (screens, hooks), src/ui.
- Offline first. No backend, login, analytics or secrets.
- Tests: Jest (jest-expo) and React Native Testing Library. Domain logic is test-driven.
- Before finishing any task run typecheck, lint and tests, and report the real results. Never delete or weaken a test to make it pass.
- Small focused changes. State assumptions. Ask when a requirement is unclear.
Then add `typecheck`, `lint` and `test` scripts, configure Jest, and add one passing smoke test. Don't build features.
```

## Prompt 1: plan (Plan mode)
```
Read AGENTS.md, docs/PROMPTS.md and assets/data/questions.json. Plan version 1 of a system design learning app:
multiple-choice and open questions, hints, explanations, retry of failed questions, a user-chosen daily goal,
streak, and local reminders. Open questions are self-graded against a checklist. Voice input is the keyboard's dictation.
No app blocking. Give the folder structure, data types, screens, navigation, storage and test plan in docs/PLAN.md.
Keep it minimal and list risks. Write no app code.
```

## Prompt 2: domain logic, tests first
```
Following docs/PLAN.md, write failing tests first, then implement src/domain:
- a validator for questions.json (unique ids, answerIndex in range, required fields per type)
- scheduling with Leitner boxes: a wrong answer returns later in the same session and is due again that day;
  correct answers move it to 1, 3, 7, 14 then 30 days
- session selection: due failures first, then new questions, mixed topics
- daily goal and streak using the device's local date; inject the clock so tests control it
Cover midnight, missed days, an empty bank and a goal larger than the bank. No UI yet.
```

## Prompt 3: storage and quiz screens
```
Implement src/data with expo-sqlite/kv-store behind a repository interface, with a schema version so progress
survives content updates. Build Home (today's progress, streak, Start, Review failed), Session and Summary.
MCQ: pick, submit, see the result and explanation, optional hint.
Open: type or dictate an answer, save it, reveal the checklist, tick what you covered; 70% or more counts as a pass.
A "Read more" panel is available after answering. Handle loading, empty and error states, safe areas,
dark mode, keyboard avoidance and accessibility labels. Add component tests for both question types and retry.
```

## Prompt 4: goal, topics and reminders
```
Add Settings: daily question goal (1-50), topic filter, reminder times, reset progress with confirmation.
Use expo-notifications for local notifications only: a daily reminder and a later nudge that is cancelled
for today once the goal is met. Handle denied permission. Test the scheduling decisions with the clock and
notification API mocked. Tell me what to verify by hand on a real iPhone and Android phone.
```

## Prompt 5: review and ship
```
Act as a sceptical senior reviewer. Check the app against docs/PLAN.md and AGENTS.md: bugs, date handling,
lost progress, untested paths, accessibility and crashes. List findings by severity, then fix the serious ones
with a regression test each. Run `npx expo-doctor`. Then add eas.json (Android preview profile building an APK,
iOS production profile), set app name, icon placeholders and bundle identifiers (ask me for them),
and write docs/RELEASE.md.
```

## Prompt 6: more questions and import (later)
```
Plan two things. (a) Grow the bank topic by topic, 20 questions per batch: fundamentals, networking and DNS,
load balancing, caching, CDN, databases, replication, partitioning, consistency and consensus, messaging,
API design, reliability, observability, security, search, storage, mobile system design and case studies.
Each question needs a source URL, must pass the validator, avoid duplicates, and stays in a draft file until I approve it.
(b) Import of pasted text that generates draft questions through a small server function, so no API key is in the app.
```

## Manual steps to share it
- Run `npm i -g eas-cli`, then `eas login`.
- Android: `eas build -p android --profile preview`, then send friends the APK link.
- iPhone: `eas build -p ios --profile production`, then `eas submit -p ios`. Sign in with your Apple developer account when asked.
- In App Store Connect, open TestFlight, fill in the test information, create an external group, add the build and submit it for beta review.

## Further reading
- https://github.com/donnemartin/system-design-primer
- https://expo.dev/changelog
