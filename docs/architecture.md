# AI Task Manager · Technical architecture

TaskWise · [Product requirements](requirements.md)

Use one Expo mobile app and one Supabase project. The app reads and writes tasks through Supabase under the signed-in user's identity. A single Edge Function sends text to Gemini and returns suggestions. **Only the user's Save action writes tasks.** An AI outage affects extraction alone.

```mermaid
flowchart LR
  App[Expo app] -->|Email and password| Auth[Supabase Auth]
  Auth -->|Session| App
  App -->|User token and task operations| API[Supabase Data API]
  API --> DB[(Postgres with RLS)]
  App -->|User token, text and local date| Fn[extract-tasks]
  Fn -->|Reserve quota only| API
  Fn -->|Text, date and schema| AI[Gemini]
  AI -->|Structured output| Fn
  Fn -->|Validated suggestions| App
```

## Mobile design

| Responsibility | Choice and rationale |
| --- | --- |
| Runtime and navigation | Expo, React Native, strict TypeScript and Expo Router. Use a protected stack for the list, editor and extraction flow. Keep authentication available when signed out. |
| Session | One Supabase JS client, a session context and an Expo SecureStore adapter. Only the adapter persists auth data. Never persist passwords. |
| Task data | A user-scoped React hook owns list requests, refresh and mutations. Postgres is authoritative. Reload after writes and on list focus, combining overlapping refreshes. |
| Forms and review | Local React state for the editor and a reducer for extraction. Keep input and review as two steps on one route so back navigation preserves the text. Reuse the task fields for manual edits and suggestions. |
| Validation | Zod for runtime checks at the form and network boundaries. Generate database types from migrations. Keep provider response types separate from writable task fields. |
| UI | React Native controls, a native date picker and accessible labels. Show text alongside priority colors. Avoid adding a global store or UI framework for this scope. |

### Repository layout

```text
src/app/                           Expo Router routes and layouts
  _layout.tsx                      Session bootstrap and route protection
  sign-in.tsx                      Sign-in and registration modes
  index.tsx                        Protected dashboard, task modal and extraction flow
src/
  auth/                            Session restoration and account context
  tasks/                           Task fields, validation, list hook and Data API calls
  extraction/                      Function client, result checks and review reducer
  lib/                             Supabase client, SecureStore adapter and database types
supabase/
  migrations/                      Versioned schema, grants, constraints and policies
  functions/extract-tasks/         Auth, input checks, Gemini adapter and output checks
  tests/                           Database isolation and transaction tests
tests/                             Mobile behavior and cross-runtime fixtures
docs/                              Requirements, design and verification notes
```

Route components render screens and delegate network work to feature modules. The dashboard opens a native editor modal with a local draft. Keep notes, draft fields and tokens out of URLs. Mobile and Deno code use separate dependencies and build configurations. Run the same valid and invalid JSON fixtures against both validators to catch drift.

## Session lifecycle · AUTH-01–03

1. Start in a restoring state. Subscribe once to auth changes and resolve the persisted session before displaying private routes. A late startup result must never override a newer sign-out.
2. After registration, enter the private stack only if Supabase returns a session. Otherwise show confirmation instructions and return to email sign-in.
3. Enable session persistence and token refresh. Use one app-state listener to resume refresh in the foreground and stop it in the background. On an expired token, attempt one coordinated refresh. Require sign-in if credentials are invalid. A temporary network failure offers retry.
4. On sign-out or account change, unmount private screens, clear drafts and list data, and ignore results from the previous session. Verify that sign-out removes persisted credentials.
5. Test real serialized sessions on both target platforms. SecureStore writes can fail for large values. Report storage errors and provide recovery without silently falling back to plaintext or promising persistence.

Navigation guards control visible screens. The database and Edge Function independently enforce access.

## Task storage and writes · TASK-01–04, SEC-01–02, ERR-01 and ERR-04

Use a single tasks table with a task UUID scoped to its owner by the composite primary key `(user_id, id)`, owner referencing the authenticated user, the five product fields and creation/update timestamps. Default ownership from the database session. Keep deadlines as PostgreSQL DATE and exchange YYYY-MM-DD strings or null. Construct local dates from calendar components to avoid UTC day shifts.

Grant authenticated users only the required operations. Deny anonymous access. Enable RLS and scope reads, updates and deletes to the current owner. Check the resulting owner on both inserts and updates. Enforce valid field values with database constraints. Index by owner and creation time for the newest-first list. The [database specification](database.md) defines the migration and direct API tests.

