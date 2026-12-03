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
import { ApiClientError } from '@/src/features/rescue/api/client';
import { useOpenDispatchSupport } from '@/src/features/support/DispatchSupport';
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
  const openSupport = useOpenDispatchSupport();
  const en = useI18n((s) => s.language === 'en');
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const storageKey = `customer-case-notices:${userId}`;
  const [acknowledged, setAcknowledged] = useState<string[] | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [busyAction, setBusyAction] = useState<'retry' | 'support' | 'cancel' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
    setActionError(null);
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

  const handleRetryAnotherProvider = async (item: Notice) => {
    if (busyAction) return;
    setBusyAction('retry');
    setActionError(null);
    try {
      await rescueApi.retryCustomer(item.requestId);
      await client.invalidateQueries({ queryKey: ['rescue'] });
      acknowledge(item, true);
    } catch (error) {
      setActionError(
        error instanceof ApiClientError
          ? error.message
          : en
            ? 'Could not search for another provider. Try again.'
            : 'Chưa thể tìm lại cứu hộ viên khác. Hãy thử lại.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCallSupport = async (item: Notice) => {
    if (busyAction) return;
    setBusyAction('support');
    setActionError(null);
    try {
      await rescueApi.requestSupport(item.requestId, 'no_provider').catch(() => undefined);
      await client.invalidateQueries({ queryKey: ['rescue'] });
      acknowledge(item, false);
      openSupport?.('general');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelRequest = async (item: Notice) => {
    if (busyAction) return;
    setBusyAction('cancel');
    setActionError(null);
    try {
      const latest = await rescueApi.request(item.requestId);
      await rescueApi.cancel(item.requestId, {
        reasonCode: 'provider_unavailable',
        note: en
          ? 'Customer cancelled after en-route provider withdrew.'
          : 'Khách chọn hủy ca sau khi cứu hộ viên hủy chuyến đang di chuyển.',
        expectedVersion: latest.version,
      });
      await client.invalidateQueries({ queryKey: ['rescue'] });
      acknowledge(item, true);
    } catch (error) {
      setActionError(
        error instanceof ApiClientError
          ? error.message
          : en
            ? 'Could not cancel the request. Try again.'
            : 'Chưa thể hủy ca cứu hộ. Hãy thử lại.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  // Avoid showing duplicate floating dialogs if customer is already viewing the same case's withdrawal dialog.
  if (
    !notice ||
    !foreground ||
    (notice.type === 'provider_withdrew' && path === `/rescue/${notice.requestId}`)
  ) {
    return null;
  }

  const title =
    notice.type === 'provider_withdrew'
      ? en
        ? 'Your rescue provider cancelled the trip'
        : 'Cứu hộ viên đã hủy chuyến'
      : notice.type === 'admin_cancelled'
        ? en
          ? 'Administrator cancelled your request'
          : 'Admin đã hủy ca cứu hộ'
        : en
          ? 'The search has ended'
          : 'Đã hết thời gian tìm cứu hộ';

  const body =
    notice.type === 'provider_withdrew'
      ? en
        ? 'The provider who was on the way cannot continue this rescue. Please review the reason below and choose how you would like to proceed.'
        : 'Cứu hộ viên đang di chuyển không thể tiếp tục thực hiện ca của bạn. Hãy xem lý do bên dưới và chọn phương án xử lý.'
      : notice.type === 'admin_cancelled'
        ? en
          ? `An administrator cancelled your rescue request.${notice.reason ? '\n\nReason: ' + notice.reason : ''}\n\nThe system will no longer assign a provider to this request. You can view its details or create a new request.`
          : `Quản trị viên đã hủy yêu cầu cứu hộ của bạn.${notice.reason ? '\n\nLý do: ' + notice.reason : ''}\n\nHệ thống không tiếp tục điều phối ca này. Bạn có thể xem chi tiết hoặc tạo yêu cầu mới.`
        : en
          ? 'This search ended without assigning a rescue provider. Open the request to search again or cancel it.'
          : 'Đã hết lượt tìm nhưng chưa có cứu hộ viên nhận ca. Mở yêu cầu để tìm lại hoặc hủy nếu bạn không còn cần hỗ trợ.';

  return (
    <Modal
      transparent
      visible
      presentationStyle="overFullScreen"
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={() => {
        if (notice.type !== 'provider_withdrew') acknowledge(notice);
      }}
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
          onAccessibilityEscape={() => {
            if (notice.type !== 'provider_withdrew') acknowledge(notice);
          }}
        >
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <Ionicons
              name={
                notice.type === 'provider_withdrew'
                  ? 'alert-circle-outline'
                  : notice.type === 'admin_cancelled'
                    ? 'close-circle-outline'
                    : 'time-outline'
              }
              size={38}
              color={notice.type === 'provider_withdrew' ? Colors.error : Colors.warning}
            />
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>

            {notice.type === 'provider_withdrew' && notice.reason ? (
              <View style={styles.reasonBox}>
                <Text style={styles.reasonLabel}>
                  {en ? 'Reason from rescue provider' : 'Lý do cứu hộ viên hủy'}
                </Text>
                <Text selectable style={styles.reasonText}>
                  {notice.reason}
                </Text>
              </View>
            ) : null}

            {notice.type === 'search_ended' && notice.routingUnavailable ? (
              <Text style={styles.body}>
                {en
                  ? 'A suitable road route could not be calculated.'
                  : 'Hệ thống chưa tính được tuyến đường phù hợp.'}
              </Text>
            ) : null}

            {actionError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {actionError}
              </Text>
            ) : null}

            {notice.type === 'provider_withdrew' ? (
              <>
                <AppButton
                  title={en ? 'Find another rescue provider' : 'Gọi lại cứu hộ viên khác'}
                  leftIcon="refresh-outline"
                  loading={busyAction === 'retry'}
                  disabled={busyAction !== null && busyAction !== 'retry'}
                  onPress={() => void handleRetryAnotherProvider(notice)}
                />
                <AppButton
                  title={en ? 'Call support hotline' : 'Gọi tổng đài hỗ trợ'}
                  leftIcon="call-outline"
                  variant="outline"
                  loading={busyAction === 'support'}
                  disabled={busyAction !== null && busyAction !== 'support'}
                  onPress={() => void handleCallSupport(notice)}
                />
                <AppButton
                  title={en ? 'Cancel rescue request' : 'Hủy ca cứu hộ'}
                  leftIcon="close-circle-outline"
                  variant="destructive"
                  loading={busyAction === 'cancel'}
                  disabled={busyAction !== null && busyAction !== 'cancel'}
                  onPress={() => void handleCancelRequest(notice)}
                />
              </>
            ) : (
              <>
                <AppButton
                  title={en ? 'View request' : 'Xem yêu cầu'}
                  onPress={() => acknowledge(notice, true)}
                />
                <AppButton
                  title={en ? 'Understood' : 'Đã hiểu'}
                  variant="ghost"
                  onPress={() => acknowledge(notice)}
                />
              </>
            )}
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
    maxWidth: 440,
    maxHeight: '100%',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  content: { padding: Spacing.lg, gap: Spacing.md },
  title: { ...Typography.h3, color: Colors.textPrimary },
  body: { ...Typography.body, color: Colors.textSecondary },
  reasonBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorSoft,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    gap: Spacing.xs,
  },
  reasonLabel: { ...Typography.caption, color: Colors.error },
  reasonText: { ...Typography.bodyBold, color: Colors.textPrimary },
  error: { ...Typography.caption, color: Colors.error },
});
