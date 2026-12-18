# Task database and security

Phase 3 · Design specification · [Requirements](requirements.md) · [Architecture](architecture.md)

Each task belongs to one Supabase Auth user. A signed-in user can manage only their own rows, even through direct Data API calls. The extraction function returns suggestions and has no role in saving tasks. Only confirmed tasks enter the database.

## Data model

One account in `auth.users` can own zero or more rows in `public.tasks`. No profile, source-note or AI-history table is needed. The app never queries the Auth schema directly.

| Column | PostgreSQL type | Default and constraint | Who supplies it |
| --- | --- | --- | --- |
| user_id | uuid | Required, defaults to auth.uid(), references auth.users(id) with ON DELETE CASCADE | Database |
| id | uuid | Required, generated once per draft before its first save | App |
| title | text | Required, at least one non-whitespace character | User or reviewed suggestion |
| description | text | Required, defaults to an empty string | User or reviewed suggestion |
| status | text | Required, pending or completed, defaults to pending | App |
| priority | text | Required, low, medium or high, defaults to medium | User or reviewed suggestion |
| deadline | date | Nullable, defaults to null, finite dates from 0001-01-01 through 9999-12-31 | User or reviewed suggestion |
| created_at | timestamptz | Required, defaults to statement_timestamp(), immutable | Database |
| updated_at | timestamptz | Required, defaults to statement_timestamp(), refreshed before each update | Database |

**Identity.** Use the composite primary key `(user_id, id)`. The app still addresses a task by one UUID within the current session. Scoping uniqueness to the owner means that submitting a known UUID from another account cannot reveal its existence through a duplicate-key error. Repeated titles are allowed. Never reuse IDs across new drafts within an account.

**Validation.** Trim titles in the app and normalize them again before database writes. Use the same explicit whitespace set as JavaScript trim, including tabs, line breaks and nonbreaking spaces. Reject the empty result with a named check constraint. Apply named checks for status, priority and deadline bounds. Keep past dates valid. Exchange deadlines as YYYY-MM-DD or null without timezone conversion. Do not silently truncate text.

**Timestamps.** Use a single BEFORE INSERT OR UPDATE row trigger to normalize titles and set updated_at. Run its function with caller privileges in an unexposed schema with a fixed empty search path and schema-qualified references. Revoke direct execution from public client roles. No privileged helper or client timestamp is required. Rows in one insert can share timestamps.

**Lifecycle.** Deleting a task removes that row. Deleting an Auth account permanently removes its tasks by cascade. Signing out leaves tasks intact. Account deletion is outside the mobile feature set. Verify cascade behavior only with disposable test accounts.

## Access controls

Apply grants and RLS together before exposing the table. Clear inherited default table grants to PUBLIC, anon and authenticated, then grant only the following task privileges. Audit effective permissions, including any pre-existing column grants. Keep anonymous sign-ins disabled so an anonymous Auth account cannot qualify for the authenticated role.

| Role | Table access |
| --- | --- |
| PUBLIC and anon | None |
| authenticated | SELECT and DELETE on tasks, INSERT on id and the five product fields, UPDATE on the five product fields only |

The five product fields are title, description, status, priority and deadline. Project only these fields into write payloads, adding id for creates. Explicitly name read and return columns. An attempt to provide user_id, created_at or updated_at must fail even when the supplied value looks legitimate. No mobile or extraction code needs a service-role key.

Enable RLS and create four policies for the authenticated role. In this table, **owner** means `user_id = (select auth.uid())`. The session identity comes from the verified request token. Neither user-editable metadata nor a client filter establishes ownership.

| Operation | USING on existing rows | WITH CHECK on proposed rows |
| --- | --- | --- |
| SELECT | owner | — |
| INSERT | — | owner |
| UPDATE | owner | owner |
| DELETE | owner | — |

UPDATE needs the SELECT policy for row visibility. Keep the proposed-row check even with restricted column grants, so ownership remains enforced if grants later change. Exclude broad permissive policies. A forbidden read or mutation may return zero rows without an error. Treat zero affected rows as unavailable and avoid revealing whether another account owns the ID.

## Queries and indexes

- **List.** Query each status separately for the active user. Within each status, order by created_at descending, then id descending for deterministic ties. Fetch the two status groups concurrently, each with an independent cursor. In All, display pending rows before completed rows. Calculate counts only from complete groups and refresh both after mutations. Add a B-tree index on `(user_id, status, created_at DESC, id DESC)`. Read successive bounded pages so API row limits do not hide older tasks. Use the last timestamp and ID as the cursor.
- **Read, update or delete one task.** Filter by current owner and ID. The primary key serves this lookup and also supports owner-only lookups. Check the returned ID before reporting a mutation as successful.
- **Reconcile a submission.** Filter by current owner and the submitted IDs. Compare normalized product fields and IDs, ignoring timestamps and row order. Never query by title to deduplicate.
- **Index scope.** The primary key and list index cover the initial access patterns. Check representative query plans before adding priority, deadline or status indexes.

## Saving one or many tasks

Manual creation and reviewed AI suggestions use the same operation. The client validates selected drafts, assigns IDs, freezes the payload and blocks repeat taps. Send one array of identically shaped rows in a single plain insert request, returning IDs. Include all five product fields with explicit defaults and omit server-managed columns. Do not use upsert, ignore conflicts, or issue separate requests per draft.

PostgREST runs the request in one transaction. A constraint failure, duplicate key or policy rejection rolls back the entire insert. Compare the returned ID set with the submitted set. Once confirmed, a list refresh failure retries only the read.

