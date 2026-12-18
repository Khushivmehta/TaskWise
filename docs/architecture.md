# TaskWise architecture

[Setup](../README.md#run-locally-on-android) · [Database](database.md) · [AI extraction](ai-extraction.md) · [Verification](testing.md)

The Expo app talks directly to Supabase for authentication and task operations. Only extraction goes through an Edge Function. This keeps the Gemini credential on the server and lets users manage tasks during a provider outage.

```mermaid
flowchart LR
  App[Expo app] -->|Email and password| Auth[Supabase Auth]
  Auth -->|Session| App
  App -->|Task reads and writes| API[Supabase Data API]
  API --> DB[(Postgres with RLS)]
  App -->|Token, note and local date| Fn[Edge Function]
  Fn -->|Verify user| Auth
  Fn -->|Reserve quota| API
  Fn -->|Note and local date| AI[Gemini]
  AI -->|Structured output| Fn
  Fn -->|Validated suggestions| App
```

## Session and navigation

The [Supabase client](../src/lib/supabase.ts) stores the session in Expo SecureStore. The [session hook](../src/auth/session.tsx) subscribes to authentication events before reading storage. A newer event takes precedence over a late restore result. Token refresh runs while the app is active.

The [root layout](../src/app/_layout.tsx) displays a loading screen during restoration and offers a retry if restoration fails. Expo Router protects the dashboard. Changing accounts remounts the account-specific component tree, clearing the previous list and drafts. Database policies independently enforce access to stored tasks.

## Task list and editor

The [dashboard](../src/app/index.tsx) uses a [task hook](../src/tasks/useTasks.ts) for reads, refreshes and mutations. It refreshes when the app returns to the foreground and after a successful write. Each read has a sequence number so late responses cannot replace newer results.

The [data client](../src/tasks/api.ts) loads pending and completed tasks concurrently in pages of 100. A 12-second timeout covers the entire refresh. Loading complete groups keeps counts consistent with the filters, at the cost of longer reads for large accounts.

The [editor](../src/tasks/Editor.tsx) serves manual tasks and extracted drafts. Deadlines use local calendar dates. The [review screen](../src/extraction/ReviewFlow.tsx) keeps the original note, edits and selection in memory until confirmation or cancellation.

## Saving and recovery

New tasks receive stable IDs before submission. The client inserts selected drafts in one request and checks returned IDs. While a write is in progress, repeated taps cannot submit a second write.

If the response is lost, the client [compares stored rows](../src/tasks/model.ts) with the submitted values. Matching rows confirm success. A missing insert or an unchanged original row permits a retry. Conflicting values require a refresh. If the read itself fails, the outcome stays uncertain until the app can check again.

This recovery applies to the active session. A restart reloads stored tasks and discards unsaved drafts. Ordinary edits use the last saved values, so a stale update from a second device can overwrite a recent change.
