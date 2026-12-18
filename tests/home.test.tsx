import { useTasks } from '../src/tasks/useTasks';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Account } from '../src/auth/session';
import { loadTasks, saveChange } from '../src/tasks/api';
import { empty } from '../src/tasks/model';
import Home from '../src/app';
import { supabase } from '../src/lib/supabase';

jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { signOut: jest.fn() } },
}));

jest.mock('../src/tasks/api', () => ({ loadTasks: jest.fn(), saveChange: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'test-id' }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

const load = jest.mocked(loadTasks);
const save = jest.mocked(saveChange);
beforeEach(() => {
  jest.clearAllMocks();
  load.mockResolvedValue([]);
  save.mockResolvedValue('saved');
});

async function openHome() {
  await render(<Account.Provider value="A"><Home /></Account.Provider>);
}

test('blank titles cannot be saved and uncertain writes retain the same payload', async () => {
  save.mockResolvedValueOnce('unknown');
  await openHome();
  await fireEvent.press(screen.getByText(/Add task$/));
  const input = screen.getByLabelText('Task title');
  await fireEvent.changeText(input, '  ');
  expect(screen.getByRole('button', { name: 'Save task' })).toBeDisabled();
  await fireEvent.changeText(input, '  Buy milk  ');
  await fireEvent.press(screen.getByText('High'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save task' }));
  const change = { kind: 'insert', tasks: [{ ...empty, title: 'Buy milk', priority: 'high', id: 'test-id' }] };
  expect(save).toHaveBeenCalledWith('A', change, false);
  await fireEvent.press(screen.getByText('Check status'));
  expect(save).toHaveBeenCalledWith('A', change, true);
  expect(screen.queryByText('New task')).toBeNull();
});

test('filters, completion and cancelled edits preserve the right task', async () => {
  const item = { ...empty, title: 'Report', id: 'a' };
  load.mockResolvedValue([item]);
  await openHome();
  await fireEvent.press(screen.getByText('Done'));
  expect(screen.queryByText('Report')).toBeNull();
  await fireEvent.press(screen.getByText('All'));
  await fireEvent.press(screen.getByText('Report'));
  await fireEvent.changeText(screen.getByLabelText('Task title'), 'Unsaved');
  await fireEvent.press(screen.getByText('Cancel'));
  expect(save).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Complete Report'));
  expect(save).toHaveBeenCalledWith('A', { kind: 'update', before: item, after: { ...item, status: 'completed' } }, false);
});

test('load failure offers retry instead of showing an empty list', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  await openHome();
  expect(screen.queryByText(/Your list is empty/)).toBeNull();
  await fireEvent.press(screen.getByText('Retry'));
  expect(screen.getByText(/Your list is empty/)).toBeOnTheScreen();
});

test('failed sign-out is visible and can be retried on this device', async () => {
  const signOut = jest.mocked(supabase!.auth.signOut);
  signOut.mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce({ error: null });
  await openHome();
  await fireEvent.press(screen.getByText('Sign out'));
  expect(screen.getByText(/Sign-out failed/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Sign out'));
  expect(signOut).toHaveBeenCalledTimes(2);
  expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('a late task list cannot replace the next account’s tasks', async () => {
  const late = Promise.withResolvers<Awaited<ReturnType<typeof loadTasks>>>();
  load.mockReturnValueOnce(late.promise).mockResolvedValueOnce([{ ...empty, title: 'Only B', id: 'b' }]);
  await openHome();
  await screen.rerender(<Account.Provider value="B"><Home /></Account.Provider>);
  await act(async () => late.resolve([{ ...empty, title: 'Only A', id: 'a' }]));
  expect(screen.queryByText('Only A')).toBeNull();
  expect(screen.getByText('Only B')).toBeOnTheScreen();
});

test('duplicate saves are ignored and a failed refresh retries only the read', async () => {
  const task = { ...empty, title: 'Once', id: 'once' };
  const change = { kind: 'insert' as const, tasks: [task] };
  load.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([task]);
  const { result } = await renderHook(() => useTasks('A'));
  await act(async () => {
    const first = result.current.write(change);
    const second = result.current.write(change);
    expect(await Promise.all([first, second])).toEqual([true, false]);
  });
  expect(result.current.failed).toBe(true);
  expect(result.current.tasks).toEqual([task]);
  await act(async () => result.current.refresh());
  expect(result.current.failed).toBe(false);
  expect(result.current.tasks).toEqual([task]);
  expect(save).toHaveBeenCalledTimes(1);
});
