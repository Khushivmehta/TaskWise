export const priorities = ['low', 'medium', 'high'] as const;
export type Status = 'pending' | 'completed';
export type Fields = {
  title: string;
  description: string;
  priority: typeof priorities[number];
  status: Status;
  deadline: string | null;
};
export type Task = Fields & { id: string };
export const empty: Fields = {
  title: '', description: '', priority: 'medium', status: 'pending', deadline: null,
};

export function fields({ title, description, priority, status, deadline }: Fields): Fields {
  return { title: title.trim(), description, priority, status, deadline };
}

export function localDate(date: Date) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

export function dateLabel(day: string | null, now = new Date()) {
  if (!day) return 'No deadline';
  if (day === localDate(now)) return 'Today';
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (day === localDate(tomorrow)) return 'Tomorrow';
  const date = new Date(day + 'T12:00:00');
  return date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export type Change =
  | { kind: 'insert'; tasks: Task[] }
  | { kind: 'update'; before: Task; after: Task }
  | { kind: 'delete'; before: Task };

function matches(a: Task, b: Task) {
  return a.id === b.id && a.title === b.title && a.description === b.description &&
    a.priority === b.priority && a.status === b.status && a.deadline === b.deadline;
}

// Resolve a lost write response by comparing only the submitted IDs for this owner.
export function reconcile(change: Change, stored: Task[]) {
  if (change.kind === 'insert') {
    if (!stored.length) return 'retry';
    return stored.length === change.tasks.length &&
      change.tasks.every(task => stored.some(row => matches(task, row))) ? 'saved' : 'conflict';
  }
  if (change.kind === 'delete' && !stored.length) return 'saved';
  if (!stored.length) return 'conflict';
  if (change.kind === 'update' && matches(change.after, stored[0])) return 'saved';
  return matches(change.before, stored[0]) ? 'retry' : 'conflict';
}
