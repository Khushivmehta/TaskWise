import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { localDate, priorities, type Fields } from '../tasks/model';

const responseSchema = z.strictObject({
  tasks: z.array(z.strictObject({
    title: z.string().trim().min(1),
    description: z.string(),
    priority: z.enum(priorities),
    deadline: z.iso.date().refine(value => !value.startsWith('0000-')).nullable(),
  })).max(20),
});

const errors = {
  INVALID_INPUT: 'Check the note and your device date, then try again.',
  INPUT_TOO_LONG: 'Shorten the note to 5,000 characters or fewer.',
  TOO_MANY_TASKS: 'This note contains more than 20 tasks. Split it into smaller notes.',
  REFUSED: 'Try rephrasing this note or enter the task manually.',
  AUTH_REQUIRED: 'Your session expired. Sign in again to continue.',
  INVALID_OUTPUT: 'We couldn’t validate the suggestions. Try again or revise the note.',
  UNAVAILABLE: 'Extraction is unavailable. Try again later or add a task manually.',
  TIMEOUT: 'Extraction took too long. Your note is still here.',
  RATE_LIMITED: 'Too many requests. Please wait before trying again.',
  NETWORK: 'Check your connection and try again.',
};

export class ExtractionError extends Error {
  constructor(code: keyof typeof errors, readonly retryAfter = 0) {
    super(errors[code]);
  }
}

export function parseSuggestions(value: unknown): Fields[] {
  const result = responseSchema.safeParse(value);
  if (!result.success) throw new ExtractionError('INVALID_OUTPUT');
  return result.data.tasks.map(task => ({ ...task, status: 'pending' }));
}

async function failure(response?: Response) {
  if (!response) return new ExtractionError('NETWORK');
  if (response.status === 429) {
    const seconds = Number(response.headers.get('retry-after'));
    return new ExtractionError('RATE_LIMITED', Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 60);
  }
  if (response.status === 401) return new ExtractionError('AUTH_REQUIRED');
  if (response.status === 504) return new ExtractionError('TIMEOUT');
  const body = await response.json().catch(() => null);
  const code = body?.error?.code;
  return new ExtractionError(typeof code === 'string' && Object.hasOwn(errors, code)
    ? code as keyof typeof errors : 'UNAVAILABLE');
}

export async function extract(text: string, signal: AbortSignal): Promise<Fields[]> {
  if (!supabase) throw new ExtractionError('UNAVAILABLE');
  const body = { text, localDate: localDate(new Date()) };
  const invoke = () => supabase!.functions.invoke('extract-tasks', { body, signal, timeout: 35000 });
  let result = await invoke();
  // Only an explicit authentication rejection permits a single automatic retry.
  if (result.response?.status === 401 && !signal.aborted) {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session && !signal.aborted) result = await invoke();
  }
  if (result.error) throw await failure(result.response);
  return parseSuggestions(result.data);
}
