import { randomUUID } from 'expo-crypto';
import { useEffect, useReducer, useRef, useState } from 'react';
import {
  Alert, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, styles as s, usePalette } from '../tasks/controls';
import { Editor } from '../tasks/Editor';
import { dateLabel, type Fields, type Task } from '../tasks/model';
import { extract, ExtractionError } from './api';

export const sample = 'Tomorrow I need to review the marketing report, schedule a meeting with Peter, and fix the authentication bug by Friday. The bug is the highest priority.';

type Draft = { value: Fields; selected: boolean };
type Action = { type: 'load'; tasks: Fields[] } | { type: 'edit'; index: number; value: Fields }
  | { type: 'toggle'; index: number };

function reducer(drafts: Draft[], action: Action): Draft[] {
  if (action.type === 'load') return action.tasks.map(value => ({ value, selected: true }));
  return drafts.map((draft, index) => {
    if (index !== action.index) return draft;
    return action.type === 'edit' ? { ...draft, value: action.value } : { ...draft, selected: !draft.selected };
  });
}

export function ReviewFlow({ close, save, busy, problem }: {
  close: () => void; save: (tasks: Task[]) => void; busy: boolean; problem: React.ReactNode;
}) {
  const c = usePalette();
  const [text, setText] = useState('');
  const [drafts, dispatch] = useReducer(reducer, []);
  const [edit, setEdit] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [wait, setWait] = useState(0);
  const current = useRef<AbortController | null>(null);
  const length = [...text].length;
  const review = drafts.length > 0;
  const selected = drafts.filter(d => d.selected);
  const locked = busy || !!problem;
  const canExtract = !loading && !wait && !!text.trim() && length <= 5000;

  useEffect(() => () => { current.current?.abort(); }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function back() {
    if (locked) return;
    if (loading) {
      current.current?.abort();
      current.current = null;
      setLoading(false);
    } else if (review) {
      dispatch({ type: 'load', tasks: [] });
      setExpanded(false);
    } else close();
  }

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => listener.remove();
  });

  function fillSample() {
    const replace = () => { setText(sample); setNotice(''); };
    if (!text.trim() || text === sample) replace();
    else Alert.alert('Replace your note?', 'Your current note will be replaced by the sample.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Replace', onPress: replace },
    ]);
  }

  async function run() {
    if (!canExtract || current.current) return;
    Keyboard.dismiss();
    const request = new AbortController();
    current.current = request;
    setLoading(true);
    setNotice('');
    try {
      const tasks = await extract(text, request.signal);
      if (request.signal.aborted) return;
      if (tasks.length) dispatch({ type: 'load', tasks });
      else setNotice('No tasks found. Try adding an action like “Call Sam.”');
    } catch (error) {
      if (request.signal.aborted) return;
      const reason = error instanceof ExtractionError ? error : new ExtractionError('NETWORK');
      setNotice(reason.message);
      setWait(reason.retryAfter);
    } finally {
      if (current.current === request && !request.signal.aborted) {
        current.current = null;
        setLoading(false);
      }
    }
  }

  function confirm() {
    if (!locked && selected.length) save(selected.map(({ value }) => ({ ...value, id: randomUUID() })));
  }

  return (
    <SafeAreaView style={[s.fill, { backgroundColor: c.paper }]}>
      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.header, { paddingHorizontal: 10 }]}>
          <Button label={loading ? 'Cancel extraction' : '‹ Back'} onPress={back} disabled={locked} />
          <Text style={[s.label, { color: c.brand, marginRight: 12 }]}>◒  TaskWise</Text>
        </View>
        <ScrollView key={review ? 'review' : 'notes'} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, gap: 14 }}>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{review ? 'Review tasks' : 'Extract tasks'}</Text>
          {!review ? <>
            <Text style={{ color: c.quiet, lineHeight: 21 }}>Paste a note, an email or a list of reminders. You’ll review each task before saving.</Text>
            <View style={s.header}>
              <Text style={[s.label, { color: c.ink }]}>Notes</Text>
              <Button label="Use sample note" disabled={loading} onPress={fillSample} />
            </View>
            <TextInput accessibilityLabel="Notes" multiline editable={!loading} value={text}
              placeholder="Tomorrow I need to…" placeholderTextColor={c.quiet}
              style={{ color: c.ink, borderColor: length > 5000 ? c.alert : c.quiet, borderWidth: 1,
                borderRadius: 15, fontSize: 16, lineHeight: 24, padding: 14, minHeight: 160, maxHeight: 280, textAlignVertical: 'top' }}
              onChangeText={value => { setText(value); setNotice(''); }} />
            <Text style={{ color: length > 5000 ? c.alert : c.quiet, textAlign: 'right' }}>{length} / 5,000</Text>
            <Text style={{ color: c.quiet }}>Extracting sends this note to Google Gemini. Leave out sensitive information.</Text>
            {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: c.ink, padding: 14, backgroundColor: c.wash, borderRadius: 14 }}>{notice}</Text>}
          </> : <>
            <Text accessibilityLiveRegion="polite" style={{ color: c.quiet }}>{selected.length} of {drafts.length} selected · Tap a title to edit</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
              style={{ padding: 15, backgroundColor: c.wash, borderRadius: 14, gap: 8 }}>
              <Text style={[s.label, { color: c.brand }]}>{expanded ? '−' : '+'} Original note</Text>
              {expanded && <Text style={{ color: c.ink, lineHeight: 21 }}>{text}</Text>}
            </Pressable>
            {drafts.map(({ value, selected: included }, index) => (
              <View key={index} style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, borderColor: c.rule }}>
                <Pressable accessibilityRole="checkbox" accessibilityLabel={'Include ' + value.title}
                  accessibilityState={{ checked: included }} disabled={locked}
                  onPress={() => dispatch({ type: 'toggle', index })} style={{ width: 48, minHeight: 56, justifyContent: 'center' }}>
                  <View style={{ width: 24, height: 24, borderWidth: 1, borderColor: c.brand, backgroundColor: included ? c.brand : c.paper, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
                    {included && <Text allowFontScaling={false} style={{ color: c.onBrand }}>✓</Text>}
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={locked} onPress={() => setEdit(index)}
                  style={{ flex: 1, gap: 5, minHeight: 54, justifyContent: 'center' }}>
                  <Text style={[s.label, { color: included ? c.ink : c.quiet }]}>{value.title}</Text>
                  {!!value.description && <Text numberOfLines={2} style={{ color: c.quiet }}>{value.description}</Text>}
                  <Text style={{ color: c.quiet, fontSize: 13 }}>
                    <Text style={{ color: value.priority === 'high' ? c.alert : c.quiet }}>{value.priority[0].toUpperCase() + value.priority.slice(1)}</Text>
                    {' · '}{dateLabel(value.deadline)}
                  </Text>
                </Pressable>
                <Text style={{ color: c.quiet, fontSize: 22 }}>›</Text>
              </View>
            ))}
          </>}
        </ScrollView>
        <View style={[s.footer, { borderColor: c.rule }]}>
          {review ? problem || <Button primary disabled={locked || !selected.length} onPress={confirm}
            label={busy ? 'Saving…' : 'Save ' + selected.length + (selected.length === 1 ? ' task' : ' tasks')} />
            : <Button primary disabled={!canExtract} onPress={() => { void run(); }}
              label={loading ? 'Extracting…' : wait ? 'Try again in ' + wait + 's' : '✦ Extract tasks'} />}
        </View>
        {edit !== null && <Editor draft initial={drafts[edit].value} onClose={() => setEdit(null)} busy={false} problem={null}
          onSave={value => { dispatch({ type: 'edit', index: edit, value }); setEdit(null); }} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
