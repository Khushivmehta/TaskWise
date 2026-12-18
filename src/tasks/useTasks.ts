import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { loadTasks, saveChange, type Outcome } from './api';
import type { Change, Task } from './model';

export function useTasks(owner: string) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<{ change: Change; result: Outcome } | null>(null);
  const writing = useRef(false);
  const generation = useRef(0);
  const active = useRef(false);

  const read = useCallback(() => {
    const ticket = ++generation.current;
    const current = () => active.current && ticket === generation.current;
    return loadTasks(owner).then(next => {
      if (current()) {
        setTasks(next);
        setFailed(false);
      }
    }).catch(() => {
      if (current()) setFailed(true);
    }).finally(() => {
      if (current()) setLoading(false);
    });
  }, [owner]);

  const refresh = useCallback(() => {
    setLoading(true);
    setFailed(false);
    return read();
  }, [read]);

  useEffect(() => {
    active.current = true;
    void read();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !writing.current) void refresh();
    });
    return () => { active.current = false; sub.remove(); };
  }, [read, refresh]);

  async function write(change: Change, checkOnly = false) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    try {
      const result = await saveChange(owner, change, checkOnly);
      if (!active.current) return false;
      if (result !== 'saved') {
        setIssue({ change, result });
        return false;
      }
      setIssue(null);
      setTasks(old => {
        if (change.kind === 'insert') {
          const ids = new Set(change.tasks.map(t => t.id));
          return [...change.tasks, ...old.filter(t => !ids.has(t.id))];
        }
        if (change.kind === 'delete') return old.filter(t => t.id !== change.before.id);
        return old.map(t => t.id === change.before.id ? change.after : t);
      });
      void refresh();
      return true;
    } finally {
      writing.current = false;
      if (active.current) setBusy(false);
    }
  }

  return { tasks, loading, failed, refresh, busy, write, issue, dismiss: () => setIssue(null) };
}
