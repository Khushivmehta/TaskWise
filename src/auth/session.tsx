import { createContext, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';

type State =
  | { status: 'loading' | 'failed' | 'signedOut' }
  | { status: 'signedIn'; userId: string };

export const Account = createContext<string | null>(null);
export const useAccount = () => useContext(Account);

export function useSession() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const { auth } = supabase;
    let active = true;
    let changed = false;
    const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
      // getSession below handles initial errors explicitly. A later event wins.
      if (!active || event === 'INITIAL_SESSION') return;
      changed = true;
      setState(session ? { status: 'signedIn', userId: session.user.id } : { status: 'signedOut' });
    });

    async function restore() {
      try {
        const { data, error } = await auth.getSession();
        if (!active || changed) return;
        if (error) throw error;
        setState(data.session
          ? { status: 'signedIn', userId: data.session.user.id }
          : { status: 'signedOut' });
      } catch {
        if (active && !changed) setState({ status: 'failed' });
      }
    }
    void restore();

    const refresh = (visibility: string) => {
      if (visibility === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    };
    if (AppState.currentState) refresh(AppState.currentState);
    const listener = AppState.addEventListener('change', refresh);
    return () => {
      active = false;
      subscription.unsubscribe();
      listener.remove();
      void auth.stopAutoRefresh();
    };
  }, [attempt]);

  return { state, retry: () => {
    setState({ status: 'loading' });
    setAttempt(value => value + 1);
  }};
}
