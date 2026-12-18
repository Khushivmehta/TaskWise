import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { colors } from '../theme';
import type { Outcome } from './api';

export const usePalette = () => colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
export function Button({ label, onPress, primary, disabled, danger, selected }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean;
  danger?: boolean; selected?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: primary ? c.brand : selected ? c.wash : 'transparent',
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      }]}>
      <Text style={{ color: primary ? c.onBrand : danger ? c.alert : c.brand,
        fontWeight: '600', fontSize: 15, textDecorationLine: selected ? 'underline' : 'none' }}>{label}</Text>
    </Pressable>
  );
}

export function Problem({ result, retry, dismiss, busy }: {
  result: Outcome; retry: () => void; dismiss: () => void; busy: boolean;
}) {
  const c = usePalette();
  const message = result === 'unknown' ? 'Connection lost. Check whether your change was saved.'
    : result === 'conflict' ? 'This task changed or is no longer available. Reload before editing.'
    : 'Couldn’t save your change. Please try again.';
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="alert" style={{ color: c.alert }}>{message}</Text>
      <View style={styles.row}>
        {result !== 'conflict' && <Button label={result === 'unknown' ? 'Check status' : 'Retry'} disabled={busy} onPress={retry} />}
        {result !== 'unknown' && <Button label={result === 'conflict' ? 'Reload' : 'Cancel'} disabled={busy} onPress={dismiss} />}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  title: { fontSize: 31, fontWeight: '700', letterSpacing: -1, marginVertical: 5 },
  label: { fontSize: 16, fontWeight: '600' },
  button: { minHeight: 48, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
  footer: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
});
