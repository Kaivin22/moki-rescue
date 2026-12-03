import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useHasAppAccess } from '@/src/features/auth/access';
import { useAuthStore } from '@/src/stores/authStore';
import { functionNoticesApi, sectionForPath, type FunctionNotices } from './functionNotices';

export function useFunctionNotices() {
  const userId = useAuthStore((s) => s.user?.id);
  const access = useHasAppAccess();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);
  return useQuery({
    queryKey: ['communication', userId, 'function-notices'],
    queryFn: functionNoticesApi.counts,
    enabled: !!userId && access && foreground,
    refetchInterval: foreground ? 15_000 : false,
  });
}

export function FunctionNoticeAcknowledgement() {
  const path = usePathname();
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.profile?.role);
  const query = useFunctionNotices();
  const client = useQueryClient();
  const entered = useRef<string | null>(null);
  const location = `${userId}:${path}`;
  useEffect(() => {
    if (entered.current === location) return;
    const section = sectionForPath(path, role);
    if (!section) {
      entered.current = null;
      return;
    }
    if (!userId || !query.data) return;
    entered.current = location;
    if (!(query.data.counts[section] ?? 0)) return;
    const key = ['communication', userId, 'function-notices'];
    const previous = query.data;
    client.setQueryData<FunctionNotices>(key, { ...previous, counts: { ...previous.counts, [section]: 0 } });
    void functionNoticesApi
      .acknowledge(section, previous.seenThrough)
      .then(() => client.invalidateQueries({ queryKey: key }))
      .catch(() => client.setQueryData(key, previous));
  }, [location, path, role, userId, query.data, client]);
  return null;
}
