import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, styles as s, usePalette } from './controls';
import { dateLabel, fields, localDate, priorities, type Fields } from './model';

export function Editor({ draft, initial, onSave, onClose, onDelete, busy, problem }: {
  draft?: boolean; initial: Fields; onSave: (value: Fields) => void; onClose: () => void;
  onDelete?: () => void; busy: boolean; problem: React.ReactNode;
}) {
  const [form, setForm] = useState(() => fields(initial));
  const [calendar, setCalendar] = useState(false);
  const c = usePalette();
  const locked = busy || !!problem;
  const input = { color: c.ink, borderColor: c.quiet, padding: 13, minHeight: 50, borderWidth: 1, borderRadius: 13, fontSize: 16 };
  const label = { color: c.ink, fontWeight: '600' as const, marginTop: 12 };
  const patch = (change: Partial<Fields>) => setForm(old => ({ ...old, ...change }));

  return (
    <Modal presentationStyle="fullScreen" onRequestClose={() => { if (!locked) onClose(); }}>
      <SafeAreaView style={[s.fill, { backgroundColor: c.paper }]}>
        <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 8 }} keyboardShouldPersistTaps="handled">
            <View style={s.header}>
              <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{onDelete || draft ? 'Edit task' : 'New task'}</Text>
              <Button label="Cancel" disabled={locked} onPress={onClose} />
            </View>
            <Text style={label}>Title</Text>
            <TextInput accessibilityLabel="Task title" style={input} value={form.title} editable={!locked}
              placeholder="What needs doing?" placeholderTextColor={c.quiet} onChangeText={title => patch({ title })} />
            {!form.title.trim() && <Text style={{ color: c.quiet }}>A title is required.</Text>}
            <Text style={label}>Description</Text>
            <TextInput accessibilityLabel="Description" style={[input, { minHeight: 84, textAlignVertical: 'top' }]}
              value={form.description} multiline editable={!locked} onChangeText={description => patch({ description })} />
            <Text style={label}>Priority</Text>
            <View style={s.row}>
              {priorities.map(priority => <Button key={priority} disabled={locked}
                label={priority[0].toUpperCase() + priority.slice(1)} selected={form.priority === priority}
                onPress={() => patch({ priority })} />)}
            </View>
            <Text style={label}>Deadline · optional</Text>
            <View style={s.row}>
              <Button label={form.deadline ? dateLabel(form.deadline) : 'Set deadline'} disabled={locked}
                onPress={() => setCalendar(!calendar)} />
              {!!form.deadline && <Button label="Clear date" disabled={locked}
                onPress={() => { patch({ deadline: null }); setCalendar(false); }} />}
            </View>
            {calendar && <DateTimePicker mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'}
              value={form.deadline ? new Date(form.deadline + 'T12:00:00') : new Date()}
              onDismiss={() => setCalendar(false)} onValueChange={(_, date) => {
                patch({ deadline: localDate(date) });
                setCalendar(false);
              }} />}
            {onDelete && <Button label="Delete task" danger disabled={locked} onPress={() =>
              Alert.alert('Delete task?', '“' + initial.title + '” will be permanently deleted.', [
                { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onDelete },
              ])} />}
          </ScrollView>
          <View style={[s.footer, { borderColor: c.rule }]}>
            {problem || <Button label={busy ? 'Saving…' : draft ? 'Apply changes' : 'Save task'} primary
              disabled={locked || !form.title.trim()} onPress={() => onSave(fields(form))} />}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
