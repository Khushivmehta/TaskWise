import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, useColorScheme, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Landscape } from '../components/Landscape';
import { supabase } from '../lib/supabase';
import { colors } from '../theme';

const confirmation = 'Check your inbox to confirm your email, then sign in.';

function message(error: { code?: string; status?: number }) {
  if (error.status === 429) return 'Too many attempts. Wait a moment and try again.';
  switch (error.code) {
    case 'invalid_credentials': return 'Incorrect email or password. Try again.';
    case 'email_not_confirmed': return 'Confirm your email before signing in.';
    case 'email_exists':
    case 'user_already_exists': return 'Try signing in with this email instead.';
    case 'weak_password': return 'Choose a longer password with a mix of characters.';
    case 'email_address_invalid': return 'Check your email address and try again.';
    case 'signup_disabled': return 'Registration is currently unavailable.';
    default: return 'Couldn’t connect to TaskWise. Check your connection and try again.';
  }
}

export default function SignIn() {
  const { width, fontScale } = useWindowDimensions();
  const c = colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (!supabase || pending.current) return;
    const credentials = { email: email.trim(), password };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credentials.email)) {
      setFeedback('Enter a valid email address.');
      return;
    }
    if (!password || (register && password.length < 6)) {
      setFeedback(register ? 'Use at least 6 characters for your password.' : 'Enter your password.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const { data, error } = register
        ? await supabase.auth.signUp(credentials)
        : await supabase.auth.signInWithPassword(credentials);
      if (error) setFeedback(message(error));
      else if (!data.session) {
        setRegister(false);
        setPassword('');
        setFeedback(confirmation);
      }
    } catch {
      setFeedback('Couldn’t complete sign-in. Check your connection and device storage, then try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const field = [styles.input, { color: c.ink, borderColor: c.quiet }];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={[styles.logo, { color: c.brand }]}>◒  TaskWise</Text>
            {width / fontScale > 320 && <Landscape />}
          </View>
          <Text accessibilityRole="header" style={[styles.heading, { color: c.ink }]}>
            {register ? 'Create account' : 'Welcome back'}
          </Text>
          <Text style={{ color: c.quiet }}>{register ? 'Use your email to get started.' : 'Sign in to see your tasks.'}</Text>
          <Text style={[styles.label, { color: c.ink }]}>Email</Text>
          <TextInput accessibilityLabel="Email" style={field} value={email} editable={!busy}
            onChangeText={setEmail} autoComplete="email" keyboardType="email-address"
            autoCapitalize="none" autoCorrect={false} placeholder="you@example.com"
            placeholderTextColor={c.quiet} returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
          <Text style={[styles.label, { color: c.ink }]}>Password</Text>
          <TextInput ref={passwordInput} accessibilityLabel="Password" style={field} value={password}
            onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none"
            autoComplete={register ? 'new-password' : 'current-password'} autoCorrect={false}
            returnKeyType="done" onSubmitEditing={submit} />
          {register && <Text style={{ color: c.quiet }}>At least 6 characters</Text>}
          {!!feedback && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
            style={{ color: feedback === confirmation ? c.brand : c.alert }}>{feedback}</Text>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={submit}
            style={[styles.button, { backgroundColor: c.brand, marginTop: 12 }]}>
            <Text style={{ color: c.onBrand, fontWeight: '600', fontSize: 16 }}>
              {busy ? (register ? 'Creating account…' : 'Signing in…') : (register ? 'Create account' : 'Sign in')}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={styles.button}
            onPress={() => { setRegister(!register); setFeedback(''); setPassword(''); }}>
            <Text style={{ color: c.brand, fontWeight: '600' }}>{register ? 'Already registered? Sign in' : 'Create an account'}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  logo: { fontWeight: '700', fontSize: 23 },
  heading: { fontWeight: '700', fontSize: 32, letterSpacing: -1 },
  label: { fontWeight: '600', fontSize: 15, marginTop: 12 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  button: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderRadius: 15 },
});
