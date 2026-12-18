# TaskWise implementation plan

Steps 1–3 complete · Steps 4–6 verified locally · Step 7 checked on Android · Live Gemini walkthrough verified on Android · Local submission checks passed

Build the [selected TaskWise interface](ui-ux.md) in working increments. The first milestone is a signed-in user creating a private task and finding it again after closing the app. The second is turning a paragraph into reviewed, saved tasks. The final milestone is a reproducible repository and a short recorded walkthrough.

Use the [23 acceptance checks](requirements.md) and [test plan](testing.md) to decide when each feature is ready. Check items only after verifying the result. See the [local verification results](testing.md#step-1--local-setup-verification).

## 1 · Project initialization and tooling

- [x] Preserve the existing docs. Scaffold a strict TypeScript Expo Router project in a clean staging directory and merge it into the project root. Initialize Git locally, with no remote.
- [x] Choose an Expo-compatible Node LTS version, record it, and commit a single npm lockfile. Add lint, type checking and a basic screen test. Document reproducible setup and project conventions.
- [x] Set up local Supabase, Docker and the Edge Function test runtime. Keep the mobile URL and publishable key separate from function secrets. Add ignored environment files and placeholder examples before staging anything.
- [x] Launch the TaskWise shell on an Android emulator. Verify device-to-host connectivity using the emulator host address, not device localhost. Check app restart, keyboard and safe areas.

**Ready when** a clean install passes lint, type checks and the smoke test, and the emulator reaches the local backend without production credentials.

## 2 · Authentication

- [x] Implement [session restoration](architecture.md), sign-up, confirmation instructions, sign-in and sign-out. Keep authenticated routes hidden during startup.
- [x] Test storage failures, token refresh, account switching and late requests. Verify session restoration after fully stopping the app.

**Ready when** AUTH-01 through AUTH-03 pass and no prior user's data appears after account changes.

## 3 · Database and task management

- [x] Apply the [task migration](database.md) in a disposable database. Generate types and test grants, constraints and ownership through the Data API before connecting the UI.
- [x] Build the shared editor and task list. Implement create, edit, complete, reopen, delete, status filters, independent counts and date-only deadlines.
- [x] Use the same save operation for one or many tasks. Test rollback and lost responses with stable IDs before adding AI.

**Ready when** manual CRUD survives reload, cross-account access fails and an interrupted save cannot silently duplicate a task.

## 4 · AI extraction backend

- [x] Write request, response and error tests from the [extraction contract](ai-extraction.md). Stub Gemini for routine tests.
- [x] Add the quota migration, verified user checks and the provider adapter. Validate input before reserving quota. Return typed errors and never write tasks from extraction.
- [x] Run unauthorized, concurrent, timeout and malformed-response tests.
- [x] Run the live EX-01 sample through the local Edge Function. See [live results](testing.md#live-gemini-check).

**Ready when** invalid and unauthorized calls never reach the provider, valid results match the schema, and extraction alone leaves the task list untouched.

## 5 · AI review and save workflow

- [x] Implement note entry, disclosure, sample insertion, progress and cancellation. Preserve input on failure.
- [x] Reuse editor fields for drafts. Support deselection, selected count, validation, discard and one confirmed batch save.
- [x] Walk through the example with a simulated response. Edit the report, exclude the meeting and verify the two persisted rows after restart.
- [x] Repeat the walkthrough with live Gemini output. See [Android results](testing.md#live-android-walkthrough).

**Ready when** AI-01 through AI-06 pass, cancelling creates nothing and a failed save can be retried without rerunning extraction.

## 6 · Integration testing and security audit

- [x] Rebuild locally from migrations, run local integration tests, inspect grants and logs, and scan both mobile exports. See the [results and remaining checks](testing.md#step-6--integration-and-security).
- [ ] Finish the [test matrix](testing.md) with remaining device checks and release verification during steps 7–9.

## 7 · UI refinement and final QA

- [x] Compare against TaskWise screenshots. Test both color schemes, large text, small screens, keyboard, back navigation and offline recovery. See [Android results](testing.md#step-7--android-layout-and-recovery).

## 8 · GitHub preparation and documentation

- [x] Complete setup instructions, environment examples, architecture summary and known limitations. Verify a [clean installation](testing.md#local-submission-check) using the submission files.
- [ ] Review the initial commit and verify a clean clone after GitHub publication.

## 9 · Demo recording and submission

- [x] Record a short device walkthrough with synthetic data. Show manual CRUD, the assignment paragraph, editing and excluding suggestions, then persistence after restart. Play back the recording and check for credentials or notifications.

**Release evidence** includes a tested commit, migration replay result, device and provider test results, repository link after publication and a playable demo. Document limitations explicitly.
