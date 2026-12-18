import { Failure, type Input, validateOutput } from "./contract.ts";
import { instructions } from "./prompt.ts";

const endpoint =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    tasks: {
      type: "array",
      maxItems: 21,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "description", "priority", "deadline"],
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          priority: { type: "string", enum: ["low", "medium", "high"] },
          deadline: { type: ["string", "null"] },
        },
      },
    },
  },
};

function parseInteraction(raw: string) {
  try {
    const data = JSON.parse(raw);
    if (
      data.status === "failed" &&
      ["safety", "blocked", "content_filter"].includes(data.error?.code)
    ) {
      throw new Failure("REFUSED");
    }
    if (data.status !== "completed" || !Array.isArray(data.steps)) {
      throw new Failure("INVALID_OUTPUT");
    }
    const outputs = data.steps.filter((s: { type: string }) =>
      s.type === "model_output"
    );
    const content = outputs[0]?.content;
    if (
      outputs.length !== 1 || !Array.isArray(content) || content.length !== 1
    ) throw new Failure("INVALID_OUTPUT");
    if (content[0].type === "refusal") throw new Failure("REFUSED");
    if (content[0].type !== "text" || typeof content[0].text !== "string") {
      throw new Failure("INVALID_OUTPUT");
    }
    return validateOutput(JSON.parse(content[0].text));
  } catch (e) {
    throw e instanceof Failure ? e : new Failure("INVALID_OUTPUT");
  }
}

export function gemini(
  key: string,
  model: string,
  send: typeof fetch = fetch,
  timeout = 20000,
) {
  return async (input: Input) => {
    const signal = AbortSignal.timeout(timeout);
    try {
      const response = await send(endpoint, {
        method: "POST",
        signal,
        redirect: "error",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": key,
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model,
          store: false,
          input: JSON.stringify(input),
          system_instruction: instructions,
          generation_config: { max_output_tokens: 4096 },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema,
          },
        }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (response.status === 429) {
          const delay = Number(response.headers.get("retry-after"));
          throw new Failure(
            "RATE_LIMITED",
            Number.isSafeInteger(delay) && delay > 0 ? delay : 60,
          );
        }
        throw new Failure("UNAVAILABLE");
      }
      return parseInteraction(await response.text());
    } catch (e) {
      if (e instanceof Failure) throw e;
      throw new Failure(signal.aborted ? "TIMEOUT" : "UNAVAILABLE");
    }
  };
}
