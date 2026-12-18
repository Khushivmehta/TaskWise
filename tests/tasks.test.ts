import { dateLabel, empty, fields, localDate, reconcile, type Change } from '../src/tasks/model';

const first = { ...empty, title: 'One', id: 'a' };
const second = { ...empty, title: 'Two', id: 'b' };
const batch: Change = { kind: 'insert', tasks: [first, second] };

test('uncertain batches reconcile by ID and values, independent of order', () => {
  expect(reconcile(batch, [second, first])).toBe('saved');
  expect(reconcile(batch, [])).toBe('retry');
  expect(reconcile(batch, [first])).toBe('conflict');
  expect(reconcile(batch, [first, { ...second, description: 'new' }])).toBe('conflict');
});

test('only unchanged rows are safe to retry for edit or delete', () => {
  const edit: Change = { kind: 'update', before: first, after: { ...first, title: 'Updated' } };
  expect(reconcile(edit, [first])).toBe('retry');
  expect(reconcile(edit, [edit.after])).toBe('saved');
  expect(reconcile(edit, [])).toBe('conflict');
  const remove: Change = { kind: 'delete', before: first };
  expect(reconcile(remove, [])).toBe('saved');
  expect(reconcile(remove, [edit.after])).toBe('conflict');
});

test('form projection strips server fields and trims whitespace', () => {
  const row = { ...first, title: '  One  ', user_id: 'owner', created_at: 'now' };
  expect(fields(row)).toEqual({ ...empty, title: 'One' });
});

test('calendar labels use local dates through leap days and year boundaries', () => {
  const dec = new Date(2026, 11, 31, 23, 59);
  expect(localDate(dec)).toBe('2026-12-31');
  expect(dateLabel('2027-01-01', dec)).toBe('Tomorrow');
  expect(dateLabel('2028-02-29', new Date(2028, 1, 28))).toBe('Tomorrow');
  expect(dateLabel(null)).toBe('No deadline');
});
