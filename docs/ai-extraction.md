# AI task extraction

[Server handler](../supabase/functions/extract-tasks/handler.ts) · [Gemini adapter](../supabase/functions/extract-tasks/gemini.ts) · [Prompt](../supabase/functions/extract-tasks/prompt.ts) · [Response schema](extraction-response.schema.json)

## From note to drafts

The app sends a bearer token and a JSON body to `extract-tasks`. The phone captures its local calendar date when the user submits the note. For example, a request made on a Wednesday might contain the following.

```json
{
  "text": "Fix the authentication bug by Friday. It's the highest priority.",
  "localDate": "2026-12-16"
}
```

The [handler](../supabase/functions/extract-tasks/handler.ts) verifies the user with Supabase Auth and rejects anonymous accounts. It [validates the input](../supabase/functions/extract-tasks/contract.ts) and reserves a [quota slot](database.md#extraction-rate-limit) before contacting Gemini. Input is limited to 5,000 Unicode code points and a 64 KiB request body.

Gemini receives the note and date with separate system instructions and an output schema. The provider request excludes account details, task history and session credentials. The adapter sets `store: false` and uses a 20-second timeout. The server keeps the API key in its environment.

The following response illustrates the expected fields.

```json
{
  "tasks": [
    {
      "title": "Fix the authentication bug",
      "description": "",
      "priority": "high",
      "deadline": "2026-12-18"
    }
  ]
}
```

The prompt asks Gemini to skip completed or cancelled actions, apply corrections to the relevant task and leave ambiguous dates unset. A bare weekday means its first occurrence on or after the local date. Relative dates can still be misinterpreted, so users can compare suggestions with the original note.

## Validation and recovery

The server accepts a single completed JSON result. Both the server and [mobile client](../src/extraction/api.ts) validate the entire response with strict Zod schemas. Unexpected fields, blank titles, invalid priorities and impossible calendar dates invalidate the batch. The provider schema allows a 21st task to signal overflow. The server rejects more than 20 suggestions instead of silently dropping tasks.

| Result | App behavior |
| --- | --- |
| Valid empty list | Shows that no tasks were found and retains the note |
| Invalid input or excessive length | Prompts the user to revise the note |
| Authentication rejection | Attempts one session refresh and retries if it succeeds |
| Refusal or too many tasks | Suggests rephrasing or splitting the note |
| Rate limit | Shows a countdown based on the retry delay |
| Invalid output, timeout or outage | Preserves the note for retry or manual entry |

The phone assigns pending status to each draft. Users can edit or exclude suggestions and return to the note without writing tasks. Only confirmation inserts the selected drafts. Retrying a save does not call Gemini again.

## Configuration and evidence

The [example environment](../supabase/functions/.env.example) specifies `gemini-3.1-flash-lite`, the model used in the Android walkthrough. If the model variable is omitted, the function defaults to `gemini-3.5-flash-lite`. The default model returned a high-demand error during testing.

The [20 reference cases](extraction-examples.json) contain expected outputs for deterministic validation. They do not measure live model accuracy. See [provider checks](testing.md#live-provider-checks) for the cases run against Gemini and the results.
