import { loadTasks, saveChange } from '../src/tasks/api';
import { empty, type Change } from '../src/tasks/model';
import { supabase } from '../src/lib/supabase';

jest.mock('../src/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
const from = jest.mocked(supabase!.from);
const tasks = ['one', 'two'].map(id => ({ ...empty, id, title: id }));
const change: Change = { kind: 'insert', tasks };

test('a dropped response after commit triggers reconciliation without a second insert', async () => {
  const insert = jest.fn(() => ({ select: async () => { throw new Error('connection lost'); } }));
  const ids = jest.fn().mockResolvedValue({ data: [...tasks].reverse(), error: null });
  const eq = jest.fn(() => ({ in: ids }));
  from.mockReturnValue({ insert, select: () => ({ eq }) } as unknown as ReturnType<typeof from>);
  expect(await saveChange('owner', change)).toBe('saved');
  expect(insert).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledWith(tasks);
  expect(eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(ids).toHaveBeenCalledWith('id', ['one', 'two']);
});

test('status checks never write while the network is down', async () => {
  const insert = jest.fn();
  const select = () => { throw new Error('offline'); };
  from.mockReturnValue({ insert, select } as unknown as ReturnType<typeof from>);
  expect(await saveChange('owner', change, true)).toBe('unknown');
  expect(insert).not.toHaveBeenCalled();
});

test('a stalled list times out and aborts both status reads', async () => {
  jest.useFakeTimers();
  try {
    const signals: AbortSignal[] = [];
    const query = {
      select: () => query, eq: () => query, order: () => query, limit: () => query,
      abortSignal(signal: AbortSignal) {
        signals.push(signal);
        return new Promise(() => {});
      },
    };
    from.mockReturnValue(query as unknown as ReturnType<typeof from>);
    const failure = expect(loadTasks('owner')).rejects.toThrow('Task list timed out');
    await jest.advanceTimersByTimeAsync(12_000);
    await failure;
    expect(signals).toHaveLength(2);
    expect(signals.every(signal => signal.aborted)).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});