| Observed result | Recovery |
| --- | --- |
| Confirmed rejection before commit | Preserve edits and explain the failure. Reconcile duplicate-key errors before treating them as a new failure. |
| Timeout, disconnect or unexpected returned IDs | Read the original IDs under the original account. Keep the submission frozen until its outcome is known. |
| Every ID and field matches | Show success without a second insert. |
| No rows found | Offer retry using the original IDs and values. Recheck on a uniqueness conflict. |
| Partial match or changed values | Stop, reload and show a conflict. Never overwrite or recreate rows automatically. |
| Read fails | Keep the draft and allow another status check. |

For an uncertain update, compare the stored fields to the desired and previous states. Retry only if unchanged from the previous state. For deletion, check visibility before retrying. Ordinary concurrent edits use last-write-wins. Recovery is limited to the active in-memory session. On account change discard drafts and ignore stale responses. After restart reload saved tasks without replaying writes.

## Extraction rate limit · Phase 4 addition

Keep one application table. Add a separate infrastructure table, `private.extraction_limits`, outside the exposed Data API schemas. Keep one row per active user with an owner UUID primary key referencing auth.users on delete cascade and an array of at most five server timestamps. Store no notes, responses or task IDs. Expired timestamps are removed on the next check. Inactive rows remain bounded to five timestamps until account deletion.

Expose a no-argument, security-invoker function `public.reserve_extraction()` to authenticated users only. Revoke default PUBLIC and anon execution. The Edge Function calls it with the caller's verified session and publishable key. Derive the owner from auth.uid() and reject a missing identity. Grant authenticated schema usage and only the necessary SELECT, INSERT and timestamp-array UPDATE privileges on this private table. Apply owner-only RLS to all three operations. Never expose the private schema through the Data API. The mobile client has no direct SQL credentials. A caller invoking the RPC directly can consume only their own allowance.

Within one transaction, create the owner row if missing using conflict-safe insertion, lock it for update, then read the server clock. Drop timestamps at or before the 60-second cutoff. If five remain, return a denial and the rounded-up seconds until the oldest expires. Otherwise append the current timestamp and return approval. Release the lock before contacting Gemini. Count accepted attempts even if the provider fails. The function needs no task access beyond the caller's existing rights and never queries tasks.

Test six simultaneous requests for one fresh user across workers. Exactly five may proceed. Verify another account has independent capacity, anonymous calls fail, the private table is unreachable by REST, the oldest slot expires after 60 seconds and a failed reservation prevents provider calls.

## Migration and verification plan

1. During implementation, use the Supabase CLI to create a versioned migration under `supabase/migrations/`. Apply table, constraints, trigger, indexes, RLS, policies and grants in one transaction. Keep credentials, demo data and test users out of migrations.
2. Rebuild a disposable local database from migrations alone. Inspect effective grants, policy expressions, trigger privileges and indexes. Generate TypeScript database types and check them against the mobile payloads.
3. Run database checks and direct Data API tests with two separate email sessions A and B and a publishable-key-only client. Use elevated access solely for isolated fixture setup, cleanup and independent assertions. Never test RLS as the table owner.
4. Run security advisors and review findings. Repeat the clean build and tests before release. Correct applied migrations with a new forward migration. Never reset a shared project to recover from a failed test.

### Acceptance matrix

These are planned checks. Record actual results during implementation.

| ID | Exercise | Pass condition | PRD |
| --- | --- | --- | --- |
| DB-01 | A inserts only id and title, then reads it back | Owner is A, defaults match the model, timestamps exist | TASK-01 |
| DB-02 | Edit fields, clear deadline, complete, reopen and delete | Changes persist, creation time stays fixed, update time reflects later statements, deletion removes the row | TASK-02–04 |
| DB-03 | Send whitespace-only titles, invalid enums, impossible and infinite dates, and null required fields directly | Each invalid write fails. A valid leap date and an absent deadline succeed | TASK-01–02 |
| DB-04 | B reads, edits and deletes A's known task before B has that ID | No row returned or changed. A still sees original values | SEC-01 |
| DB-05 | Try all four operations with no user token | No task data or successful writes | SEC-02 |
| DB-06 | Supply another owner on insert, transfer ownership on update, change id or forge timestamps | Each attempt fails. Verify both accounts independently | SEC-02 |
| DB-07 | B creates a task with the same UUID as A, then edits it | B sees only B's version. A's row remains intact | SEC-01 |
| DB-08 | Review three suggestions, exclude one, edit one and save | Two rows match the confirmed values. Cancelling a separate review adds none | AI-04–06 |
| DB-09 | Submit one valid and one invalid row, then repeat with a duplicate ID | Both requests fail without adding any rows or changing existing ones | ERR-04 |
| DB-10 | Drop the response after commit, reconcile, then replay the same payload | Original rows appear once, with no overwrite or extra rows | ERR-01, ERR-04 |
| DB-11 | Page through rows sharing a creation timestamp | Every owned ID appears exactly once on an unchanged dataset | SEC-01 |
| DB-12 | Delete disposable account A | A's tasks disappear. B's tasks remain intact | Lifecycle |
| DB-13 | Rebuild from a clean checkout and inspect client configuration | Schema and policies reproduce. No privileged key is bundled | REL-02, SEC-03 |

Phase 4 covers provider authentication, validation and unauthorized extraction tests. The mobile app must still enforce review before saving. The database cannot distinguish a reviewed suggestion from a manual task, and both follow the same ownership rules.

## References

- Supabase [managing user data](https://supabase.com/docs/guides/auth/managing-user-data), [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [column privileges](https://supabase.com/docs/guides/database/postgres/column-level-security)
- PostgreSQL [row security and integrity constraints](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- PostgREST [request transactions and rollback](https://docs.postgrest.org/en/stable/references/transactions.html)
