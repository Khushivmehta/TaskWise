import { strict as assert } from "node:assert";
import { validateOutput } from "../functions/extract-tasks/contract.ts";
import { handler } from "../functions/extract-tasks/handler.ts";
import { gemini } from "../functions/extract-tasks/gemini.ts";
import examples from "../../docs/extraction-examples.json" with {
  type: "json",
};

const output = await new Deno.Command("supabase", {
  args: ["status", "-o", "env"],
}).output();
assert(output.success);
const settings = Object.fromEntries(
  [...new TextDecoder().decode(output.stdout).matchAll(/^(\w+)="([^"]+)"$/gm)]
    .map(([, k, v]) => [k, v]),
);
const url = "http://127.0.0.1:54321";
assert.equal(settings.API_URL, url);
const apiKey = settings.PUBLISHABLE_KEY;
const cleanup: string[] = [];
async function admin(path: string, method: string, data?: unknown) {
  const key = settings.SERVICE_ROLE_KEY;
  const response = await fetch(url + "/auth/v1/admin/users" + path, {
    method,
    headers: {
      apikey: key,
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
  });
  assert(
    response.ok,
    "Local fixture setup or cleanup failed: " + response.status,
  );
  return await response.json();
}
async function account() {
  const credentials = {
    email: "ex-" + crypto.randomUUID() + "@example.com",
    password: crypto.randomUUID(),
  };
  const user = await admin("", "POST", { ...credentials, email_confirm: true });
  cleanup.push(user.id);
  const login = await fetch(url + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: apiKey, "content-type": "application/json" },
    body: JSON.stringify(credentials),
  });
  assert(login.ok);
  return "Bearer " + (await login.json()).access_token;
}
let calls = 0;
const fixture = examples[0];
function invoke(authorization: string) {
  // New handler per call. Only the Gemini transport is simulated.
  const extract = gemini("unused", "unused", () => {
    calls++;
    return Promise.resolve(
      Response.json({
        status: "completed",
        steps: [{
          type: "model_output",
          content: [{ type: "text", text: JSON.stringify(fixture.expected) }],
        }],
      }),
    );
  });
  return handler({ url, apiKey, extract })(
    new Request(url + "/functions/v1/extract-tasks", {
      method: "POST",
      headers: { authorization },
      body: JSON.stringify(fixture.request),
    }),
  );
}
try {
  const a = await account(), b = await account();
  const responses = await Promise.all(
    Array.from({ length: 6 }, () => invoke(a)),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [
    200,
    200,
    200,
    200,
    200,
    429,
  ]);
  for (const response of responses) {
    if (response.ok) assert.deepEqual(await response.json(), fixture.expected);
    else assert(Number(response.headers.get("retry-after")) > 0);
  }
  assert.equal(calls, 5);
  assert.equal((await invoke(b)).status, 200);
  assert.equal(calls, 6);
  const headers = { authorization: a, apikey: apiKey };
  const tasks = await fetch(url + "/rest/v1/tasks?select=id", { headers });
  assert(tasks.ok);
  assert.deepEqual(await tasks.json(), []);
  const privateRows = await fetch(url + "/rest/v1/extraction_limits", {
    headers: { ...headers, "Accept-Profile": "private" },
  });
  assert(!privateRows.ok);
  const anon = await fetch(url + "/rest/v1/rpc/reserve_extraction", {
    method: "POST",
    headers: { apikey: apiKey },
  });
  assert([401, 403].includes(anon.status));
  console.log(
    "Concurrent quota, independent users, anonymous denial, private schema and zero task writes passed.",
  );
  if (Deno.args.includes("--gateway") || Deno.args.includes("--live")) {
    const endpoint = url + "/functions/v1/extract-tasks";
    const post = (body: unknown, token?: string) =>
      fetch(endpoint, {
        method: "POST",
        headers: {
          apikey: apiKey,
          "content-type": "application/json",
          ...(token ? { authorization: token } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(35000),
      });
    assert.equal((await post(fixture.request)).status, 401);
    assert.equal(
      (await post({ ...fixture.request, text: " " }, b)).status,
      400,
    );
    console.log("Gateway rejected missing authentication and blank notes.");
    if (Deno.args.includes("--live")) {
      // Explicit opt-in only. Submit the synthetic assignment example exactly once.
      const response = await post(fixture.request, b);
      assert(response.ok, "Live function returned HTTP " + response.status);
      const { tasks } = validateOutput(await response.json());
      assert.equal(tasks.length, 3);
      assert.equal(
        tasks.filter((t) =>
          t.deadline === "2026-12-17" && t.priority === "medium"
        ).length,
        2,
      );
      assert.equal(
        tasks.filter((t) =>
          t.deadline === "2026-12-18" && t.priority === "high"
        ).length,
        1,
      );
      console.log(
        "Live EX-01 result. Review titles and priority assignment manually.",
      );
      console.table(tasks);
    }
  }
  if (Deno.args.includes("--expiry")) {
    await new Promise((resolve) => setTimeout(resolve, 61000));
    assert.equal((await invoke(a)).status, 200);
    console.log(
      "A fresh reservation succeeded after the rolling window expired.",
    );
  }
} finally {
  for (const id of cleanup) await admin("/" + id, "DELETE");
}