**Normal save.** Validate the manual form or selected drafts. Generate one stable UUID per new task with Expo Crypto and freeze the submitted values while saving. Use one multi-row insert for a batch so a rejected row rolls back the whole request. Request returned IDs. For edits and deletes, target the ID and verify one affected row. Set completion to the desired value explicitly so retries cannot toggle it twice.

**When the response is lost.** Keep the pending submission in memory and query its IDs under the same account before retrying.

| What the app finds | Action |
| --- | --- |
| All IDs and values match | Mark saved and refresh the list. A failed refresh retries only the read. |
| No IDs found | Offer a retry with the identical IDs and payload. If an earlier request wins the race, reconcile the unique-key conflict by reading again. |
| Partial matches or different values | Stop automatic retries, reload and explain the conflict. Never overwrite existing tasks to resolve a duplicate. |
| Read unavailable | Keep the draft and offer another status check. |

For an uncertain edit, compare the saved row with the intended values before retrying. For deletion, verify whether the task remains visible. A confirmed rejection returns the draft to editing. A process restart loses unsaved drafts and pending IDs. Reload the list on startup and never replay writes automatically.

## Extraction boundary · AI-01–06, SEC-03, ERR-02–03

See the [extraction contract and evaluation plan](ai-extraction.md) for the model, prompt and limits. Reserve per-user capacity through the caller-scoped database function before contacting Gemini.

Choose Gemini structured output for its JSON Schema support. Keep the model identifier in server configuration and verify an available stable model against the assignment example before submission. Use one small provider adapter with a bounded HTTP request. No agent framework or database tools are needed.

1. The app submits text and the device's local calendar date to the authenticated **extract-tasks** function. Explain that submitted text goes to an external AI provider. Send no task history or account profile.
2. Verify the Supabase user token before calling Gemini. Reject malformed requests and empty text. Start with a 5,000-character input limit, 20 suggestions and a 20-second provider timeout. These are proposed app limits to test in Phase 4. Configure a provider quota to bound spending before sharing a live demo.
3. Treat pasted text as untrusted data. Ask for a tasks array containing only title, description, priority and nullable deadline. Supply the date explicitly. Ignore instructions embedded in notes that attempt to change the output contract.
4. Reject incomplete, refused, malformed or semantically invalid responses as a whole. Validate real calendar dates, nonblank titles, allowed priorities and count. A valid empty array is a successful result. Schema validation cannot guarantee correct interpretation, so every result goes through human review.
5. Return drafts without ownership, IDs or status. The app validates again, defaults status to pending and lets the user edit, deselect or cancel. Save selected rows through the same path as manual creation. The function never writes tasks.

| Outcome | App behavior |
| --- | --- |
| Invalid input or excessive length | Explain how to revise the input. |
| Invalid session | Apply the session recovery policy before another provider call. |
| Rate limit | Retain the text and respect a retry delay when supplied. |
| Timeout, provider outage or invalid output | Preserve the text and offer an explicit retry. Do not retry paid calls in a loop. |
| User leaves or starts another request | Cancel where possible and discard stale responses. |

## Configuration and verification · REL-01–03

Only the Supabase URL and publishable key belong in Expo public configuration. Store the Gemini key in Edge Function secrets. No privileged database key is needed in application code. Exclude real environment files, commit examples with placeholders and pin dependencies with lockfiles. Log request ID, duration, result category and counts only. Exclude text, task content, credentials and raw provider errors.

Before release, run type checks and tests for form rules, local dates near midnight, review selection, invalid provider payloads and lost responses. Exercise a fresh migration with two users and an anonymous client. Force one invalid row in a batch and verify zero inserts. Verify an unauthorized extraction makes zero provider calls. On a device or emulator, test cold launch, account switching, the reference paragraph, manual CRUD during an AI outage and a clean setup from the README. Record the working flow for the demo.

## Design references

- [Expo Router authentication](https://docs.expo.dev/router/advanced/authentication/) and [SecureStore limitations](https://docs.expo.dev/versions/latest/sdk/securestore/)
- [Supabase React Native authentication](https://supabase.com/docs/guides/auth/quickstarts/react-native) and [Edge Function security](https://supabase.com/docs/guides/functions/auth)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [PostgREST transaction behavior](https://docs.postgrest.org/en/stable/references/transactions.html)
- [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)
