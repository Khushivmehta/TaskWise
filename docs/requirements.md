# AI Task Manager

**Product requirements · Phase 1 · v0.1**

A signed-in user can manage a private task list and turn a paragraph into editable task suggestions. The user decides what gets saved. Manual task management remains available when the AI provider is down.

## What the assignment requires

| Area | Required outcome | Acceptance checks |
| --- | --- | --- |
| Mobile app | Build with Expo, TypeScript, Supabase and an LLM provider of our choice. | REL-01 |
| Authentication | Support email sign-up, sign-in and persistent sessions. | AUTH-01–03 |
| Tasks | Create, view, edit, complete and delete tasks with the five fields below. | TASK-01–04 |
| Extraction | Use an LLM to extract structured tasks from free-form text. Allow review and edits before saving. | AI-01–06 |
| Security | Store tasks in Supabase, enforce Row Level Security and call the LLM securely on the server. | SEC-01–03 |
| Reliability | Show loading states and handle API failures and invalid AI responses. | ERR-01–04 |
| Submission | Share a GitHub repository containing source and database migrations, plus a short demo video. | REL-02–03 |

The assignment prioritizes working functionality, reliability, maintainable code, security and AI error handling. Visual polish comes second.

## Proposed product decisions

The assignment names the fields. The following values and defaults are working assumptions for the first release.

| Field | Behavior |
| --- | --- |
| Title | Trim surrounding whitespace. Require at least one non-whitespace character. |
| Description | Allow an empty string. Include only details supported by the source text for AI suggestions. |
| Status | Start as pending. Users can complete and reopen tasks. |
| Priority | Low, medium or high. Default to medium when unspecified. |
| Deadline | Optional calendar date with no time. Users can set, change or clear it. |

Use the user's local date at extraction time for relative dates. Keep a saved calendar date unchanged across time zones. Apply a shared date to a list when the wording supports it. A more specific deadline overrides the shared date for that task. Leave unclear deadlines unset so the user can decide.

Keep suggestions in memory during review. Exclude deselected suggestions from validation and saving. Save the selected tasks together in one operation. Discarding review leaves the original input available for revision. The app does not keep a history of pasted notes.

## User stories and acceptance checks

### Access my private list

As a returning user, I want to reopen the app and see my own tasks without signing in every time.

| ID | Scenario | Expected result |
| --- | --- | --- |
| AUTH-01 | Register with a new email and password. | The app opens the task list if a session is issued. If email confirmation is enabled, it explains how to confirm and sign in. |
| AUTH-02 | Try an incorrect password, then valid credentials. | The first attempt shows an actionable error and no private data. The second opens the user's list. |
| AUTH-03 | Close and reopen with a valid session, then sign out and reopen. | The first launch restores the list. After sign-out, the app shows sign-in and clears private data and drafts from view. |

### Manage tasks manually

As a user, I want to add a task quickly, update it as plans change and remove it when it is no longer needed.

| ID | Scenario | Expected result |
| --- | --- | --- |
| TASK-01 | Start with an empty account and add a title-only task. | The empty list offers a create action. After reload, one pending, medium-priority task appears with no deadline. |
| TASK-02 | Edit the title, description, priority and deadline. Clear the deadline later. | Each saved change survives reload. Cancelling an edit leaves the saved task unchanged. |
| TASK-03 | Complete a task, reload and reopen it. | Status changes persist without changing other fields. |
| TASK-04 | Cancel deletion, then confirm deletion. | Cancelling preserves the task. Confirming removes it permanently from the list after reload. |

### Turn notes into tasks

As a user, I want to check what the AI understood, fix mistakes and save only the tasks I intend to do.

**Reference example from the assignment**

> Tomorrow I need to review the marketing report, schedule a meeting with Peter, and fix the authentication bug by Friday. The bug is the highest priority.

For a fixed local date of Wednesday, December 16, 2026, the proposed interpretation is below. Equivalent titles and a different order are acceptable. The last sentence modifies the bug task.

| Suggested title | Priority | Deadline |
| --- | --- | --- |
| Review the marketing report | Medium | 2026-12-17 |
| Schedule a meeting with Peter | Medium | 2026-12-17 |
| Fix the authentication bug | High | 2026-12-18 |

| ID | Scenario | Expected result |
| --- | --- | --- |
| AI-01 | Submit blank or whitespace-only input. | Extraction stays disabled and no provider request occurs. |
| AI-02 | Extract the reference example. | Review shows three pending suggestions with the meanings, priorities and dates above. The saved list is unchanged. |
| AI-03 | Extract “Call Sam” and separately “The office was quiet yesterday.” | The first yields one task with no deadline. The second yields a helpful no-tasks message and lets the user revise the text. |
| AI-04 | Edit a suggestion and deselect a second one. | The review shows the edited values and selected count. Saving is disabled if none are selected. |
| AI-05 | Confirm the two selected suggestions from AI-04. | Exactly two tasks appear after reload, including the edits. The deselected suggestion is absent. |
| AI-06 | Cancel review before confirming. | No tasks are created. The user can revise the original text. |

### Recover from failures

As a user, I want to understand what failed and keep my work when I retry.

| ID | Scenario | Expected result |
| --- | --- | --- |
| ERR-01 | A request is slow or the user taps a submission button twice. | Show progress, prevent duplicate submissions and restore controls on completion or failure. A failed list load shows a retry action distinct from an empty list. |
| ERR-02 | The AI request times out, hits a rate limit or loses connectivity. | Keep the input, explain the failure and allow retry. Manual task features remain independent of the AI service. |
| ERR-03 | The provider returns malformed JSON, missing fields, a blank title, an unsupported priority or an impossible date. | Reject the invalid response before review, offer retry and write nothing. A valid empty list follows AI-03. |
| ERR-04 | A manual or batch save fails. | Preserve the form or review edits. A rejected batch leaves no partial rows. If the outcome is unknown, check saved state before retrying to avoid duplicates. |

### Protect accounts and secrets

As a user, I want my tasks to stay private even if someone bypasses the app interface.

| ID | Scenario | Expected result |
| --- | --- | --- |
| SEC-01 | With two test accounts, attempt to read, edit or delete another user's task directly through the database API. | RLS exposes no other user's rows and allows no changes. Each account can still manage its own tasks. |
| SEC-02 | Attempt an anonymous task operation, insert with another owner's ID or transfer ownership by editing a task. | No private data is exposed and no unauthorized write succeeds. |
| SEC-03 | Inspect the client and repository, then call extraction without a valid session. | No provider key or privileged database secret is present. The server rejects unauthorized requests before calling the LLM. Model output cannot set ownership or directly write tasks. |

## Release checks

- **REL-01** Run the mobile app on a device or emulator. Verify sign-in, manual task management, extraction, review and persistence against Supabase. Record the platform tested.
- **REL-02** From a clean clone, follow the README to configure the app, apply migrations to a fresh database and run the server-side integration. Verify the GitHub repository includes the source, migrations and example configuration without secrets.
- **REL-03** Record a short demo showing the reference example, an edit before saving and the persisted result alongside manual task management. Use test data and keep credentials off screen.

Use deterministic tests for validation, date rules and failure responses. Check the example separately with the live provider and assess meaning rather than exact wording. Run access-control checks against a real Supabase database with regular user sessions.

## Scope and open decisions

Shared lists, reminders, recurring tasks, calendar integration, voice input and offline synchronization are outside the proposed first release.

Technical design will choose the LLM provider, session storage, server endpoint, request limits and how to retry uncertain saves safely. The assignment gives no submission deadline, required mobile platform, repository visibility or installable-build requirement. Confirm submission logistics before delivery.
