import { Failure, readInput } from "./contract.ts";
import type { gemini } from "./gemini.ts";

type Options = {
  url: string;
  apiKey: string;
  extract?: ReturnType<typeof gemini>;
  request?: typeof fetch;
};

export function handler({ url, apiKey, extract, request = fetch }: Options) {
  return async (req: Request) => {
    const headers = new Headers({ "cache-control": "no-store" });
    try {
      if (req.method !== "POST") {
        headers.set("allow", "POST");
        throw new Failure("METHOD_NOT_ALLOWED");
      }
      const token = req.headers.get("authorization");
      if (!token || !/^Bearer [^\s]+$/i.test(token)) {
        throw new Failure("AUTH_REQUIRED");
      }
      const authHeaders = { apikey: apiKey, Authorization: token };
      const user = await request(url + "/auth/v1/user", {
        headers: authHeaders,
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      if ([401, 403].includes(user.status)) throw new Failure("AUTH_REQUIRED");
      if (!user.ok) throw new Failure("UNAVAILABLE");
      const identity = await user.json();
      if (!identity?.id || identity.is_anonymous) {
        throw new Failure("AUTH_REQUIRED");
      }
      const input = await readInput(req);
      if (!extract) throw new Failure("UNAVAILABLE");

      // Forward the verified session. The RPC derives ownership from auth.uid().
      const reservation = await request(
        url + "/rest/v1/rpc/reserve_extraction",
        {
          method: "POST",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(5000),
          redirect: "error",
        },
      );
      if (reservation.status === 401) throw new Failure("AUTH_REQUIRED");
      if (!reservation.ok) throw new Failure("UNAVAILABLE");
      const delay = await reservation.json();
      if (!Number.isInteger(delay) || delay < 0) {
        throw new Failure("UNAVAILABLE");
      }
      if (delay > 0) throw new Failure("RATE_LIMITED", delay);
      return Response.json(await extract(input), { headers });
    } catch (e) {
      const failure = e instanceof Failure ? e : new Failure("UNAVAILABLE");
      if (failure.retryAfter) {
        headers.set("retry-after", String(failure.retryAfter));
      }
      return Response.json({ error: { code: failure.code } }, {
        status: failure.status,
        headers,
      });
    }
  };
}
