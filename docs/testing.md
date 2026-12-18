# TaskWise verification plan

Step 6 · Local integration checks complete · [Requirements](requirements.md) · [Build sequence](implementation-plan.md)

Run fast deterministic tests on each relevant change. Use a disposable local Supabase project for authorization and transaction checks. Reserve live provider runs for extraction evaluation and release verification. No real customer notes or personal credentials belong in fixtures, screenshots or logs.

## Test setup

- **Mobile logic and screens.** Use Jest with the Expo preset and React Native Testing Library. Fix the clock and inject a controllable network client. Test visible behavior and outbound calls. Use deferred promises to reproduce slow, failed and out-of-order responses.
- **Function.** Use Deno tests with a fake provider and call counter. Run the [same examples](extraction-examples.json) against mobile and server validators. Keep API keys out of default test runs.
- **Database.** Recreate from versioned migrations. Use two separate email accounts A and B, plus a client with the publishable key alone. Run the [13 database checks](database.md) and quota concurrency tests. Use ordinary clients for assertions about what users can access.
- **Device.** Start with Android. Verify an actual process restart, foreground refresh, connectivity changes and native date selection. Record iOS separately only if tested. A browser mockup cannot establish mobile behavior.

## Acceptance coverage

Each row maps one [PRD check](requirements.md) to an observable outcome. Component tests use fixtures. Live evaluation is a separate step.

| ID | Test level | Exercise and pass condition |
| --- | --- | --- |
| AUTH-01 | Component + Auth | Register under both confirmation settings. Show the private list only with a session. |
| AUTH-02 | Auth + device | Try a wrong password then a valid one. No private screen flashes on failure. |
| AUTH-03 | Device | Force-stop and reopen, sign out and reopen, then sign in as B. No stale A rows or drafts appear. |
| TASK-01 | Device + DB | Add a title-only task to an empty list. Verify defaults after reload. |
| TASK-02 | Component + DB | Edit every field, cancel a second edit and clear the deadline. Verify stored values across a timezone change. |
| TASK-03 | Device + DB | Complete and reopen. Check membership and counts across All, Pending and Done after reload. |
| TASK-04 | Device + DB | Cancel deletion, then confirm it. Verify permanent removal only on confirmation. |
| AI-01 | Component + function | Blank input disables submission. A direct whitespace request fails with zero provider calls. |
| AI-02 | Fixture + live | EX-01 yields three actions with the expected priorities and dates. Query tasks before and after extraction to confirm zero inserts. |
| AI-03 | Fixture + live | EX-02 yields one undated task. EX-03 shows the editable empty state. |
| AI-04 | Component | Edit the report and exclude the meeting. Check selection count, invalid selected drafts and zero-selection blocking. |
| AI-05 | Device + DB | Save the two selected rows once. Reload and verify exact edits and absence of the meeting. |
| AI-06 | Component + DB | Cancel review. Restore the input and compare task IDs with the starting set. |
| ERR-01 | Component | Double-tap during a deferred request. Verify one call, progress and recovery. Simulate list failure and distinguish it from empty data. |
| ERR-02 | Function + device | Simulate timeout, quota denial and offline input. Keep text, allow retry and test manual CRUD with only Gemini unavailable. |
| ERR-03 | Function + component | Inject malformed, refused, incomplete and semantically invalid output. No partial review or task writes. |
| ERR-04 | Integration | Reject a batch, then separately drop a successful response. Check rollback, retained edits and reconciliation without duplicates. |
| SEC-01 | Direct API | Attempt reads, edits and deletes as B using A's known ID. Verify A's row is unchanged. |
| SEC-02 | Direct API | Attempt anonymous access, forged owner and ownership transfer. No unauthorized row is read or mutated. |
| SEC-03 | Function + inspection | Reject missing and expired tokens before provider calls. Inspect bundle, tracked files and logs for secrets and raw notes. |
| REL-01 | Device | Record platform, OS and build. Complete the authenticated manual and live extraction workflows, then restart. |
| REL-02 | Clean clone | Install from lockfile, apply migrations to a fresh instance and run both app and function following only the README. Verify published contents at handoff. |
| REL-03 | Playback | Watch the full demo. Check readable text, manual CRUD, reviewed extraction, saved results and absence of exposed credentials. |

## Cases that cross feature boundaries

