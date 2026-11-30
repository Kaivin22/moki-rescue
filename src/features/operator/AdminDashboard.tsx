import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { NavigationCard } from '@/src/components/atoms/NavigationCard';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useI18n } from '@/src/i18n';
import { AdminCharts } from './AdminCharts';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';

export function AdminDashboard() {
  const router = useRouter();
  const english = useI18n((state) => state.language === 'en');
  const [calendar] = useState(() => {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
  });
  const [period, setPeriod] = useState<'week' | 'month' | 'year'>('week');
  const [selection, setSelection] = useState(calendar);
  const movePeriod = (direction: number) =>
    setSelection((previous) => {
      const date = new Date(previous.year, previous.month - 1 + (period === 'month' ? direction : 0), 1);
      const year = period === 'year' ? previous.year + direction : date.getFullYear();
      return year < 2000 || year > calendar.year + 1 ? previous : { year, month: date.getMonth() + 1 };
    });
  const statistics = useQuery({
    queryKey: ['rescue', 'operator-statistics', period, selection.year, selection.month],
    queryFn: () => rescueApi.statistics(period, selection.year, selection.month),
    refetchInterval: 30_000,
  });
  const error = statistics.error;
  const refresh = () => {
    void statistics.refetch();
  };
  const summary = statistics.data?.summary;
  const stats = [
    { label: english ? 'Open cases' : 'Ca đang mở', value: summary?.openCases },
    { label: english ? 'Awaiting a provider' : 'Chờ đội tiếp nhận', value: summary?.waitingCases },
    {
      label: english ? 'Verified teams' : 'Đội đã xác minh',
      value: summary?.verifiedTeams,
    },
    { label: english ? 'Open alerts' : 'Cảnh báo cần xử lý', value: summary?.openAlerts },
  ];
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={statistics.isRefetching} onRefresh={refresh} />}
      >
        <View style={styles.heading}>
          <Text style={styles.title}>{english ? 'Operations overview' : 'Tổng quan vận hành'}</Text>
          <NotificationEntry compact />
        </View>
        {error ? (
          <View style={styles.errorPanel}>
            <Text style={styles.error} accessibilityRole="alert">
              {error instanceof ApiClientError
                ? error.message
                : english
                  ? 'Could not load the overview.'
                  : 'Không tải được tổng quan.'}
            </Text>
            <AppButton
              title={english ? 'Retry connection' : 'Thử kết nối lại'}
              variant="outline"
              onPress={refresh}
            />
          </View>
        ) : null}
        <View style={styles.grid}>
          {stats.map((stat) => (
            <View style={styles.stat} key={stat.label}>
              <Text style={styles.number}>{stat.value == null ? '—' : stat.value}</Text>
              <Text style={styles.subtitle}>{stat.label}</Text>
            </View>
          ))}
        </View>
        <NavigationCard
          title={english ? 'Dispatch queue' : 'Hàng đợi điều phối'}
          description={
            english
              ? 'Inspect open cases and retry or reassign.'
              : 'Theo dõi ca đang mở, tìm lại đội và điều phối lại.'
          }
          icon="radio-outline"
          onPress={() => router.push('/(tabs)/operations')}
        />
        <NavigationCard
          title={english ? 'Cases needing attention' : 'Ca cần can thiệp'}
          description={english ? 'Resolve operational alerts.' : 'Xử lý cảnh báo và ghi kết quả can thiệp.'}
          icon="warning-outline"
          onPress={() => router.push('/operator/attention')}
        />
        <NavigationCard
          title={english ? 'Manage partner network' : 'Quản lý mạng lưới'}
          description={
            english
              ? 'Teams, providers, verification, services and permissions.'
              : 'Đội, cứu hộ viên, xác minh, dịch vụ và phân quyền.'
          }
          icon="people-outline"
          onPress={() => router.push('/operator')}
        />
        <NavigationCard
          title={english ? 'Audit log' : 'Nhật ký quản trị'}
          icon="document-text-outline"
          onPress={() => router.push('/operator/audit')}
        />
        <View style={styles.filters} accessibilityRole="radiogroup">
          {(['week', 'month', 'year'] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={
                value === 'week'
                  ? english
                    ? '7 days'
                    : '7 ngày'
                  : value === 'month'
                    ? english
                      ? 'Month'
                      : 'Tháng'
                    : english
                      ? 'Year'
                      : 'Năm'
              }
              accessibilityState={{ checked: period === value }}
              onPress={() => setPeriod(value)}
              style={[styles.filter, period === value && styles.filterActive]}
            >
              <Text style={period === value ? styles.filterLabelActive : styles.filterLabel}>
                {value === 'week'
                  ? english
                    ? '7 days'
                    : '7 ngày'
                  : value === 'month'
                    ? english
                      ? 'Month'
                      : 'Tháng'
                    : english
                      ? 'Year'
                      : 'Năm'}
              </Text>
            </Pressable>
          ))}
        </View>
        {period !== 'week' ? (
          <View style={styles.periodPicker}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={english ? 'Previous period' : 'Kỳ trước'}
              onPress={() => movePeriod(-1)}
              style={styles.arrow}
            >
              <Ionicons name="chevron-back" size={22} color={Colors.primary} />
            </Pressable>
            <Text style={styles.periodLabel}>
              {period === 'month'
                ? `${english ? 'Month' : 'Tháng'} ${selection.month}/${selection.year}`
                : `${english ? 'Year' : 'Năm'} ${selection.year}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={english ? 'Next period' : 'Kỳ sau'}
              onPress={() => movePeriod(1)}
              style={styles.arrow}
            >
              <Ionicons name="chevron-forward" size={22} color={Colors.primary} />
            </Pressable>
          </View>
        ) : null}
        <Text style={styles.caption}>
          {english
            ? 'The summary above shows the current situation. Charts follow the selected period.'
            : 'Các số tổng quan phía trên là tình trạng hiện tại. Biểu đồ bên dưới theo khoảng thời gian đã chọn.'}
        </Text>
        {statistics.data ? (
          <AdminCharts data={statistics.data} english={english} />
        ) : (
          <Text style={styles.caption}>
            {english ? 'Charts are awaiting data.' : 'Biểu đồ đang chờ dữ liệu.'}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  title: { ...Typography.h1, color: Colors.textPrimary, flex: 1, minWidth: 0 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  subtitle: { ...Typography.body, color: Colors.textSecondary },
  caption: { ...Typography.caption, color: Colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    gap: Spacing.sm,
  },
  number: { ...Typography.h1, color: Colors.primary },
  errorPanel: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorSoft,
  },
  error: { ...Typography.body, color: Colors.error },
  filters: { flexDirection: 'row', gap: Spacing.sm },
  filter: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.cardBg,
  },
  filterActive: { backgroundColor: Colors.primary },
  filterLabel: { ...Typography.bodyBold, color: Colors.primary },
  filterLabelActive: { ...Typography.bodyBold, color: Colors.white },
  periodPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.md,
  },
  arrow: { padding: Spacing.md },
  periodLabel: { ...Typography.bodyBold, color: Colors.textPrimary },
});
