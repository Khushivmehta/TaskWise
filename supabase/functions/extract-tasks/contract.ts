import { z } from "zod";

const statuses = {
  INVALID_INPUT: 400,
  AUTH_REQUIRED: 401,
  METHOD_NOT_ALLOWED: 405,
  INPUT_TOO_LONG: 413,
  TOO_MANY_TASKS: 422,
  REFUSED: 422,
  RATE_LIMITED: 429,
  INVALID_OUTPUT: 502,
  UNAVAILABLE: 503,
  TIMEOUT: 504,
};

export class Failure extends Error {
  constructor(
    readonly code: keyof typeof statuses,
    readonly retryAfter?: number,
  ) {
    super(code);
  }
  get status() {
    return statuses[this.code];
  }
}

const date = z.iso.date().refine((value) => !value.startsWith("0000-"));
const request = z.strictObject({ text: z.string(), localDate: date });
export type Input = z.infer<typeof request>;
const task = z.strictObject({
  title: z.string().trim().min(1),
  description: z.string(),
  priority: z.enum(["low", "medium", "high"]),
  deadline: date.nullable(),
});
const output = z.strictObject({ tasks: z.array(task) });

export async function readInput(req: Request): Promise<Input> {
  const limit = 65536;
  if (Number(req.headers.get("content-length")) > limit) {
    throw new Failure("INPUT_TOO_LONG");
  }
  const reader = req.body?.getReader();
  if (!reader) throw new Failure("INVALID_INPUT");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "", bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        throw new Failure("INPUT_TOO_LONG");
      }
      raw += decoder.decode(value, { stream: true });
    }
    const parsed = request.safeParse(JSON.parse(raw + decoder.decode()));
    if (!parsed.success || !parsed.data.text.trim()) {
      throw new Failure("INVALID_INPUT");
    }
    if ([...parsed.data.text].length > 5000) {
      throw new Failure("INPUT_TOO_LONG");
    }
    return { ...parsed.data, text: parsed.data.text.trim() };
  } catch (error) {
    throw error instanceof Failure ? error : new Failure("INVALID_INPUT");
  } finally {
    reader.releaseLock();
  }
}

export function validateOutput(value: unknown) {
  const result = output.safeParse(value);
  if (!result.success) throw new Failure("INVALID_OUTPUT");
  if (result.data.tasks.length > 20) throw new Failure("TOO_MANY_TASKS");
  return result.data;
}