1. **Pagination.** Use a page size of two with three pending and three completed rows, including tied timestamps. Check all six IDs occur once with pending first. Change status on page two, then verify ordering and totals.
2. **Delayed responses.** Switch accounts while a list or extraction request is in flight. Resolve the old promise last. Verify the new session receives none of its content.
3. **Limits.** Test 5,000 and 5,001 Unicode code points, 20 and 21 suggestions, and six simultaneous requests from a fresh account. Five reservations succeed. B retains independent capacity. Use a provider stub.
4. **Uncertain writes.** Exercise exact match, no match, partial match, conflicting values and unavailable status reads. Only a confirmed absence permits retry with identical IDs. A successful save followed by failed refresh retries only the read.

## Recording results

Use the [live evaluation protocol](ai-extraction.md) for 20 first attempts and two extra EX-01 runs. Pace calls within the configured quota. Report action omissions, extras, incorrect dates and priorities separately. A valid fixture proves schema compatibility only.

For each run record commit, date, environment, check IDs, observed outcome and evidence. Mark each check passed, failed, blocked or untested. Keep a reproduction and follow-up for failures. Never mark a live or device check passed from mocked results.

## Step 1 · Local setup verification

Tested the local shell on December 16, 2026, using Node 24.24.0, Expo SDK 58 and a Pixel 3a Android API 34 emulator. No iOS testing yet.

- A separate clean npm install passed lint, strict TypeScript and one screen smoke test. Expo Doctor passed 20 of 20 checks.
- The local stack started with Supabase CLI 3.6.0. The emulator received HTTP 200 from the Auth health endpoint at 10.0.2.2. This verifies network access only. The app does not yet sign in or persist data.
- Verified that the header and controls stay clear of system bars, the Android keyboard leaves the title and action visible, and submitting a title previews it in memory.
- npm audit reported 25 moderate findings, including transitive references to css-what, glob and minimatch. There were no high or critical findings. Recheck before release. The proposed automated fixes included incompatible major version changes, so no forced downgrade was applied.
- After a force-stop and relaunch, the title preview was cleared and the empty list returned. The final repeatable restart check used a headless emulator after intermittent Android debugging disconnects in windowed mode.

## Step 2 · Authentication verification

Tested on December 16, 2026 with local Supabase, Expo Go and a Pixel 3a API 34 Android emulator. See the [actual sign-in screen](images/android-sign-in.png). The UI design document contains earlier mockups.

| Check | Result |
| --- | --- |
| AUTH-01 | Registration opened the dashboard with confirmation disabled. A component test simulated the confirmation-required response and checked the inbox message, email retention and password clearing. |
| AUTH-02 | Invalid credentials left the sign-in screen visible. Valid email and password opened My tasks. A separate local API test verified successful refresh and rejection of the revoked refresh token after sign-out. |
| AUTH-03 | Force-stopping and restarting restored the signed-in dashboard. Signing out and restarting showed sign-in. Opening the root route while signed out also returned to sign-in. A prior in-memory preview was absent on the next login. |
| Automated checks | Lint, strict TypeScript, seven tests across three suites and 20 Expo Doctor checks passed. Tests simulate a delayed restore after sign-out, changing account identity, refresh scheduling, failed storage reads and sign-in or sign-out failures. |

Pending device coverage includes iOS, actual native storage failures and live email confirmation. Repeat the two-account isolation checks with persisted rows once the task table exists. npm audit still reports 25 moderate findings and no high or critical findings.

## Step 3 · Task management verification

