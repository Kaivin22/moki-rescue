import { DataTable } from '@/src/components/layout/DataTable';
import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useCopy, useI18n } from '@/src/i18n';

const COPY = {
  vi: {
    title: 'Nhật ký quản trị',
    intro:
      'Nhật ký cho biết ai thực hiện thao tác, trên tài khoản, đội hoặc ca nào và vào lúc nào. Mã đối tượng là ID của bản ghi bị tác động.',
    actor: 'Người thực hiện',
    system: 'Hệ thống',
    entity: 'Đối tượng',
    empty: 'Chưa có sự kiện quản trị.',
    error: 'Không tải được nhật ký.',
    loadMore: 'Tải thêm',
    details: 'Xem mã đầy đủ',
    hide: 'Thu gọn mã',
    code: 'Mã đối tượng',
    types: {
      profile: 'Tài khoản',
      provider: 'Cứu hộ viên',
      rescue_team: 'Đội cứu hộ',
      team: 'Đội cứu hộ',
      rescue_request: 'Ca cứu hộ',
      service_type: 'Dịch vụ',
      review: 'Đánh giá',
      announcement: 'Thông báo',
      support_ticket: 'Phiếu hỗ trợ',
    },
  },
  en: {
    title: 'Administration audit log',
    intro:
      'The log records who did what, to which entity, and when. It excludes tokens, coordinates, and sensitive content.',
    actor: 'Actor',
    system: 'System',
    entity: 'Entity',
    empty: 'There are no administration events.',
    error: 'Could not load the audit log.',
    loadMore: 'Load more',
    details: 'Show full ID',
    hide: 'Hide full ID',
    code: 'Entity ID',
    types: {
      profile: 'Account',
      provider: 'Provider',
      rescue_team: 'Rescue team',
      team: 'Rescue team',
      rescue_request: 'Rescue case',
      service_type: 'Service',
      review: 'Review',
      announcement: 'Announcement',
      support_ticket: 'Support ticket',
    },
  },
} as const;

export default function AuditLogScreen() {
  const { desktop } = useResponsiveLayout();
  const c = useCopy(COPY);
  const english = useI18n((state) => state.language === 'en');
  const pageSize = 30;
  const logs = useInfiniteQuery({
    queryKey: ['rescue', 'audit-logs'],
    initialPageParam: undefined as { before: string; beforeId: number } | undefined,
    queryFn: ({ pageParam }) => rescueApi.auditLogs(pageParam, pageSize),
    getNextPageParam: (lastPage) =>
      lastPage.length < pageSize
        ? undefined
        : lastPage[lastPage.length - 1]
          ? {
              before: lastPage[lastPage.length - 1].createdAt,
              beforeId: lastPage[lastPage.length - 1].id,
            }
          : undefined,
  });
  const entries = logs.data?.pages.flatMap((page) => page) ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScreenHeader title={c.title} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { maxWidth: PageWidths.wide, width: '100%', alignSelf: 'center', padding: 32 },
        ]}
        refreshControl={
          <RefreshControl refreshing={logs.isRefetching} onRefresh={() => void logs.refetch()} />
        }
      >
        <Text style={styles.intro}>{c.intro}</Text>
        {logs.isError ? <Text style={styles.error}>{c.error}</Text> : null}
        {!logs.isLoading && entries.length === 0 ? <Text style={styles.intro}>{c.empty}</Text> : null}
        <DataTable
          columns={[
            { title: english ? 'Action' : 'Thao tác', flex: 2 },
            { title: english ? 'Actor' : 'Người thực hiện' },
            { title: english ? 'Record' : 'Đối tượng' },
            { title: english ? 'Time' : 'Thời gian' },
          ]}
          rows={entries.map((entry) => ({
            key: entry.id,
            cells: [
              auditLabel(entry.action, english),
              entry.actorDisplayName ?? c.system,
              (c.types as Record<string, string>)[entry.entityType] ?? (english ? 'Record' : 'Bản ghi'),
              new Date(entry.createdAt).toLocaleString(english ? 'en-GB' : 'vi-VN'),
            ],
            mobile: (
              <View key={entry.id} style={styles.card}>
                <View style={styles.heading}>
                  <Ionicons name="document-text-outline" size={20} color={Colors.primary} />
                  <Text style={styles.action}>{auditLabel(entry.action, english)}</Text>
                </View>
                <Text style={styles.meta}>
                  {c.actor}: {entry.actorDisplayName ?? c.system}
                </Text>
                <Text style={styles.meta}>
                  {c.entity}: {(c.types as Record<string, string>)[entry.entityType] ?? entry.entityType}
                </Text>
                {entry.entityId ? (
                  <>
                    <Text selectable style={styles.meta}>
                      {c.code}: {entry.entityId.slice(0, 8)}…
                    </Text>
                  </>
                ) : null}
                <Text style={styles.time}>
                  {new Date(entry.createdAt).toLocaleString(english ? 'en-GB' : 'vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                  })}
                </Text>
              </View>
            ),
          }))}
        />
        {logs.hasNextPage ? (
          <AppButton
            title={c.loadMore}
            variant="outline"
            loading={logs.isFetchingNextPage}
            onPress={() => void logs.fetchNextPage()}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  intro: { ...Typography.body, color: Colors.textSecondary },
  error: { ...Typography.body, color: Colors.error },
  card: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.cardBg,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  action: { ...Typography.bodyBold, color: Colors.textPrimary, flex: 1 },
  meta: { ...Typography.caption, color: Colors.textSecondary },
  time: { ...Typography.caption, color: Colors.textMuted },
});

function auditLabel(action: string, en: boolean) {
  const labels: Record<string, [string, string]> = {
    'account.deletion_requested': ['Yêu cầu xóa tài khoản', 'Account deletion requested'],
    'account.lookup': ['Tra cứu tài khoản', 'Account lookup'],
    'push_devices.revoked_all': ['Thu hồi thiết bị nhận thông báo', 'Notification devices revoked'],
    'team.created': ['Thêm cửa hàng', 'Shop created'],
    'team.details_updated': ['Sửa thông tin cửa hàng', 'Shop details updated'],
    'team.verification.updated': ['Cập nhật xác minh', 'Verification updated'],
    'team.capabilities.updated': ['Cập nhật dịch vụ của đội', 'Team services updated'],
    'provider.details_updated': ['Sửa thông tin cứu hộ viên', 'Provider details updated'],
    'dispatch.retry': ['Tìm lại cứu hộ viên', 'Dispatch retried'],
    'dispatch.reassign': ['Điều phối lại ca', 'Case reassigned'],
    'attention.resolved': ['Xử lý cảnh báo ca', 'Case alert resolved'],
    'announcement.published': ['Gửi thông báo', 'Announcement published'],
    'announcement.withdrawn': ['Thu hồi thông báo', 'Announcement withdrawn'],
    'service_type.created': ['Thêm dịch vụ', 'Service created'],
  };
  return labels[action]?.[en ? 1 : 0] ?? (en ? 'Operational update' : 'Cập nhật vận hành');
}
