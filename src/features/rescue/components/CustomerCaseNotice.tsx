import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { useHasAppAccess } from '@/src/features/auth/access';
import { communicationApi } from '@/src/features/communications/api';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import { rescueApi } from '../api/rescueApi';
import {
  customerCaseNotice,
  isCaseNoticeCandidate,
  type CustomerCaseNotice as Notice,
} from '../services/customerCaseNotice';

export function CustomerCaseNotice() {
  const profile = useAuthStore((s) => s.profile);
  const userId = useAuthStore((s) => s.user?.id);
  const access = useHasAppAccess();
  if (!access || profile?.role !== 'customer' || profile.id !== userId) return null;
  return <CustomerCaseNoticeSession key={profile.id} userId={profile.id} />;
}
function CustomerCaseNoticeSession({ userId }: { userId: string }) {
  const router = useRouter();
  const path = usePathname();
  const client = useQueryClient();
  const en = useI18n((s) => s.language === 'en');
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const storageKey = `customer-case-notices:${userId}`;
  const [acknowledged, setAcknowledged] = useState<string[] | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        let ids: string[] = [];
        try {
          const parsed: unknown = JSON.parse(raw ?? '[]');
          if (Array.isArray(parsed))
            ids = parsed.filter((id): id is string => typeof id === 'string').slice(-128);
        } catch {
          /* Recover a corrupted local acknowledgement cache. */
        }
        if (alive) setAcknowledged(ids);
      })
      .catch(() => {
        if (alive) setAcknowledged([]);
      });
    return () => {
      alive = false;
    };
  }, [storageKey]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => listener.remove();
  }, []);
  const query = useQuery({
    queryKey: ['communication', userId, 'customer-case-notices'],
    enabled: foreground && acknowledged !== null,
    refetchInterval: foreground ? 10_000 : false,
    queryFn: async () => {
      const inbox = await communicationApi.inbox(true);
      const candidates = inbox.items
        .filter((item) => isCaseNoticeCandidate(item, acknowledged ?? [], Date.now()))
        .slice(0, 5);
      const results = await Promise.allSettled(
        candidates.map(async (item) => customerCaseNotice(item, await rescueApi.request(item.targetId))),
      );
      return results.flatMap((result) =>
        result.status === 'fulfilled' && result.value ? [result.value] : [],
      );
    },
  });
  const notice = query.data?.find((item) => !acknowledged?.includes(item.notificationId));
  const acknowledge = (item: Notice, openRequest = false) => {
    const next = [...(acknowledged ?? []), item.notificationId].slice(-128);
    setAcknowledged(next);
    void AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => undefined);
    // Local acknowledgement prevents repeat dialogs even if marking the inbox read fails offline.
    void communicationApi
      .read(item.notificationId)
      .then(() => client.invalidateQueries({ queryKey: ['communication', userId] }))
      .catch(() => undefined);
    if (openRequest && path !== `/rescue/${item.requestId}`) router.push(`/rescue/${item.requestId}` as Href);
  };
  const title =
    notice?.type === 'admin_cancelled'
      ? en
        ? 'Administrator cancelled your request'
        : 'Admin đã hủy ca cứu hộ'
      : en
        ? 'The search has ended'
        : 'Đã hết thời gian tìm cứu hộ';
  const body =
    notice?.type === 'admin_cancelled'
      ? en
        ? 'An administrator cancelled your rescue request. The system will no longer assign a provider to this request. You can view its details or create a new request.'
        : 'Quản trị viên đã hủy yêu cầu cứu hộ của bạn. Hệ thống không tiếp tục điều phối ca này. Bạn có thể xem chi tiết hoặc tạo yêu cầu mới.'
      : en
        ? 'This search ended without assigning a rescue provider. Open the request to search again or cancel it.'
        : 'Đã hết lượt tìm nhưng chưa có cứu hộ viên nhận ca. Mở yêu cầu để tìm lại hoặc hủy nếu bạn không còn cần hỗ trợ.';
  if (!notice || !foreground) return null;
  return (
    <Modal
      transparent
      visible
      presentationStyle="overFullScreen"
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={() => acknowledge(notice)}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(insets.top, Spacing.lg),
            paddingBottom: Math.max(insets.bottom, Spacing.lg),
          },
        ]}
      >
        <View
          style={styles.dialog}
          accessibilityViewIsModal
          onAccessibilityEscape={() => acknowledge(notice)}
        >
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <Ionicons
              name={notice.type === 'admin_cancelled' ? 'close-circle-outline' : 'time-outline'}
              size={36}
              color={Colors.warning}
            />
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>
            {notice.type === 'search_ended' && notice.routingUnavailable ? (
              <Text style={styles.body}>
                {en
                  ? 'A suitable road route could not be calculated.'
                  : 'Hệ thống chưa tính được tuyến đường phù hợp.'}
              </Text>
            ) : null}
            <AppButton
              title={en ? 'View request' : 'Xem yêu cầu'}
              onPress={() => acknowledge(notice, true)}
            />
            <AppButton
              title={en ? 'Understood' : 'Đã hiểu'}
              variant="ghost"
              onPress={() => acknowledge(notice)}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.overlay,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  content: { padding: Spacing.lg, gap: Spacing.md },
  title: { ...Typography.h3, color: Colors.textPrimary },
  body: { ...Typography.body, color: Colors.textSecondary },
});
