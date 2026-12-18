import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, Text, useColorScheme, View } from 'react-native';
import { Account, useSession } from '../auth/session';
import { supabase } from '../lib/supabase';
import { colors } from '../theme';

export default function RootLayout() {
  const { state, retry } = useSession();
  const c = colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  if (!supabase || state.status === 'loading' || state.status === 'failed') {
    return (
      <View style={{ flex: 1, padding: 30, gap: 18, justifyContent: 'center', alignItems: 'center', backgroundColor: c.paper }}>
        <Text style={{ color: c.brand, fontSize: 26, fontWeight: '700' }}>◒ TaskWise</Text>
        {!supabase ? <Text style={{ color: c.ink }}>Set the Supabase URL and publishable key before starting TaskWise.</Text>
          : state.status === 'loading' ? <ActivityIndicator accessibilityLabel="Restoring session" color={c.brand} />
          : <>
              <Text accessibilityRole="alert" style={{ color: c.ink }}>Couldn’t restore your session. Check your connection and unlock your device.</Text>
              <Pressable accessibilityRole="button" onPress={retry} style={{ padding: 16 }}>
                <Text style={{ color: c.brand }}>Try again</Text>
              </Pressable>
            </>}
      </View>
    );
  }

  const id = state.status === 'signedIn' ? state.userId : null;
  return (
    <Account.Provider value={id} key={id ?? 'guest'}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
        <Stack.Protected guard={!!id}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!id}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
    </Account.Provider>
  );
}
