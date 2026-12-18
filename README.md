# TaskWise

TaskWise is a mobile task manager built with Expo, TypeScript, Supabase and Gemini. Add tasks manually or paste a note, review the suggested tasks and save the ones you want. Each task has a title, description, status, priority and optional deadline.

**[Watch the 2:06 demo](https://drive.google.com/file/d/1LaperSGszhi5dEtAXVT-wV1BnagASOZr/view?usp=sharing)** · [Android screenshots](docs/testing.md#android-walkthrough) · [Setup](#run-locally-on-android) · [Test results](docs/testing.md)

| Task list | Review and select | After saving |
| --- | --- | --- |
| ![Dashboard with status filters](docs/images/android-dashboard.png) | ![Two of three suggestions selected](docs/images/android-walkselected.png) | ![Two saved tasks](docs/images/android-walksaved.png) |

## Demo

| Time | What happens |
| --- | --- |
| 0:21 | Sign in, create a task, change its priority, complete it and delete it. |
| 0:52 | Extract three suggestions from one note. |
| 1:07 | Correct a deadline, exclude the meeting and edit the report title. |
| 1:39 | Restart the app to check the session and saved tasks. |
| 1:49 | Review how TaskWise protects task data and the Gemini key. |

The video and screenshots show separate runs. In the video, Gemini suggests December 25 for the bug and the user corrects it to December 18. In the screenshots, Gemini already picked December 18. The review step lets users catch mistakes before anything is saved.

## How it works

- **Authentication** uses email and password through Supabase Auth. Expo SecureStore persists the session. Expo Router keeps the task list hidden until session restoration finishes.
- **Task management** supports editing, completing, reopening and deleting tasks. PostgreSQL Row Level Security restricts each user to their own rows.
- **AI extraction** runs in a Supabase Edge Function. The server and app both validate the suggestions. The app saves selected drafts in one database operation after confirmation.

[Architecture](docs/architecture.md) · [Database and migrations](docs/database.md) · [AI extraction](docs/ai-extraction.md)

## Run locally on Android

Use Node.js 24.24.0 (pinned in `.nvmrc`), npm, Docker Desktop and Android Studio. Start Docker and an Android virtual device. Add the Android SDK platform tools to your PATH. The project includes the Supabase CLI and Deno as development dependencies.

### 1. Install and start Supabase

```sh
git clone https://github.com/Khushivmehta/TaskWise.git
cd TaskWise
npm ci
npm run backend
```

The first start downloads container images and applies both [migrations](supabase/migrations). For an existing local stack, apply pending migrations with `npx supabase migration up`.

### 2. Configure the app

```sh
cp .env.example .env.local
npx supabase status
```

Copy the local **publishable key** into `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Keep the emulator URL `http://10.0.2.2:54321`. The status output also contains privileged credentials. Keep it private and never put a service role key or Gemini key in the mobile environment.

### 3. Launch TaskWise

```sh
npm run android -- --go --localhost
```

Use Expo Go compatible with SDK 58. Choose **Create an account** with a test email and a unique password. Local email confirmation is disabled by default. Add a task, mark it complete and reopen it from **Done**. Restart Expo Go to verify that the session and tasks persist.

For emulator connection issues, see [Android troubleshooting](docs/testing.md#android-connectivity).

### 4. Enable AI extraction

Manual tasks work without a Gemini key. To try extraction, open another terminal in the project root.

```sh
cp supabase/functions/.env.example supabase/functions/.env
```

Set `GEMINI_API_KEY` in `supabase/functions/.env` and keep the example model for the configuration used in the walkthrough. Start the function and leave it running.

```sh
npx supabase functions serve extract-tasks --env-file supabase/functions/.env
```

Restart the function after changing its environment. Selecting **Extract tasks** sends the note and the device’s local date to Gemini. Use synthetic data. Provider quotas and charges depend on your Google project.

Choose **Extract with AI** and try this note.

> Tomorrow I need to review the marketing report, schedule a meeting with Peter, and fix the authentication bug by Friday. The bug is the highest priority.

Look for three drafts and a high-priority bug. Check dates against the note. Tap a title to edit it and choose **Apply changes**. Uncheck the meeting, then tap **Save 2 tasks**. Only the report and bug should appear in your list.

## Verify and stop

```sh
npm run check
npm run test:edge
npm run test:db
```

The first two commands run static checks and automated tests without a provider key. The database suite requires the running local stack. See [verification instructions](docs/testing.md) for quota, gateway, live provider and bundle checks.

When finished, stop Metro and the function server with Ctrl+C in their respective terminals. Run `npx supabase stop` from the project root.

## Known limitations

- Android was tested on a Pixel 3a API 34 emulator. The iOS JavaScript bundle exported successfully. The app has yet to be tested on an iPhone or iOS simulator.
- Task updates require connectivity. Unsaved drafts live in memory. Concurrent edits from different devices can overwrite one another.
- Task counts require fetching all pages. Large lists may take longer to load.
- Gemini can misinterpret dates or omit actions. The server allows five extraction attempts per user per rolling minute.

## Development approach

I used OpenAI Codex as a development assistant throughout the project, while taking responsibility for architectural decisions, implementation review, testing, and validation.
