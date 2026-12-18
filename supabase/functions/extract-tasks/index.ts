import { gemini } from "./gemini.ts";
import { handler } from "./handler.ts";

const key = Deno.env.get("GEMINI_API_KEY")?.trim();
const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";

Deno.serve(handler({
  url: Deno.env.get("SUPABASE_URL")!,
  apiKey: Deno.env.get("SUPABASE_ANON_KEY")!,
  extract: key ? gemini(key, model) : undefined,
}));
