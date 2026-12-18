# TaskWise

Turn a note into a list of tasks. Review the suggestions, edit titles or deadlines, and save only the tasks you choose. You can also create, edit, complete, reopen and delete tasks manually.

| Task list | Review and select | After saving |
| --- | --- | --- |
| ![TaskWise dashboard](docs/images/android-dashboard.png) | ![Two selected suggestions](docs/images/android-walkselected.png) | ![Confirmed tasks](docs/images/android-walksaved.png) |

## Demo

[Watch the TaskWise demo on Google Drive (2:06)](https://drive.google.com/file/d/1LaperSGszhi5dEtAXVT-wV1BnagASOZr/view?usp=sharing) · [View the Android walkthrough in screenshots](docs/ui-ux.md#live-gemini-walkthrough)

| Jump to | What to look for |
| --- | --- |
| 0:21 | Sign in, create a task, raise its priority, complete it and delete it. |
| 0:52 | Extract three suggestions from the assignment note. |
| 1:07 | Correct the Friday deadline, exclude the meeting and edit the report title. |
| 1:39 | Restart the app and check that the session and both saved tasks return. |
| 1:49 | See how task ownership and the Gemini key are protected. |

## How it works

- **Mobile** — Expo SDK 58, React Native and TypeScript. Expo Router protects signed-in screens. Supabase Auth handles email and password authentication, with sessions stored in Expo SecureStore.
- **Data** — PostgreSQL row level security limits access to the signed-in user. The two [migrations](supabase/migrations) define the task table, grants, policies and extraction quota.
- **AI** — The [Edge Function](supabase/functions/extract-tasks) authenticates the user and sends the note and local date to Gemini. Both the server and app validate suggestions. Confirmation creates the selected tasks in one batch. Manual tasks work without a Gemini key.

[Architecture](docs/architecture.md) · [Database](docs/database.md) · [Test results](docs/testing.md)

## Run locally on Android

Start here for authentication and manual task management. For AI extraction, also follow [the live setup](#optional-live-check). The automated Edge Function tests run without a provider key.

1. Use Node 24.24.0 as pinned in `.nvmrc` with npm. Install Android Studio with an Android virtual device, add the Android SDK platform tools to PATH and start Docker Desktop.
2. Run `npm ci`. The lockfile includes the Supabase CLI and Deno. Run `npm run check` for lint, TypeScript and the automated tests.
3. Run `npm run backend` from the project root. On an existing local stack run `npx supabase migration up` to apply pending migrations. The first run downloads container images. Use `npx supabase status` to inspect local settings. Keep its full output private.
4. Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the publishable key from the local stack. Keep the default URL for the Android emulator. The Android emulator reaches the host at `http://10.0.2.2:54321`. Restart Metro after changing environment settings. Keep the separate function environment example server-side. Never prefix provider or privileged keys with EXPO_PUBLIC.
5. Start the virtual device, then run `npm run android -- --go --localhost`. Expo CLI can install Expo Go on the emulator. Use a version compatible with SDK 58. Choose Create an account with a synthetic email and a unique test password. Local email confirmation is off by default. Restart Expo Go to check session restoration, then sign out and reopen to verify the signed-out screen.

## Verify tasks

Run `npm run test:db` against the local stack. It creates two disposable users, tests the Data API with their ordinary sessions and removes those accounts afterward. It only targets the local default URL. The privileged key used for temporary account setup stays in the test process.

In the app, add a task with a deadline, edit it, toggle completion and check the Done filter. Reopen TaskWise to verify persistence. Tap a title to edit or delete. Pull down to refresh.

For an emulator connectivity check, run the following from the host with one Android device connected. Expect HTTP 200.

```sh
(printf 'GET /auth/v1/health HTTP/1.0\r\nHost: localhost\r\n\r\n'; sleep 1) | adb shell 'toybox nc -w 5 10.0.2.2 54321'
```

Stop Metro with Ctrl+C and stop this project's local stack with `npx supabase stop`. No hosted Supabase project is required for this step.

If the emulator cannot reach 10.0.2.2, run `adb reverse tcp:54321 tcp:54321` and start Metro with `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npm run android -- --go --localhost`. Repeat port forwarding after restarting the emulator.

## Test extraction locally

Apply both migrations and start the local stack as described above. The function returns suggestions only. It never writes tasks. It verifies the session and reserves one of five calls per rolling minute for that user.

- `npm run test:edge` checks the Deno code and tests the provider adapter with simulated replies. No key is needed.
- `npm run test:quota -- --expiry` runs the handler against real local Auth and Postgres with a simulated Gemini transport. It creates and removes disposable accounts and waits 61 seconds to check expiry.
- Start `npx supabase functions serve extract-tasks` in another terminal, then run `npm run test:quota -- --gateway` to verify the local gateway rejects missing credentials and blank notes. No Gemini request is made.

### Optional live check

Copy `supabase/functions/.env.example` to `supabase/functions/.env` and enter a Gemini key there only. Keep this ignored file off GitHub. The example selects the model used for the Android walkthrough. Restart the function after changing either setting. Run this in a separate terminal from the project root while the local stack is running.

```sh
npx supabase functions serve extract-tasks --env-file supabase/functions/.env
```

Use synthetic notes for testing. Gemini receives the text and local date when you tap **Extract tasks**. Provider quotas and charges depend on your Google project.

Try the assignment note with a test account.

> Tomorrow I need to review the marketing report, schedule a meeting with Peter, and fix the authentication bug by Friday. The bug is the highest priority.

Look for three drafts with the bug marked high priority. Dates depend on the device’s local date. Leave the meeting unchecked and save. Only the report and bug should appear in the task list.

For the [mobile walkthrough](docs/ui-ux.md), sign in and choose **Extract with AI**. Use the sample note or enter your own. Check suggestions against the original note, tap a title to edit and uncheck unwanted items. **Apply changes** edits the draft. Only **Save** writes selected tasks. Back returns to the note. The app never substitutes test results for a missing provider key.

Run `npm run test:quota -- --live` to submit the assignment example once through the local Edge Function to Gemini. This can incur provider charges. The check validates structure, count, priority and date distribution. Verify the exact action-to-date mapping against [EX-01](docs/extraction-examples.json). Without a key a valid request returns HTTP 503. Manual task features remain available.

## Working conventions

Keep Expo Router screens in `src/app`, reusable UI in `src/components` and tests in `tests`. Use strict TypeScript and Expo-compatible dependency versions. Run `npm run check` before committing and verify affected device behavior separately. Keep local credentials out of Git. Use the [design](docs/ui-ux.md), [architecture](docs/architecture.md) and [verification plan](docs/testing.md) when extending the app.

## Local security checks

With the default local stack running, use the following commands from the project root. The SQL check uses two temporary accounts inside a transaction and rolls it back. Run it only against a disposable development database.

```sh
docker exec -i supabase_db_ai-task-manager psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/security.sql
npx expo export --platform android --platform ios --output-dir dist
npm run check:bundles -- dist
```

The scanner compares exported files with local privileged keys and inspects JavaScript and decoded Hermes strings for provider configuration and common secret formats. It reports categories only. A clean scan covers these patterns in the exported files. Review native build configuration separately before distribution.


## Known limitations

- Tested on a Pixel 3a Android API 34 emulator using Expo Go. The iOS JavaScript export passed inspection. iOS runtime behavior remains unverified.
- Task changes require connectivity. Review drafts are held in memory and are lost if the app is terminated. Large task lists may take longer to load because the app fetches all pages for accurate counts.
- Gemini can misinterpret dates or return temporary service errors. Review suggested deadlines before saving. The server allows five attempts per user in a rolling minute.
- The [verification notes](docs/testing.md#local-submission-check) record dependency audit findings and remaining release checks.
