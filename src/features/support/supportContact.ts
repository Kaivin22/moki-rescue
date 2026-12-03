import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/src/features/rescue/api/client';
import { normalizeVietnamesePhone } from '@/src/features/auth/phone';

export interface SupportContact {
  phone: string | null;
  hours: string;
  version: number;
}
const apiUrl = String(Constants.expoConfig?.extra?.apiUrl ?? '').replace(/\/+$/, '');
const cacheKey = `public-support-contact:${String(Constants.expoConfig?.extra?.supabaseUrl || apiUrl)}`;
const fallback: SupportContact = {
  phone: normalizeVietnamesePhone(String(Constants.expoConfig?.extra?.supportHotline ?? '')),
  hours: String(Constants.expoConfig?.extra?.supportHours ?? ''),
  version: 0,
};
export const supportContactKey = ['public-support-contact'] as const;
export const supportContactApi = {
  save: async (input: SupportContact) => {
    const value = await apiRequest<SupportContact>('/api/operator/support-contact', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    await AsyncStorage.setItem(cacheKey, JSON.stringify(value)).catch(() => undefined);
    return value;
  },
};
async function current(onCached: (value: SupportContact) => void): Promise<SupportContact> {
  let cached = fallback;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw) {
      const value: SupportContact = JSON.parse(raw);
      if (value && (value.phone === null || normalizeVietnamesePhone(value.phone))) cached = value;
    }
  } catch {
    /* Use the bundled contact if cached data is unavailable. */
  }
  if (cached.phone) onCached(cached);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch(`${apiUrl}/api/catalog/support-contact`, { signal: controller.signal });
    if (!r.ok) throw Error('Contact unavailable');
    const contact: SupportContact = await r.json();
    if (contact.phone !== null && !normalizeVietnamesePhone(contact.phone)) throw Error('Invalid contact');
    await AsyncStorage.setItem(cacheKey, JSON.stringify(contact)).catch(() => undefined);
    return contact;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
  }
}
export function useSupportContact() {
  const client = useQueryClient();
  return useQuery({
    queryKey: supportContactKey,
    queryFn: () => current((value) => client.setQueryData(supportContactKey, value)),
    staleTime: 60_000,
  });
}
