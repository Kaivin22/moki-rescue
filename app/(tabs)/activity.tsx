import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { RequestSummaryCard } from '@/src/features/rescue/components/RequestSummaryCard';
import { useRequestHistory, useRequests } from '@/src/features/rescue/hooks/useRescueQueries';
import { AppButton } from '@/src/components/atoms/AppButton';
import { appDialog } from '@/src/components/atoms/ConfirmDialog';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiClientError } from '@/src/features/rescue/api/client';
import { useCopy, useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';

const COPY = {
  vi: {
    title: 'Hoạt động',
    subtitle: 'Mỗi ca có lịch sử trạng thái và người tham gia được kiểm soát.',
    open: 'Đang mở',
    closed: 'Đã kết thúc',
    error: 'Không thể tải danh sách. Kéo xuống để thử lại.',
    noClosed: 'Chưa có ca đã kết thúc.',
    noOpen: 'Không có ca đang hoạt động.',
    loadMore: 'Tải thêm',
  },
  en: {
    title: 'Activity',
    subtitle: 'Each request has controlled status history and participant access.',
    open: 'Active',
    closed: 'Closed',
    error: 'Could not load requests. Pull down to try again.',
    noClosed: 'There are no closed requests.',
    noOpen: 'There are no active requests.',
    loadMore: 'Load more',
  },
} as const;

export default function ActivityScreen() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const client = useQueryClient();
  const removeHistory = async (id?: string) => {
    await apiRequest<void>(id ? `/api/requests/history/${id}` : '/api/requests/history', {
      method: 'DELETE',
    });
    await client.invalidateQueries({ queryKey: ['rescue'] });
  };
  const insets = useSafeAreaInsets();
  const [history, setHistory] = useState(false);
  const activeRequests = useRequests(false);
  const historyRequests = useRequestHistory();
  const c = useCopy(COPY);
  const role = useAuthStore((state) => state.profile?.role);
  const english = useI18n((state) => state.language === 'en');
  const title =
    role === 'provider'
      ? english
        ? 'My assigned cases'
        : 'Ca được giao cho tôi'
      : role === 'admin'
        ? english
          ? 'Network case history'
          : 'Ca trên toàn hệ thống'
        : english
          ? 'My rescue requests'
          : 'Yêu cầu cứu hộ của tôi';
  const subtitle =
    role === 'provider'
      ? english
        ? 'Your current work and completed jobs.'
        : 'Công việc đang xử lý và các ca bạn đã thực hiện.'
      : role === 'admin'
        ? english
          ? 'Monitor case progress across the partner network.'
          : 'Theo dõi tiến độ và lịch sử ca của mạng lưới đối tác.'
        : english
          ? 'Track your requests and review completed rescues.'
          : 'Theo dõi yêu cầu đã gửi và xem lại các lần được cứu hộ.';
  const error = history ? historyRequests.error : activeRequests.error;
  const data = history
    ? (historyRequests.data?.pages.flatMap((page) => page) ?? [])
    : (activeRequests.data ?? []);
  const isError = history ? historyRequests.isError : activeRequests.isError;
  const isLoading = history ? historyRequests.isLoading : activeRequests.isLoading;
  const isRefetching = history ? historyRequests.isRefetching : activeRequests.isRefetching;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View
        style={[
          styles.header,
          desktop && { width: '100%', maxWidth: PageWidths.wide, alignSelf: 'center', paddingHorizontal: 32 },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={[styles.title, { flex: 1 }]}>{title}</Text>
          {history && role !== 'admin' && (
            <AppButton
              fullWidth={false}
              title={english ? 'History actions' : 'Thao tác'}
              variant="outline"
              onPress={() =>
                appDialog.alert(
                  english ? 'Clear history?' : 'Xóa tất cả lịch sử?',
                  english ? 'Closed cases remain available to support.' : 'Hồ sơ ca vẫn được lưu để hỗ trợ.',
                  [
                    { text: english ? 'Cancel' : 'Hủy', style: 'cancel' },
                    {
                      text: english ? 'Delete all' : 'Xóa tất cả',
                      style: 'destructive',
                      onPress: () => removeHistory(),
                    },
                  ],
                )
              }
            />
          )}
        </View>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <View
        style={[
          styles.switcher,
          desktop && {
            width: '100%',
            maxWidth: PageWidths.wide - 64,
            alignSelf: 'center',
            marginHorizontal: 0,
          },
        ]}
      >
        <Pressable
          onPress={() => setHistory(false)}
          accessibilityRole="tab"
          accessibilityLabel={c.open}
          accessibilityState={{ selected: !history }}
          style={[styles.switchItem, !history && styles.switchActive]}
        >
          <Text style={[styles.switchText, !history && styles.switchTextActive]}>{c.open}</Text>
        </Pressable>
        <Pressable
          onPress={() => setHistory(true)}
          accessibilityRole="tab"
          accessibilityLabel={c.closed}
          accessibilityState={{ selected: history }}
          style={[styles.switchItem, history && styles.switchActive]}
        >
          <Text style={[styles.switchText, history && styles.switchTextActive]}>{c.closed}</Text>
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { width: '100%', maxWidth: PageWidths.wide, alignSelf: 'center', padding: 32 },
          { paddingBottom: desktop ? 32 : 86 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void (history ? historyRequests.refetch() : activeRequests.refetch())}
            tintColor={Colors.primary}
          />
        }
      >
        {isError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error instanceof ApiClientError ? error.message : c.error}
          </Text>
        ) : null}
        {history && role !== 'admin' && null}
        <View style={{ flexDirection: desktop ? 'row' : 'column', flexWrap: 'wrap', gap: 16 }}>
          {data.map((request) => (
            <View
              key={request.id}
              style={desktop ? { width: '48%', flexGrow: 1, minWidth: 280 } : { width: '100%' }}
            >
              <RequestSummaryCard
                request={request}
                onPress={() => router.push(`/rescue/${request.id}`)}
                onMore={
                  history && role !== 'admin'
                    ? () =>
                        appDialog.alert(
                          english ? 'Remove from history?' : 'Xóa khỏi lịch sử?',
                          english ? 'Only your history view changes.' : 'Chỉ ẩn ca khỏi lịch sử của bạn.',
                          [
                            { text: english ? 'Cancel' : 'Hủy', style: 'cancel' },
                            {
                              text: english ? 'Delete' : 'Xóa',
                              style: 'destructive',
                              onPress: () => removeHistory(request.id),
                            },
                          ],
                        )
                    : undefined
                }
              />
            </View>
          ))}
        </View>
        {!isLoading && !isError && data.length === 0 ? (
          <View style={[styles.empty, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name={history ? 'checkmark-done-outline' : 'time-outline'}
                size={28}
                color={Colors.primary}
              />
            </View>
            <Text style={styles.emptyText}>{history ? c.noClosed : c.noOpen}</Text>
          </View>
        ) : null}
        {history && historyRequests.hasNextPage ? (
          <AppButton
            title={c.loadMore}
            variant="outline"
            loading={historyRequests.isFetchingNextPage}
            onPress={() => void historyRequests.fetchNextPage()}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { padding: Spacing.lg, paddingBottom: Spacing.md },
  title: { ...Typography.h1, color: Colors.textPrimary },
  subtitle: { ...Typography.body, color: Colors.textSecondary, marginTop: 4 },
  switcher: {
    flexDirection: 'row',
    marginHorizontal: Spacing.lg,
    padding: 4,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
  },
  switchItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
  },
  switchActive: {
    backgroundColor: Colors.cardBg,
    ...Shadow.card,
  },
  switchText: { ...Typography.bodyBold, color: Colors.textMuted },
  switchTextActive: { color: Colors.primaryDeep },
  content: { padding: Spacing.lg, gap: Spacing.md },
  error: { ...Typography.body, color: Colors.error },
  empty: {
    padding: Spacing.xl,
    borderRadius: Radius.xl,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
});
