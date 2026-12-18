import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAccount } from '../auth/session';
import { ReviewFlow } from '../extraction/ReviewFlow';
import { Landscape } from '../components/Landscape';
import { supabase } from '../lib/supabase';
import { Button, Problem, styles as s, usePalette } from '../tasks/controls';
import { Editor } from '../tasks/Editor';
import { dateLabel, empty, localDate, type Change, type Task } from '../tasks/model';
import { useTasks } from '../tasks/useTasks';

const filters = ['All', 'Pending', 'Done'] as const;

export default function Home() {
  const owner = useAccount();
  return owner ? <Dashboard key={owner} owner={owner} /> : null;
}

function Dashboard({ owner }: { owner: string }) {
  const c = usePalette();
  const { width, height, fontScale } = useWindowDimensions();
  const { tasks, loading, failed, busy, refresh, write, issue, dismiss } = useTasks(owner);
  const compact = height / fontScale < 560;
  const list = useRef<FlatList<Task>>(null);
  const [filter, setFilter] = useState<typeof filters[number]>('All');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saved, setSaved] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const pending = tasks.filter(t => t.status === 'pending');
  const done = tasks.filter(t => t.status === 'completed');
  const visible = filter === 'All' ? [...pending, ...done] : filter === 'Done' ? done : pending;
  const now = new Date();
  const locked = busy || leaving || !!issue;

  // Keep recovery actions reachable when the compact header has scrolled away.
  useEffect(() => {
    if (compact && (failed || issue || saved)) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [compact, failed, issue, saved]);

  async function signOut() {
    if (!supabase || leaving) return;
    setLeaving(true);
    setLogoutFailed(false);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      setLogoutFailed(true);
      setLeaving(false);
    }
  }

  async function submit(change: Change, checkOnly = false) {
    if (await write(change, checkOnly)) {
      setEditing(null);
      if (change.kind === 'insert') {
        setFilter('All');
        if (extracting) {
          setExtracting(false);
          setSaved(change.tasks.length);
        }
      }
    }
  }

  const problem = issue && <Problem result={issue.result} busy={busy}
    retry={() => submit(issue.change, issue.result === 'unknown')}
    dismiss={() => {
      dismiss();
      if (issue.result === 'conflict') { setEditing(null); setExtracting(false); void refresh(); }
    }} />;

  if (extracting) return <ReviewFlow close={() => setExtracting(false)} busy={busy} problem={problem}
    save={batch => submit({ kind: 'insert', tasks: batch })} />;

  const header = (
    <View style={{ paddingHorizontal: compact ? 0 : 20, paddingTop: 8, gap: 10 }}>
      <View style={s.header}>
        <Text style={{ color: c.brand, fontSize: 22, fontWeight: '700' }}>◒  TaskWise</Text>
        <Button label={leaving ? 'Signing out…' : 'Sign out'} onPress={signOut} disabled={leaving || busy} />
      </View>
      {logoutFailed && <Text accessibilityRole="alert" style={{ color: c.alert }}>Sign-out failed. Please try again.</Text>}
      <View style={s.header}>
        <View style={s.fill}>
          <Text style={{ color: c.quiet }}>{now.toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric' })}</Text>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>My tasks</Text>
          <Text style={{ color: c.quiet }} accessibilityLiveRegion="polite">
            {loading && !tasks.length ? 'Loading tasks…' : failed && !tasks.length ? 'List unavailable' : pending.length + ' pending · ' + done.length + ' done'}
          </Text>
        </View>
        {width / fontScale > 320 && <Landscape />}
      </View>
      <View style={[s.row, { gap: 2 }]}>
        {filters.map(f => <Button key={f} label={f} selected={filter === f} onPress={() => setFilter(f)} />)}
        {busy && <ActivityIndicator color={c.brand} />}
      </View>
      {failed && <View style={s.row}>
        <Text accessibilityRole="alert" style={{ color: c.alert }}>Couldn’t refresh tasks.</Text>
        <Button label="Retry" onPress={refresh} />
      </View>}
      {saved > 0 && <View style={s.header}>
        <Text accessibilityLiveRegion="polite" style={{ color: c.brand }}>{saved} {saved === 1 ? 'task' : 'tasks'} saved</Text>
        <Button label="Dismiss" onPress={() => setSaved(0)} />
      </View>}
      {!editing && problem}
    </View>
  );

  return (
    <SafeAreaView style={[s.fill, { backgroundColor: c.paper }]}>
      {!compact && header}
      <FlatList ref={list} ListHeaderComponent={compact ? header : undefined}
        data={visible} style={s.fill} contentContainerStyle={{ paddingHorizontal: 20 }}
        refreshing={loading && tasks.length > 0} onRefresh={refresh} keyExtractor={item => item.id}
        ListEmptyComponent={!failed && !loading ? <Text style={{ color: c.quiet, marginTop: 30 }}>
          {!tasks.length ? 'Your list is empty. Add your first task.' : filter === 'Done' ? 'No completed tasks yet.' : 'All caught up.'}
        </Text> : undefined}
        renderItem={({ item, index }) => {
          const complete = item.status === 'completed';
          const overdue = !complete && item.deadline && item.deadline < localDate(now);
          return (
            <View>
              {complete && filter === 'All' && index === pending.length &&
                <Text style={{ color: c.quiet, marginTop: 20, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '600' }}>Completed</Text>}
              <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: c.rule }}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: complete }}
                  accessibilityLabel={(complete ? 'Reopen ' : 'Complete ') + item.title}
                  disabled={locked} style={{ width: 48, minHeight: 54, justifyContent: 'center' }}
                  onPress={() => submit({ kind: 'update', before: item, after: { ...item, status: complete ? 'pending' : 'completed' } })}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: complete ? c.brand : c.paper, borderWidth: 1.5, borderColor: complete ? c.brand : c.quiet }}>
                    {complete && <Text allowFontScaling={false} style={{ color: c.onBrand }}>✓</Text>}
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={locked} onPress={() => setEditing(item)}
                  style={{ flex: 1, paddingVertical: 16, gap: 4 }}>
                  <Text style={[s.label, { color: complete ? c.quiet : c.ink, textDecorationLine: complete ? 'line-through' : 'none' }]}>{item.title}</Text>
                  <Text style={{ color: overdue ? c.alert : c.quiet, fontSize: 13 }}>
                    <Text style={{ color: item.priority === 'high' ? c.alert : c.quiet }}>{item.priority[0].toUpperCase() + item.priority.slice(1)}</Text>
                    {' · '}{overdue ? 'Overdue · ' : ''}{dateLabel(item.deadline, now)}
                  </Text>
                </Pressable>
                <Text style={{ color: c.quiet, fontSize: 22 }}>›</Text>
              </View>
            </View>
          );
        }} />
      <View style={[s.footer, { borderColor: c.rule, flexDirection: width / fontScale < 345 ? 'column' : 'row', gap: 10 }]}>
        <View style={{ flexGrow: 1, backgroundColor: c.wash, borderRadius: 15 }}>
          <Button label="✦ Extract with AI" disabled={locked} onPress={() => { setSaved(0); setExtracting(true); }} />
        </View>
        <View style={{ flexGrow: 1 }}>
          <Button label="＋ Add task" primary disabled={locked} onPress={() => { setSaved(0); setEditing('new'); }} />
        </View>
      </View>
      {editing && <Editor initial={editing === 'new' ? empty : editing} busy={busy} problem={problem}
        onClose={() => setEditing(null)}
        onDelete={editing === 'new' ? undefined : () => submit({ kind: 'delete', before: editing })}
        onSave={value => submit(editing === 'new'
          ? { kind: 'insert', tasks: [{ ...value, id: randomUUID() }] }
          : { kind: 'update', before: editing, after: { ...value, id: editing.id } })} />}
    </SafeAreaView>
  );
}