Verified on December 16, 2026 with local Supabase and Android API 34. See the [device screenshots](ui-ux.md#android-implementation--step-3).

- **TASK-01–04.** Created a high-priority task with a native calendar deadline. Added a description, switched to low priority and cleared the deadline. Completed it, checked Done, force-stopped Expo Go and verified the completed row returned. Reopened it in Pending, verified the description, cancelled deletion, then confirmed deletion and saw an empty list.
- **SEC-01–02.** The direct API suite passed with independent authenticated clients and an anonymous client. It covered owner isolation, same-ID rows under two owners, forbidden columns, defaults, dates, rejected data, atomic inserts, duplicate replay and cursor pagination with tied timestamps. The local Supabase security advisor returned no issues.
- **ERR-01 and ERR-04.** Tests cover list failure and retry, immutable submitted IDs, partial matches, lost responses after commit and failed status reads. Lost transport responses were simulated. The database rollback and duplicate rejection checks used real transactions.
- **Tooling.** 15 Jest tests passed across five suites. TypeScript, lint and 20 Expo Doctor checks passed. The local migration history matched the task migration.

The mobile list currently loads all pages for each status before displaying totals. This favors consistency of displayed totals for small lists. Large-account performance, concurrent edits across devices, fresh-project replay and iOS remain release checks.

## Step 4 · Extraction service verification

Local checks on December 16, 2026 used the Supabase gateway, Auth and PostgreSQL. No Gemini API key was configured. No live generation or live model quality evaluation was performed.

- All seven Deno tests passed, including validation of all 20 reference responses, Unicode and byte limits, malformed output, protected fields, refusals, timeouts and rate-limit handling. The provider transport was simulated.
- Six concurrent handler calls under one disposable account yielded five successes and one HTTP 429. Another account succeeded independently. A fresh reservation succeeded after 61 seconds. The anonymous RPC and access to the private schema were denied. The test account had zero saved tasks after extraction.
- The locally served function returned HTTP 401 for missing authorization, 400 for authenticated blank text and 503 for valid input without provider configuration. The 503 path made no provider call.
- Both migrations matched local history. The Supabase security advisor reported no issues. Database regression tests and all 15 mobile tests passed. The Deno code uses its own type checker and linter separately from the mobile TypeScript project.

Pending checks include the live sample, full semantic evaluation, mobile review and confirmation, and deployment configuration. See the [live check](../README.md#optional-live-check).

## Step 5 · Mobile review verification

On December 17, 2026, 23 mobile tests and seven Edge Function tests passed. Lint, strict TypeScript and all 20 Expo Doctor checks passed.

- **Android with simulated suggestions.** A separate test copy replaced only the extraction call with the assignment fixture adjusted for the emulator date. The app used real local Auth and Postgres. The task count stayed at zero through review, cancellation, editing and deselection. After confirmation and a full restart, exactly two pending rows remained. The report title included Q4 and the bug retained high priority. The meeting was absent. See the [screenshots](ui-ux.md).
- **Normal app and local Edge Function.** With no Gemini key, the app displayed an unavailable message, retained all 153 characters and allowed a return to manual tasks. Android used ADB reverse forwarding when the default host address proved unreachable.
- **Automated checks.** The mobile validator accepted all 20 reference outputs. Tests cover oversized and empty input, invalid results, late responses after cancellation, no selection, editable suggestions, status defaults, one refresh after HTTP 401, rate-limit delay, provider outage and stable IDs across a rejected save and retry.

Live semantic quality, the full live walkthrough and iOS remain unverified.

## Step 6 · Integration and security

On December 17, 2026, a separate local Supabase project replayed both migrations from scratch. The integration suites targeted that project's loopback port. Database lint and advisors reported no issues. Lint, TypeScript, 26 Jest tests, seven Deno tests and 20 Expo Doctor checks passed.

| Coverage | Evidence and limits |
| --- | --- |
| AUTH-01–03, TASK-01–04 | Earlier Android checks covered sign-in, restart and CRUD. New component tests switched accounts during a pending list request and extraction. The old list stayed hidden, extraction was aborted and the new account's note was empty. Live email confirmation and timezone changes still need device checks. |
| AI-01–06 | The gateway rejected blank input. Simulated provider responses and the Android review flow covered validation, editing, exclusion and saving. Real Gemini interpretation of dates, priorities and empty results remains unverified. |
| ERR-01–04 | Two simultaneous saves produced one write. After a confirmed write and failed reload, retry fetched the list without repeating the insert. Database rollback and quota expiry passed. Response loss and provider failures used test doubles. Full offline device recovery is pending. |
| SEC-01–03 | Two authenticated users and an anonymous client exercised access controls on the fresh stack. SQL checked RLS, protected columns, function permissions and deletion cascades for tasks and quotas. The gateway returned 401 for missing credentials and an expired synthetic token. Concurrent quota checks passed with zero task writes. |
| REL-01–03 | Android and iOS production JavaScript exports succeeded. Native iOS execution, a live walkthrough, clean-clone installation from the submission repository and demo playback remain open. |

The [security checks](../README.md#local-security-checks) scanned two Hermes bundles and 36 export files in total. A synthetic secret triggered the scanner as expected. No matching privileged keys were found in the exports, nonignored project files or local Git history. The disposable Edge runtime logs contained no matching credentials or sample note text. This review covers local test runs only.

The npm audit reported 25 moderate findings and zero high or critical findings. Forced dependency changes would cross major versions. Review compatible upgrades and rerun the mobile checks before release.

## Step 7 · Android layout and recovery

Tested December 17, 2026 in Expo Go 58.0.7 on a Pixel 3a API 34 emulator. See the [device captures](ui-ux.md#android-layout-checks--step-7).

- Standard light mode used 1080 × 2220 pixels at 440 dpi. The dashboard showed all four sample tasks, filters, illustration and both creation actions.
- Dark mode used 880 × 1560 pixels at 440 dpi (320 × 567 dp). Sign-in worked at 150% font scale. At 200%, the header scrolled away, every task was reachable, the checkmark stayed inside its circle and the creation actions remained visible.
- The software keyboard left the focused description and Save action visible. Android Back dismissed the keyboard, then closed the editor. Back from blank extraction returned to the dashboard.
- Removing the local Supabase port forward exposed a cold-start delay exceeding 30 seconds. The app now limits list reads to 12 seconds. The [offline screen](images/android-offline.png) displayed Retry. Restoring the forward and tapping Retry recovered all four rows. This simulated loss of the backend connection while Metro remained available. Offline editing and synchronization are outside this test.
- Lint, strict TypeScript and 27 Jest tests passed. The timeout test verifies both pending and completed requests are aborted.

Remaining release checks include iOS runtime behavior, live Gemini evaluation, clean-clone setup and demo playback.

## Live Gemini check

On December 17, 2026, the default Gemini 3.5 Flash-Lite model reported high demand. The local function used a GEMINI_MODEL override of gemini-3.1-flash-lite. A first provider test missed the shared deadline on the scheduling action. The prompt now distinguishes a scheduling deadline from the event date.

The authenticated EX-01 request passed through the local Edge Function. With December 16 as the fixed reference date, the report review and meeting scheduling were due December 17 at medium priority. The authentication bug was due December 18 at high priority. EX-03 returned no tasks. EX-02 returned the correct undated action through the function on retry after two HTTP 503 responses. No tasks appeared in the disposable account after the additional extraction checks. All seven deterministic function tests passed. The subsequent Android walkthrough is recorded below.

## Live Android walkthrough

On December 17, 2026, TaskWise ran in Expo Go on the Pixel 3a API 34 emulator with local Supabase and live Gemini 3.1 Flash-Lite. See the [five screenshots](ui-ux.md#live-gemini-walkthrough).

- A new test account had zero tasks before extraction, while reviewing the three suggestions and after editing the report and excluding the meeting.
- A single confirmation saved exactly two pending tasks. PostgreSQL showed “Review the Q4 report” at medium priority and “Fix authentication bug” at high priority, both due December 18. No meeting was stored.
- After force-stopping Expo Go and reopening TaskWise, the session restored and both tasks remained visible. A second database check confirmed the same two records. The temporary account was removed after verification.

## Local submission check

On December 17, 2026, a clean installation used the nonignored project files in a temporary directory without local credentials or existing dependencies. Node 24.24.0 and npm 10.9.2 installed the lockfile with npm ci. Lint, TypeScript, 27 mobile tests, seven Edge Function tests and Expo dependency compatibility checks passed. Database, quota and gateway tests used the running local Supabase stack. The fresh migration replay is documented in Step 6.

The npm audit reported 25 moderate findings and no high or critical findings. The underlying advisories concern glob, minimatch and css-what. Forced changes would replace major framework versions. Dependency remediation remains open. A dry run of npm audit fix left the same 25 findings.

The final local review confirmed that the migration files match the pair replayed in Step 6. The existing local stack passed the SQL permissions test, two-account CRUD checks, gateway checks and quota expiry. Both mobile exports passed the bundle scan. The submission files excluded the local environment files and contained no match for the configured Gemini key.

The separate 2:06 demo decoded successfully. Its sign-in sequence uses a synthetic address and a masked password. The [demo chapter list](../README.md#demo) covers the Android walkthrough. Verify a clean clone and reviewer access to both deliverables after publication.
