# TaskWise verification

[Setup](../README.md#run-locally-on-android) · [Video demo](https://drive.google.com/file/d/1LaperSGszhi5dEtAXVT-wV1BnagASOZr/view?usp=sharing) · [Android screenshots](#android-walkthrough)

## Results

| Area | Verified behavior |
| --- | --- |
| Clean install | A public clone installed with `npm ci` using Node 24.24.0 and npm 10.9.2. Lint and TypeScript passed. |
| Mobile | 27 Jest tests across six suites passed, covering session restoration, account changes, task operations, extraction review and error recovery. |
| Edge Function | Seven Deno tests passed, including malformed responses, invalid fields, input limits, timeouts and provider failures. These tests simulate provider responses. |
| Database | Both migrations applied on a fresh local stack. Two-account and anonymous access checks passed, including ownership, protected columns, batch rollback and duplicate replay. |
| Quota and gateway | Five of six concurrent requests succeeded for one user. A second user had independent capacity. A new request succeeded after expiry. The gateway rejected missing credentials and blank notes. |
| Device | Expo Go on a Pixel 3a API 34 emulator covered authentication, task management, live extraction, review and persistence after restart. |
| Bundles | Android and iOS JavaScript exports passed the backend secret scan. iOS runtime behavior remains unverified. |

The dependency audit reported 25 moderate findings involving glob, minimatch and css-what, with no high or critical findings. A dry run of the standard npm fix left the count unchanged. The project retains its tested dependency versions.

## Automated checks

After [installing dependencies](../README.md#run-locally-on-android), run these commands at the project root.

```sh
npm run check
npm run test:edge
```

The first runs ESLint, TypeScript and Jest. The second checks and lints the Deno code and runs the [handler tests](../supabase/functions/extract-tasks/handler_test.ts). Neither needs a live Gemini key.

## Local backend checks

Use a disposable local Supabase stack started with `npm run backend`. The integration scripts create temporary accounts and clean them up. The SQL checks run in a transaction and roll back.

```sh
npm run test:db
docker exec -i supabase_db_ai-task-manager psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/security.sql
npm run test:quota -- --expiry
```

The expiry check uses a simulated provider and waits 61 seconds. To check the local gateway, start `npx supabase functions serve extract-tasks` in another terminal if the function is not already running. Run `npm run test:quota -- --gateway` from the project root.

### Mobile bundle scan

With the local stack running and mobile environment configured, export both platforms and check the output.

```sh
npx expo export --platform android --platform ios --output-dir dist
npm run check:bundles -- dist
```

The [scanner](../scripts/check-bundles.mjs) checks for local privileged keys, common secret formats and backend configuration in the export. Its coverage is limited to the patterns and files it inspects.

## Live provider checks

Follow [AI setup](../README.md#4-enable-ai-extraction), then run `npm run test:quota -- --live`. This sends the sample note to Gemini once and may incur provider charges. The script checks the task count, priority and date distribution. Compare each action with [EX-01](extraction-examples.json) to verify the mapping.

With December 16, 2026 as the reference date, Gemini 3.1 Flash-Lite returned the report and meeting for December 17 at medium priority and the bug for December 18 at high priority. EX-02 returned an undated action after two temporary service errors and a retry. EX-03 returned no tasks. The full set of 20 examples was checked for schema validity, with live checks limited to these three cases.

## Android walkthrough

These screenshots come from a separate run on December 17, 2026. The account started empty. The app showed three suggestions and saved nothing during review. The user renamed the report and excluded the meeting.

| Sign in | Enter a note | Review suggestions |
| --- | --- | --- |
| ![Email sign-in](images/android-sign-in.png) | ![Assignment note](images/android-liveinput.png) | ![Three proposed tasks](images/android-walkreview.png) |

| Select two tasks | Save | Restart |
| --- | --- | --- |
| ![Meeting excluded](images/android-walkselected.png) | ![Report and bug saved](images/android-walksaved.png) | ![Both tasks after restarting Expo Go](images/android-walkrestart.png) |

A database check confirmed two pending tasks due December 18. The report had medium priority and the bug had high priority. Force-stopping Expo Go and reopening the app restored the session and both tasks. In the [video](../README.md#demo), the user corrects the suggested bug deadline before saving.

## Android connectivity

The emulator reaches the host at `10.0.2.2`. If the app cannot reach Supabase, verify the local stack is running and check the Auth endpoint from one connected emulator. Expect HTTP 200.

```sh
(printf 'GET /auth/v1/health HTTP/1.0\r\nHost: localhost\r\n\r\n'; sleep 1) | adb shell 'toybox nc -w 5 10.0.2.2 54321'
```

If the emulator cannot reach the host address, stop Metro, then use port forwarding and restart Metro with a temporary URL override.

```sh
adb reverse tcp:54321 tcp:54321
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npm run android -- --go --localhost
```

Repeat port forwarding after restarting the emulator.
