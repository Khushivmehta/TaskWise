import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Never accept a hosted URL or use elevated access for task operations.
const status = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
const settings = Object.fromEntries([...status.matchAll(/^(\w+)="([^"]+)"$/gm)].map(([, k, v]) => [k, v]));
const url = 'http://127.0.0.1:54321';
assert.equal(settings.API_URL, url);
const client = (key = settings.PUBLISHABLE_KEY) => createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const admin = client(settings.SECRET_KEY).auth.admin;
const created = new Set();
const ok = ({ error, data }) => { assert.ifError(error); return data; };
async function user() {
  const db = client();
  const credentials = { email: 'taskwise-' + randomUUID() + '@example.com', password: randomUUID() };
  const { user } = ok(await admin.createUser({ ...credentials, email_confirm: true }));
  created.add(user.id);
  ok(await db.auth.signInWithPassword(credentials));
  return { db, uid: user.id };
}
const table = db => db.from('tasks');
const rows = async db => ok(await table(db).select('*'));
async function remove(uid) {
  ok(await admin.deleteUser(uid));
  created.delete(uid);
}
try {
  const a = await user(), b = await user(), anon = client();
  const id = randomUUID(), item = { id, title: '  Read notes  ' };
  const original = ok(await table(a.db).insert(item).select('*').single());
  assert.equal(original.user_id, a.uid);
  assert.deepEqual([original.title, original.description, original.status, original.priority, original.deadline],
    ['Read notes', '', 'pending', 'medium', null]);

  for (const request of [table(anon).select(), table(anon).insert(item),
    table(anon).update({ title: 'x' }).eq('id', id), table(anon).delete().eq('id', id)]) {
    assert.ok((await request).error);
  }
  assert.deepEqual(await rows(b.db), []);
  assert.deepEqual(ok(await table(b.db).update({ title: 'x' }).eq('id', id).select()), []);
  assert.deepEqual(ok(await table(b.db).delete().eq('id', id).select()), []);
  assert.ok((await table(b.db).insert({ ...item, user_id: a.uid })).error);
  for (const patch of [{ user_id: b.uid }, { id: randomUUID() }, { created_at: new Date() },
    { updated_at: new Date() }, { status: 'unknown' }, { deadline: 'infinity' },
    { deadline: '2026-02-29' }, { title: ' \t\n\u00a0' }, { title: null }, { priority: 'urgent' }]) {
    assert.ok((await table(a.db).update(patch).eq('id', id)).error);
  }
  ok(await table(b.db).insert({ ...item, title: 'Other' }));
  assert.deepEqual(await rows(a.db), [original]);
  const updated = ok(await table(a.db).update({ description: 'details', priority: 'high',
    deadline: '2028-02-29', status: 'completed' }).eq('id', id).select().single());
  assert.equal(updated.created_at, original.created_at);
  assert.notEqual(updated.updated_at, original.updated_at);
  assert.equal(updated.deadline, '2028-02-29');
  ok(await table(a.db).update({ status: 'pending', deadline: null }).eq('id', id));
  assert.equal((await rows(a.db))[0].deadline, null);
  const batch = ['One', 'Two', 'Three'].map(title => ({ id: randomUUID(), title }));
  for (const invalid of [{ ...batch[1], title: ' ' }, item]) {
    assert.ok((await table(a.db).insert([batch[0], invalid])).error);
    assert.equal((await rows(a.db)).length, 1);
  }
  ok(await table(a.db).insert(batch));
  assert.equal((await table(a.db).insert(batch)).error.code, '23505');
  assert.equal((await rows(a.db)).length, 4);
  ok(await table(a.db).delete().eq('id', id));
  assert.equal((await rows(a.db)).length, 3);
  // A single statement gives all three rows the same creation timestamp.
  const page = () => table(a.db).select('id,created_at').eq('user_id', a.uid).eq('status', 'pending')
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(2);
  const first = ok(await page());
  const { created_at: time, id: cursor } = first[1];
  const rest = ok(await page().or('created_at.lt.' + time + ',and(created_at.eq.' + time + ',id.lt.' + cursor + ')'));
  assert.deepEqual([...first, ...rest].map(t => t.id), batch.map(t => t.id).sort().reverse());
  await remove(a.uid);
  assert.equal((await rows(b.db))[0].title, 'Other');
  console.log('Passed local CRUD, defaults, isolation, protected columns, constraints, rollback and replay.');
} finally {
  for (const uid of created) await remove(uid);
}
