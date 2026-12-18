import { supabase } from '../lib/supabase';
import { fields, reconcile, type Change, type Status, type Task } from './model';

const columns = 'id,title,description,status,priority,deadline,created_at';
const table = () => supabase!.from('tasks');
type Cursor = { created_at: string; id: string };

async function listStatus(owner: string, status: Status, signal: AbortSignal) {
  const result: Task[] = [];
  let last: Cursor | undefined;
  // Fetch bounded pages. Only expose the complete list so counts and filters agree.
  for (;;) {
    let query = table().select(columns).eq('user_id', owner).eq('status', status)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
    if (last) {
      const { created_at: time, id } = last;
      query = query.or('created_at.lt.' + time + ',and(created_at.eq.' + time + ',id.lt.' + id + ')');
    }
    const { data, error } = await query.abortSignal(signal);
    if (error) throw error;
    result.push(...data as Task[]);
    if (data.length < 100) return result;
    last = data[data.length - 1];
  }
}

export async function loadTasks(owner: string) {
  const controller = new AbortController();
  // Bound the whole refresh, including SDK retries and paginated reads.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Task list timed out')), 12_000);
  });
  try {
    const pages = Promise.all([
      listStatus(owner, 'pending', controller.signal),
      listStatus(owner, 'completed', controller.signal),
    ]);
    const [pending, completed] = await Promise.race([pages, timeout]);
    return [...pending, ...completed];
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export type Outcome = 'saved' | 'retry' | 'conflict' | 'unknown' | 'rejected';

export async function saveChange(owner: string, change: Change, checkOnly = false): Promise<Outcome> {
  const ids = change.kind === 'insert' ? change.tasks.map(t => t.id) : [change.before.id];
  if (!checkOnly) {
    try {
      const write = change.kind === 'insert'
        ? table().insert(change.tasks.map(t => ({ id: t.id, ...fields(t) })))
        : (change.kind === 'delete' ? table().delete() : table().update(fields(change.after)))
          .eq('user_id', owner).eq('id', change.before.id);
      const { data, error, status } = await write.select('id');
      if (data && data.length === ids.length && ids.every(id => data.some(row => row.id === id))) return 'saved';
      if (error && status >= 400 && status < 500 && status !== 408 && error.code !== '23505') return 'rejected';
    } catch {
      // Transport errors can arrive after the transaction commits.
    }
  }
  try {
    const { data, error } = await table().select(columns).eq('user_id', owner).in('id', ids);
    return error ? 'unknown' : reconcile(change, data as Task[]);
  } catch {
    return 'unknown';
  }
}
