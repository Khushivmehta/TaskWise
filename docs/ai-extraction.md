# AI task extraction

Phase 4 · Implemented server contract · [Requirements](requirements.md) · [Architecture](architecture.md) · [Database](database.md)

A signed-in user submits notes and receives editable suggestions. The function cannot save tasks. The user confirms the selected drafts in a separate operation. Extraction failure leaves the original text available and manual task management usable.

## Request and response

Call `POST /functions/v1/extract-tasks` with a Supabase session bearer token, publishable key and JSON body. Use this exact two-field shape.

```json
{"text":"Call Sam tomorrow. It's urgent.","localDate":"2026-12-16"}
```

Verify the user token before any paid call. Reject extra properties, missing or non-string fields, whitespace-only notes and invalid dates. Limit the decoded text to 5,000 Unicode code points before trimming and the raw body to 64 KiB while reading. Capture localDate once from the phone's calendar at submission. Use local components, never a UTC timestamp slice. Validate a real Gregorian date in years 0001–9999. The date is context only and has no effect on authorization or rate limits.

A successful response uses the [JSON Schema](extraction-response.schema.json).

```json
{"tasks":[{"title":"Call Sam","description":"","priority":"high","deadline":"2026-12-17"}]}
```

Return HTTP 200 with an empty tasks array for valid notes without actions. Distinguish that from refusal, missing output or invalid JSON. The app assigns pending status and local review keys. It generates persistent UUIDs only when saving. Exclude ownership, status, timestamps, IDs and model commentary from the response.

The [Edge Function](../supabase/functions/extract-tasks/index.ts) uses the [prompt](../supabase/functions/extract-tasks/prompt.ts) and [strict validators](../supabase/functions/extract-tasks/contract.ts). See the [local verification instructions](../README.md#test-extraction-locally). The platform gateway may return its own 401 response before the handler runs. Handle that status independently of the error body.

## Provider and budget

Set `GEMINI_API_KEY` and `GEMINI_MODEL` on the server. The example environment selects `gemini-3.1-flash-lite`, used in the [live Android test](testing.md#live-android-walkthrough). If the model setting is omitted, the adapter defaults to `gemini-3.5-flash-lite`. The default model returned a high-demand error during testing.

Use one synchronous [Interactions API](https://ai.google.dev/gemini-api/docs/interactions) call with store=false, no history, no tools, no external retrieval and [structured JSON output](https://ai.google.dev/gemini-api/docs/structured-output). Send the trusted instructions separately from a JSON-encoded input object. Supply only text and localDate. Explain external processing before submission and use synthetic data in demos. Disabling interaction storage does not guarantee zero provider retention.

Derive a provider-compatible schema from the response contract. Keep required fields, types and priority enum. Omit unsupported keywords and enforce every rule independently on the server. Allow the provider to signal overflow with a 21st item. Reject any result over 20 before returning success. Never silently slice results. A model can omit actions, so keep source text accessible during review.

| Proposed control | Behavior |
| --- | --- |
| 20 seconds per provider call | Abort on timeout. Allow a longer client deadline so the function can report the error. |
| 4,096 output tokens | Reject incomplete output even if a partial JSON fragment parses. |
| 5 accepted calls per verified user per rolling minute | Enforce before calling Gemini using an atomic shared counter or request log. Key by verified user ID and server time. Include concurrent invocations across workers. |
| Project budget | Configure provider quotas before sharing. No automatic model retries, repair calls or fallback providers. |

Reserve capacity using the [database rate-limit function](database.md#extraction-rate-limit--phase-4-addition) under the verified caller's session. If enforcement is unavailable, return a temporary error before spending provider quota.

## System instruction

The [versioned prompt](../supabase/functions/extract-tasks/prompt.ts) defines action ownership, splitting, corrections, deadlines and priorities. It distinguishes the day to schedule a meeting from the day the meeting will occur.

## Validation and recovery

Require a completed provider response with a single usable JSON result. Parse once without stripping fences, coercing types or repairing malformed output. Validate the entire object with strict Zod schemas on the server and again on the phone. Trim titles and reject blank results. Check real calendar dates including leap years. An impossible date in the source should yield null. An impossible date returned as a deadline invalidates the entire response.

Return a stable error body such as `{"error":{"code":"INVALID_OUTPUT"}}`. Map codes to friendly messages on the phone. Never echo provider payloads, tokens, notes or stack traces. Handle gateway errors and non-JSON network failures separately.

| HTTP | Code | User experience |
| --- | --- | --- |
| 400 / 413 | INVALID_INPUT / INPUT_TOO_LONG | Explain what to change before submitting again. |
| 401 | AUTH_REQUIRED | Coordinate one session refresh or request sign-in. Never replay a paid request after an uncertain outcome. |
| 422 | TOO_MANY_TASKS / REFUSED | Ask the user to split or revise the note. |
| 429 | RATE_LIMITED | Honor Retry-After when available and show when retry becomes possible. |
| 502 | INVALID_OUTPUT | Explain that suggestions could not be validated and offer retry. |
| 503 / 504 | UNAVAILABLE / TIMEOUT | Preserve input, offer manual retry and leave manual creation available. |

Allow one active extraction per screen. Disable repeated taps and ignore late results after cancellation, replacement or account changes. Never send drafts to analytics. Log only request IDs, timing, result categories and counts.

## Review and save

Show the original note, editable suggestions and selected count. Select all initially. Disable saving with zero selected or any invalid selected draft. Deselecting an invalid draft removes it from validation. Back returns to the original text without a write. Clear private drafts on sign-out. Confirmed rows follow the [atomic save and retry rules](database.md). A save error retains edits without another model call.

## Evaluation plan

The [20 reference cases](extraction-examples.json) include fixed dates, expected outputs and the original assignment as EX-01. These are expected answers, not recorded model responses.

1. **Contract tests.** Validate fixtures in both runtimes. Mutate a valid reply to cover extra ownership fields, null or missing descriptions, whitespace titles, wrong priority, invalid dates, malformed JSON and a bad item among valid ones. Require rejection of the entire reply.
2. **Boundary tests.** Check 5,000 versus 5,001 code points including emoji, 20 versus 21 tasks, expired tokens, duplicate taps, concurrent rate limits, provider refusal, truncation, non-JSON errors, timeouts and stale results. Count provider calls. Unauthorized, over-limit and invalid requests must make zero calls.
3. **Live evaluation.** Run EX-01 three times and each remaining case once with the configured model. Match actions one-to-one by meaning regardless of order. Require correct recipients, priority, exact deadline or null and material supporting details. Count missed, extra and misattributed actions separately. Report fully correct cases out of 20 using the first run, plus EX-01 consistency out of three. Record model, prompt revision and date. Investigate every miss before release.
4. **End-to-end check.** With EX-01, verify all three suggestions and zero task writes. Edit one, deselect another and confirm exactly two saved rows. Repeat with cancellation, a failed save and an interrupted response. Check AI-01–06, ERR-01–04 and SEC-03 from the PRD.
