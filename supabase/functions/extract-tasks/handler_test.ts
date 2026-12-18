import { deepStrictEqual as equal, ok } from "node:assert/strict";
import { handler } from "./handler.ts";
import { gemini } from "./gemini.ts";
import examples from "../../../docs/extraction-examples.json" with {
  type: "json",
};

const input = examples[0].request;
const sample = examples[0].expected;
const task = sample.tasks[0];
function envelope(text: string, status = "completed") {
  return {
    status,
    steps: [{ type: "model_output", content: [{ type: "text", text }] }],
  };
}

function setup(
  reply: () => Response | Promise<Response>,
  delay = 0,
  userStatus = 200,
  timeout = 20000,
) {
  let reservations = 0, calls = 0;
  const serve = handler({
    url: "http://local",
    apiKey: "publishable",
    request: (url, options) => {
      equal(
        new Headers(options?.headers).get("authorization"),
        "Bearer session",
      );
      if (url === "http://local/auth/v1/user") {
        return Promise.resolve(
          Response.json({ id: "a" }, { status: userStatus }),
        );
      }
      equal(url, "http://local/rest/v1/rpc/reserve_extraction");
      reservations++;
      return Promise.resolve(Response.json(delay));
    },
    extract: gemini("secret", "model", async (_, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      equal(body.store, false);
      equal(body.generation_config.max_output_tokens, 4096);
      equal(body.response_format.mime_type, "application/json");
      equal(Object.keys(JSON.parse(body.input)).sort(), ["localDate", "text"]);
      ok(!new Headers(init?.headers).has("authorization"));
      return await reply();
    }, timeout),
  });
  return {
    post: (body: unknown = input, auth = true) =>
      serve(
        new Request("http://local", {
          method: "POST",
          body: typeof body === "string" ? body : JSON.stringify(body),
          headers: auth ? { authorization: "Bearer session" } : {},
        }),
      ),
    counts: () => [reservations, calls],
  };
}

async function check(response: Response, status: number, code: string) {
  equal(response.status, status);
  equal(await response.json(), { error: { code } });
}

Deno.test("all 20 example envelopes validate including empty results", async () => {
  equal(examples.length, 20);
  for (const example of examples) {
    const service = setup(() =>
      Response.json(envelope(JSON.stringify(example.expected)))
    );
    const response = await service.post(example.request);
    equal(response.status, 200);
    equal(await response.json(), example.expected);
    equal(service.counts(), [1, 1]);
  }
});

Deno.test("unauthorized, malformed and oversized notes never consume quota", async () => {
  const service = setup(() => Response.json({}));
  await check(await service.post(input, false), 401, "AUTH_REQUIRED");
  for (
    const value of [
      "{",
      null,
      {},
      { ...input, text: 3 },
      { ...input, text: "  " },
      { ...input, localDate: "2026-02-29" },
      { ...input, localDate: "0000-01-01" },
      { ...input, user_id: "b" },
    ]
  ) await check(await service.post(value), 400, "INVALID_INPUT");
  for (const text of ["😀".repeat(5001), "a".repeat(65537)]) {
    await check(await service.post({ ...input, text }), 413, "INPUT_TOO_LONG");
  }
  equal(service.counts(), [0, 0]);
  const expired = setup(() => Response.json({}), 0, 401);
  await check(await expired.post(), 401, "AUTH_REQUIRED");
  equal(expired.counts(), [0, 0]);
});

Deno.test("Unicode boundary, maximum count and overflow", async () => {
  for (const size of [20, 21]) {
    const value = { tasks: Array(size).fill(task) };
    const service = setup(() => Response.json(envelope(JSON.stringify(value))));
    const r = await service.post({ ...input, text: "😀".repeat(5000) });
    if (size === 20) equal(await r.json(), value);
    else await check(r, 422, "TOO_MANY_TASKS");
  }
});

Deno.test("reject the entire batch for invalid or privileged fields", async () => {
  for (
    const patch of [
      { title: " " },
      { deadline: "2026-02-29" },
      { priority: "urgent" },
      { user_id: "b" },
      { status: "completed" },
      { description: null },
      { title: undefined },
    ]
  ) {
    const text = JSON.stringify({ tasks: [task, { ...task, ...patch }] });
    await check(
      await setup(() => Response.json(envelope(text))).post(),
      502,
      "INVALID_OUTPUT",
    );
  }
});

Deno.test("invalid JSON, incomplete output, refusal and provider errors are sanitized", async () => {
  for (
    const response of [
      new Response("secret"),
      Response.json(envelope("malformed")),
      Response.json(envelope(JSON.stringify(sample), "incomplete")),
      Response.json({ status: "completed", steps: [] }),
    ]
  ) {
    await check(await setup(() => response).post(), 502, "INVALID_OUTPUT");
  }
  await check(
    await setup(() =>
      Response.json({ status: "failed", error: { code: "safety" } })
    ).post(),
    422,
    "REFUSED",
  );
  await check(
    await setup(() => new Response("secret", { status: 500 })).post(),
    503,
    "UNAVAILABLE",
  );
  const r = await setup(() =>
    new Response(null, { status: 429, headers: { "Retry-After": "7" } })
  ).post();
  equal(r.headers.get("retry-after"), "7");
  await check(r, 429, "RATE_LIMITED");
});

Deno.test("quota denial or failure prevents provider calls", async () => {
  for (const wait of [33, -1]) {
    const service = setup(() => Response.json({}), wait);
    const r = await service.post();
    if (wait > 0) {
      equal(r.headers.get("retry-after"), "33");
      await check(r, 429, "RATE_LIMITED");
    } else await check(r, 503, "UNAVAILABLE");
    equal(service.counts(), [1, 0]);
  }
});

Deno.test("timeout aborts a single provider call", async () => {
  const extract = gemini(
    "secret",
    "model",
    (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
        );
      }),
    10,
  );
  const serve = handler({
    url: "http://local",
    apiKey: "public",
    extract,
    request: (url) =>
      Promise.resolve(
        Response.json(String(url).endsWith("/user") ? { id: "a" } : 0),
      ),
  });
  await check(
    await serve(
      new Request("http://local", {
        method: "POST",
        body: JSON.stringify(input),
        headers: { authorization: "Bearer session" },
      }),
    ),
    504,
    "TIMEOUT",
  );
});
