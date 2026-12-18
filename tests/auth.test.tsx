import { fireEvent, render, screen } from '@testing-library/react-native';
import SignIn from '../src/app/sign-in';
import { supabase } from '../src/lib/supabase';

jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: jest.fn(), signUp: jest.fn() } },
}));

const auth = jest.mocked(supabase!.auth);
const email = 'test@example.com';

async function fill(password: string) {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

test('registration with confirmation enabled returns to sign in and clears password', async () => {
  auth.signUp.mockResolvedValue({ data: { session: null, user: null }, error: null });
  await render(<SignIn />);
  await fireEvent.press(screen.getByText('Create an account'));
  await fill('123');
  await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
  expect(auth.signUp).not.toHaveBeenCalled();
  await fill('demo-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
  expect(auth.signUp).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Check your inbox/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Password')).toHaveDisplayValue('');
  expect(screen.getByLabelText('Email')).toHaveDisplayValue(email);
});

test('a failed secure write leaves a retryable form without exposing internal errors', async () => {
  auth.signInWithPassword.mockRejectedValueOnce(new Error('native write failed'));
  await render(<SignIn />);
  await fill('demo-password');
  await fireEvent.press(screen.getByText('Sign in'));
  expect(screen.getByText(/device storage/)).toBeOnTheScreen();
  expect(screen.getByText('Sign in')).toBeEnabled();
  expect(screen.queryByText(/native write/)).toBeNull();
});
