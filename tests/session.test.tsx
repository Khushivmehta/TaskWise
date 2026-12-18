import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { useSession } from '../src/auth/session';
import { supabase } from '../src/lib/supabase';

const mockUnsubscribe = jest.fn();
jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: {
    getSession: jest.fn(),
    onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: mockUnsubscribe } } })),
    startAutoRefresh: jest.fn(),
    stopAutoRefresh: jest.fn(),
  } },
}));

const auth = jest.mocked(supabase!.auth);
const session = (id: string) => ({ user: { id } }) as Session;
beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

test('a delayed startup result cannot override sign-out or another account', async () => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof auth.getSession>>>();
  auth.getSession.mockReturnValueOnce(pending.promise);
  const { result, unmount } = await renderHook(useSession);
  expect(result.current.state.status).toBe('loading');
  const emit = auth.onAuthStateChange.mock.calls[0][0];
  await act(async () => {
    emit('SIGNED_OUT', null);
    pending.resolve({ data: { session: session('old') }, error: null });
  });
  expect(result.current.state.status).toBe('signedOut');
  await act(async () => { emit('SIGNED_IN', session('new')); });
  expect(result.current.state).toEqual({ status: 'signedIn', userId: 'new' });
  await act(async () => { emit('TOKEN_REFRESHED', session('new')); });
  expect(result.current.state.status).toBe('signedIn');
  await unmount();
  expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
});

test('failed storage read hides private content and retry restores the session', async () => {
  auth.getSession.mockRejectedValueOnce(new Error('locked'))
    .mockResolvedValueOnce({ data: { session: session('A') }, error: null });
  const { result } = await renderHook(useSession);
  await waitFor(() => expect(result.current.state.status).toBe('failed'));
  await act(async () => result.current.retry());
  await waitFor(() => expect(result.current.state).toEqual({ status: 'signedIn', userId: 'A' }));
});

test('backgrounding pauses token refresh and resuming restarts it', async () => {
  const spy = jest.spyOn(AppState, 'addEventListener');
  auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
  await renderHook(useSession);
  const change = spy.mock.calls.find(([event]) => event === 'change')![1];
  change('background');
  expect(auth.stopAutoRefresh).toHaveBeenCalled();
  change('active');
  expect(auth.startAutoRefresh).toHaveBeenCalled();
});
