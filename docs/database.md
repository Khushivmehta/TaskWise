# Database and access control

[Task migration](../supabase/migrations/20261217034710_create_tasks.sql) · [Quota migration](../supabase/migrations/20261217035530_extraction_limits.sql) · [Security tests](../supabase/tests/security.sql)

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

A trigger trims titles and updates the modification timestamp. Constraints reject empty titles, unsupported priorities and statuses, and invalid deadline ranges. A deadline is a calendar date, so moving between time zones does not shift the stored day.

## Ownership and permissions

The primary key is `(user_id, id)`. An ID generated on the phone is unique within its owner’s list. The database takes the owner from the authenticated session. Deleting the Auth account cascades to its tasks and quota record. Signing out leaves the rows intact.

Row Level Security applies to all four operations on `public.tasks`. The anonymous role has no task access. Authenticated sessions have these permissions.

| Operation | Allowed fields | Ownership rule |
| --- | --- | --- |
| Read | All columns | Only rows belonging to the caller |
| Insert | ID and the five task fields | The new row must belong to the caller |
| Update | Title, description, status, priority and deadline | Both the existing and updated row must belong to the caller |
| Delete | Whole row | Only rows belonging to the caller |

Column grants prevent clients from assigning ownership, changing an ID or writing timestamps. The app also scopes mutations by owner and ID and checks the returned IDs, since an inaccessible row can produce an empty result.

## Ordering and batch saves

The index on `(user_id, status, created_at DESC, id DESC)` supports the two status queries. The last timestamp and ID form each page cursor. The ID breaks ties when several tasks share a creation timestamp.

One multi-row insert saves the selected drafts. A constraint failure rolls back the batch. The [app’s recovery logic](architecture.md#saving-and-recovery) handles a lost response using the original IDs.

## Extraction rate limit

The Edge Function calls `public.reserve_extraction()` with the caller’s bearer token. The function runs with the caller’s privileges and derives the user ID from `auth.uid()`. Anonymous callers cannot execute it.

The private quota table stores up to five timestamps per user. The function locks that user’s row, reads the server clock and drops timestamps outside the last 60 seconds. It returns zero after reserving a slot or the number of seconds until a slot becomes available. The transaction ends before the Gemini call. Provider failures still consume a reservation.

The local Data API excludes the private schema. Its tables also have ownership policies. See the [integration checks](testing.md#local-backend-checks) for direct API, concurrency and permission tests.
