import type { User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '@/src/services/supabase';
import { normalizeVietnamesePhone } from './phone';
import { LEGAL_VERSION } from '@/src/features/legal/constants';

export async function saveRegistrationConsent(user: User) {
  if (user.user_metadata?.registration_terms_version !== LEGAL_VERSION) return;
  const at = user.user_metadata.registration_terms_at;
  if (typeof at !== 'string' || !Number.isFinite(Date.parse(at))) return;
  const { error } = await supabase
    .from('profiles')
    .update({ terms_version: LEGAL_VERSION, terms_accepted_at: at })
    .eq('id', user.id)
    .eq('is_active', true)
    .is('terms_accepted_at', null);
  if (error) throw error;
}

export function contactPhone(user: User | null): string | null {
  const value =
    user?.user_metadata?.contact_phone ?? (user?.phone ? `+${user.phone.replace(/^\+/, '')}` : '');
  return typeof value === 'string' ? normalizeVietnamesePhone(value) : null;
}
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const authReturnUrl = (path = 'auth-callback') => Linking.createURL(path);
export async function googleSignIn() {
  const extra = Constants.expoConfig?.extra;
  const response = await fetch(`${extra?.supabaseUrl}/auth/v1/settings`, {
    headers: { apikey: extra?.supabaseAnonKey ?? '' },
  });
  if (!response.ok) throw new Error('Auth settings unavailable');
  const settings = await response.json();
  if (!settings.external?.google)
    throw Object.assign(new Error('Google provider disabled'), { code: 'provider_disabled' });
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: authReturnUrl(), skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error('Google sign-in unavailable');
  if (Platform.OS === 'web') window.location.assign(data.url);
  else await Linking.openURL(data.url);
}
// React Strict Mode must not exchange the same one-use code twice.
const handled = new Map<string, Promise<void>>();
export function consumeAuthCode(code: string) {
  let pending = handled.get(code);
  if (!pending) {
    pending = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw error;
    });
    handled.set(code, pending);
  }
  return pending;
}
function readWebHashParams(): URLSearchParams | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location?.hash) return null;
  const raw = window.location.hash.replace(/^#/, '');
  return raw ? new URLSearchParams(raw) : null;
}
export async function establishAuthCallbackSession(params: {
  code?: string;
  token_hash?: string;
  type?: string;
  error?: string;
}) {
  if (params.error) throw new Error(params.error);
  if (params.code) {
    await consumeAuthCode(params.code);
    return;
  }
  if (params.token_hash) {
    const otpType = (params.type === 'recovery' ? 'recovery' : 'email') as 'recovery' | 'email';
    const { error } = await supabase.auth.verifyOtp({
      token_hash: params.token_hash,
      type: otpType,
    });
    if (error) throw error;
    return;
  }
  const hash = readWebHashParams();
  const accessToken = hash?.get('access_token');
  const refreshToken = hash?.get('refresh_token');
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
    return;
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error('MISSING_AUTH_SESSION');
}
export function accountError(error: unknown, en = false) {
  const code = (error as { code?: string })?.code;
  if (code === 'provider_disabled')
    return en
      ? 'Google sign-in has not been configured yet in Supabase. Enable Google provider in Supabase Authentication settings.'
      : 'Đăng nhập Google chưa được cấu hình trên Supabase. Hãy bật nhà cung cấp Google trong mục Authentication của Supabase.';
  if (code === 'invalid_credentials')
    return en ? 'Incorrect email or password.' : 'Email hoặc mật khẩu chưa đúng.';
  if (code === 'same_password')
    return en
      ? 'New password must be different from your current password.'
      : 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (code === 'weak_password')
    return en
      ? 'Password is too weak. Use at least 8 characters with letters and numbers.'
      : 'Mật khẩu quá yếu. Hãy dùng ít nhất 8 ký tự gồm chữ và số.';
  if (code === 'email_not_confirmed')
    return en ? 'Confirm your email before signing in.' : 'Hãy xác nhận email trước khi đăng nhập.';
  if (code === 'user_already_exists' || code === 'email_exists')
    return en ? 'This email is already registered.' : 'Email này đã được đăng ký.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit')
    return en ? 'Too many requests. Try again later.' : 'Bạn gửi yêu cầu quá nhanh. Hãy thử lại sau.';
  return en
    ? 'Could not complete the request. Check your connection and try again.'
    : 'Chưa thể thực hiện. Kiểm tra kết nối và thử lại.';
}
