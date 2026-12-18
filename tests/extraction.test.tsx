import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { randomUUID } from 'expo-crypto';
import { Account } from '../src/auth/session';
import Home from '../src/app';
import { supabase } from '../src/lib/supabase';
import { extract, parseSuggestions } from '../src/extraction/api';
import { sample } from '../src/extraction/ReviewFlow';
import { loadTasks, saveChange } from '../src/tasks/api';
import examples from '../docs/extraction-examples.json';

jest.mock('../src/lib/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() }, auth: { refreshSession: jest.fn() } },
}));
jest.mock('../src/tasks/api', () => ({ loadTasks: jest.fn(), saveChange: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

const invoke = jest.mocked(supabase!.functions.invoke);
const save = jest.mocked(saveChange);
const { expected } = examples[0];
const press = (title: string) => fireEvent.press(screen.getByText(title));

beforeEach(() => {
  jest.clearAllMocks();
  invoke.mockReset();
  jest.mocked(randomUUID).mockReset();
  jest.mocked(loadTasks).mockResolvedValue([]);
  jest.mocked(randomUUID).mockReturnValueOnce('one').mockReturnValueOnce('two');
  invoke.mockResolvedValue({ data: expected, error: null });
  save.mockResolvedValue('saved');
});

async function start() {
  await render(<Account.Provider value="demo"><Home /></Account.Provider>);
  await press('✦ Extract with AI');
  await press('Use sample note');
}

test('all reference outputs are accepted, with pending status assigned by the app', () => {
  expect(sample).toBe(examples[0].request.text);
  for (const example of examples) {
    expect(parseSuggestions(example.expected)).toEqual(example.expected.tasks.map(task => ({ ...task, status: 'pending' })));
  }
  for (const invalid of [{ title: ' ' }, { status: 'completed' }, { user_id: 'abc' },
    { deadline: '2026-02-29' }, { description: null }, { priority: 'critical' }]) {
    expect(() => parseSuggestions({ tasks: [...expected.tasks, { ...expected.tasks[0], ...invalid }] })).toThrow();
  }
  expect(() => parseSuggestions({ tasks: Array(21).fill(expected.tasks[0]) })).toThrow();
});

test('review is private until confirmation and a rejected batch preserves the same IDs on retry', async () => {
  save.mockResolvedValueOnce('rejected');
  await start();
  await press('✦ Extract tasks');
  await press('+ Original note');
  expect(screen.getByText(sample)).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Include Schedule a meeting with Peter'));
  await press('Review the marketing report');
  await fireEvent.changeText(screen.getByLabelText('Task title'), 'Review the Q4 report');
  await press('Apply changes');
  expect(save).not.toHaveBeenCalled();
  expect(randomUUID).not.toHaveBeenCalled();
  await press('Save 2 tasks');
  expect(screen.getByText('Review the Q4 report')).toBeOnTheScreen();
  await press('Retry');
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0]).toEqual(save.mock.calls[1]);
  expect(save.mock.calls[0][1]).toEqual({ kind: 'insert', tasks: [
    { ...expected.tasks[0], id: 'one', title: 'Review the Q4 report', status: 'pending' },
    { ...expected.tasks[2], id: 'two', status: 'pending' },
  ] });
  expect(screen.getByText('2 tasks saved')).toBeOnTheScreen();
});

test('nothing selected blocks saving and back restores the note', async () => {
  await start();
  await press('✦ Extract tasks');
  for (const task of expected.tasks) await fireEvent.press(screen.getByLabelText('Include ' + task.title));
  expect(screen.getByRole('button', { name: 'Save 0 tasks' })).toBeDisabled();
  await press('‹ Back');
  expect(screen.getByLabelText('Notes')).toHaveDisplayValue(sample);
  expect(save).not.toHaveBeenCalled();
});

test('invalid sizes never invoke the function, empty and malformed replies keep input', async () => {
  await start();
  const notes = screen.getByLabelText('Notes');
  for (const text of ['  ', '😀'.repeat(5001)]) {
    await fireEvent.changeText(notes, text);
    expect(screen.getByRole('button', { name: '✦ Extract tasks' })).toBeDisabled();
  }
  expect(invoke).not.toHaveBeenCalled();
  await fireEvent.changeText(notes, 'Call Sam');
  invoke.mockResolvedValueOnce({ data: { tasks: [] }, error: null })
    .mockResolvedValueOnce({ data: {}, error: null });
  await press('✦ Extract tasks');
  expect(screen.getByText(/No tasks found/)).toBeOnTheScreen();
  await press('✦ Extract tasks');
  expect(screen.getByText(/couldn’t validate/)).toBeOnTheScreen();
  expect(notes).toHaveDisplayValue('Call Sam');
  expect(save).not.toHaveBeenCalled();
});

test('cancelling an in-flight request ignores a late success', async () => {
  const pending = Promise.withResolvers<{ data: typeof expected; error: null }>();
  invoke.mockReturnValueOnce(pending.promise);
  await start();
  await press('✦ Extract tasks');
  expect(screen.getByRole('button', { name: 'Extracting…' })).toBeDisabled();
  await press('Cancel extraction');
  await act(async () => pending.resolve({ data: expected, error: null }));
  expect(screen.getByLabelText('Notes')).toHaveDisplayValue(sample);
  expect(screen.queryByText('Review tasks')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

test('rate limits preserve the delay without retrying the provider', async () => {
  invoke.mockResolvedValueOnce({ data: null, error: new Error(), response: {
    status: 429, headers: new Headers({ 'retry-after': '13' }),
  } as Response });
  await expect(extract(sample, new AbortController().signal)).rejects.toMatchObject({ retryAfter: 13 });
  expect(invoke).toHaveBeenCalledTimes(1);
});

test('a 401 refreshes once and retries with the original local date', async () => {
  const refresh = jest.mocked(supabase!.auth.refreshSession);
  refresh.mockResolvedValueOnce({ data: { session: {}, user: {} }, error: null } as Awaited<ReturnType<typeof refresh>>);
  invoke.mockResolvedValueOnce({ data: null, error: new Error(), response: { status: 401 } as Response });
  await extract(sample, new AbortController().signal);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls[1][1]?.body).toEqual(invoke.mock.calls[0][1]?.body);
});

test('the provider outage keeps notes editable and never sends a write', async () => {
  invoke.mockResolvedValueOnce({ data: null, error: new Error(), response: {
    status: 503, json: async () => ({ error: { code: 'UNAVAILABLE' } }),
  } as Response });
  await start();
  await press('✦ Extract tasks');
  expect(screen.getByText(/Extraction is unavailable/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Notes')).toHaveDisplayValue(sample);
  await press('‹ Back');
  expect(screen.getByText('＋ Add task')).toBeOnTheScreen();
  expect(save).not.toHaveBeenCalled();
});

test('switching accounts aborts extraction and discards the previous note and results', async () => {
  const pending = Promise.withResolvers<{ data: typeof expected; error: null }>();
  invoke.mockReturnValueOnce(pending.promise);
  await start();
  await press('✦ Extract tasks');
  const signal = invoke.mock.calls[0][1]?.signal;
  await screen.rerender(<Account.Provider value="B"><Home /></Account.Provider>);
  expect(signal?.aborted).toBe(true);
  await act(async () => pending.resolve({ data: expected, error: null }));
  await press('✦ Extract with AI');
  expect(screen.getByLabelText('Notes')).toHaveDisplayValue('');
  expect(screen.queryByText('Review tasks')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});
