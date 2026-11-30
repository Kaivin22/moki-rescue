import type { User, Session } from '@supabase/supabase-js';
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `motorescue://${path}`,
  openURL: jest.fn(),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { extra: { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'public-test-key' } },
  },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/src/services/supabase', () => ({
  supabase: { auth: { exchangeCodeForSession: jest.fn(), signInWithOAuth: jest.fn() } },
}));
import {
  contactPhone,
  validEmail,
  consumeAuthCode,
  googleSignIn,
  accountError,
} from '@/src/features/auth/accountAuth';
import { supabase } from '@/src/services/supabase';

describe('email accounts and contact details', () => {
  it('requires a usable contact number without treating it as a verified identity', () => {
    expect(contactPhone(null)).toBeNull();
    expect(contactPhone({ phone: '84901234567', user_metadata: {} } as unknown as User)).toBe('+84901234567');
    expect(contactPhone({ user_metadata: { contact_phone: '0902 123 456' } } as unknown as User)).toBe(
      '+84902123456',
    );
    expect(
      contactPhone({ user_metadata: { contact_phone: { role: 'admin' } } } as unknown as User),
    ).toBeNull();
    expect(contactPhone({ user_metadata: { contact_phone: '1234' } } as unknown as User)).toBeNull();
  });
  it('rejects malformed email addresses before sending auth requests', () => {
    expect(validEmail(' test@example.com ')).toBe(true);
    expect(validEmail('a@')).toBe(false);
    expect(validEmail('a b@example.com')).toBe(false);
  });
  it('exchanges a one-use callback code once when effects run twice', async () => {
    const exchange = jest.mocked(supabase.auth.exchangeCodeForSession);
    exchange.mockResolvedValue({
      data: { user: { id: 'test-user' } as User, session: {} as Session },
      error: null,
    });
    await Promise.all([consumeAuthCode('one-use-test'), consumeAuthCode('one-use-test')]);
    expect(exchange).toHaveBeenCalledTimes(1);
  });
  it('does not open Google OAuth when the provider is disabled', async () => {
    const original = global.fetch;
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ external: { google: false } }) });
    try {
      await expect(googleSignIn()).rejects.toMatchObject({ code: 'provider_disabled' });
      expect(supabase.auth.signInWithOAuth).not.toHaveBeenCalled();
      expect(accountError({ code: 'provider_disabled' })).toContain('chưa được cấu hình');
    } finally {
      global.fetch = original;
    }
  });
});
