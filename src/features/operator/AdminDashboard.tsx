import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import { DetailedAnalyticsSection, PeriodKpiStrip, ReportExportPanel } from './AdminAnalyticsPanels';
import { AdminCharts } from './AdminCharts';
import { exportStatisticsReport } from './downloadReport';
import type { ReportFormat } from './reportExport';

export function AdminDashboard() {
  const { desktop, navigation } = useResponsiveLayout();
  const router = useRouter();
  const english = useI18n((state) => state.language === 'en');
  const displayName = useAuthStore((state) => state.profile?.display_name ?? null);
  const [calendar] = useState(() => {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
  });
  const [period, setPeriod] = useState<'week' | 'month' | 'year'>('week');
  const [selection, setSelection] = useState(calendar);
  const [exporting, setExporting] = useState<ReportFormat | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const movePeriod = (direction: number) =>
    setSelection((previous) => {
      const date = new Date(previous.year, previous.month - 1 + (period === 'month' ? direction : 0), 1);
      const year = period === 'year' ? previous.year + direction : date.getFullYear();
      return year < 2000 ||
        year > calendar.year ||
        (year === calendar.year && period === 'month' && date.getMonth() + 1 > calendar.month)
        ? previous
        : { year, month: date.getMonth() + 1 };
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

  const handleExport = async (format: ReportFormat) => {
    if (!statistics.data || exporting) return;
    setExporting(format);
    setExportNotice(null);
    try {
      const result = await exportStatisticsReport(statistics.data, format, {
        english,
        reporterName: displayName,
      });
      setExportNotice(
        result.delivered === 'download'
          ? english
            ? `Downloaded ${result.filename}`
            : `Đã tải xuống tệp báo cáo ${result.filename}`
          : english
            ? 'Opened share sheet with the operations report summary.'
            : 'Đã mở bảng chia sẻ bản tóm tắt báo cáo vận hành.',
      );
    } catch {
      setExportNotice(
        english
          ? 'Could not export the report. Please try again.'
          : 'Không thể xuất tệp báo cáo. Vui lòng thử lại.',
      );
    } finally {
      setExporting(null);
    }
  };

  const summary = statistics.data?.summary;
  const stats: {
    label: string;
    value: number | undefined;
    icon: keyof typeof Ionicons.glyphMap;
    bg: string;
    fg: string;
    href: Href;
  }[] = [
    {
      label: english ? 'Open cases' : 'Ca đang mở',
      value: summary?.openCases,
      icon: 'pulse-outline',
      bg: Colors.primarySoft,
      fg: Colors.primaryDeep,
      href: '/(tabs)/operations',
    },
    {
      label: english ? 'Awaiting a provider' : 'Chờ đội tiếp nhận',
      value: summary?.waitingCases,
      icon: 'hourglass-outline',
      bg: Colors.amberSoft,
      fg: Colors.amber,
      href: '/(tabs)/operations',
    },
    {
      label: english ? 'Verified teams' : 'Đội đã xác minh',
      value: summary?.verifiedTeams,
      icon: 'storefront-outline',
      bg: Colors.tealSoft,
      fg: Colors.teal,
      href: '/operator/teams',
    },
    {
      label: english ? 'Open alerts' : 'Cảnh báo cần xử lý',
      value: summary?.openAlerts,
      icon: 'warning-outline',
      bg: Colors.errorSoft,
      fg: Colors.error,
      href: '/operator/attention',
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.content, desktop && { maxWidth: PageWidths.wide, padding: 32 }]}
        refreshControl={<RefreshControl refreshing={statistics.isRefetching} onRefresh={refresh} />}
      >
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={styles.title}>
              {english ? 'Operations statistics & reports' : 'Thống kê & Báo cáo vận hành'}
            </Text>
            <Text style={styles.caption}>
              {english
                ? 'Live operational pulse, service analytics, partner performance, and Word/Excel exports.'
                : 'Chỉ số trực tiếp, phân tích dịch vụ, hiệu suất đội đối tác và xuất báo cáo Word / Excel.'}
            </Text>
          </View>
          {desktop && statistics.data ? (
            <View style={styles.headerQuickActions}>
              <AppButton
                title={english ? 'Word (.doc)' : 'Xuất Word'}
                size="sm"
                fullWidth={false}
                variant="outline"
                leftIcon="document-text-outline"
                loading={exporting === 'doc'}
                disabled={exporting !== null}
                onPress={() => handleExport('doc')}
              />
              <AppButton
                title={english ? 'Excel (.xls)' : 'Xuất Excel'}
                size="sm"
                fullWidth={false}
                variant="primary"
                leftIcon="grid-outline"
                loading={exporting === 'xls'}
                disabled={exporting !== null}
                onPress={() => handleExport('xls')}
              />
            </View>
          ) : null}
          {!navigation && <NotificationEntry compact />}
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

        <View style={styles.sectionHeader}>
          <View style={styles.liveDot} />
          <Text style={styles.sectionLabel}>
            {english ? 'LIVE NETWORK SNAPSHOT' : 'TRẠNG THÁI MẠNG LƯỚI HIỆN TẠI'}
          </Text>
        </View>

        <View style={styles.grid}>
          {stats.map((stat) => (
            <Pressable
              key={stat.label}
              accessibilityRole="button"
              accessibilityLabel={`${stat.label}: ${stat.value == null ? '—' : stat.value}`}
              onPress={() => router.push(stat.href)}
              style={({ pressed }) => [
                styles.stat,
                Shadow.card,
                desktop && { flexBasis: '22%' },
                pressed && styles.statPressed,
              ]}
            >
              <View style={styles.statTop}>
                <View style={[styles.statIconWrap, { backgroundColor: stat.bg }]}>
                  <Ionicons name={stat.icon} size={20} color={stat.fg} />
                </View>
                <Ionicons name="arrow-forward" size={16} color={Colors.textMuted} />
              </View>
              <Text style={[styles.number, { color: stat.fg }]}>{stat.value == null ? '—' : stat.value}</Text>
              <Text style={styles.subtitle}>{stat.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Ionicons name="analytics-outline" size={15} color={Colors.primaryDeep} />
          <Text style={styles.sectionLabel}>
            {english ? 'PERIOD ANALYTICS & REPORTS' : 'PHÂN TÍCH THEO KỲ & BÁO CÁO'}
          </Text>
        </View>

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
              onPress={() => {
                setPeriod(value);
                setExportNotice(null);
              }}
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
          <View style={[styles.periodPicker, Shadow.card]}>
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
              disabled={
                selection.year >= calendar.year && (period === 'year' || selection.month >= calendar.month)
              }
              accessibilityState={{
                disabled:
                  selection.year >= calendar.year && (period === 'year' || selection.month >= calendar.month),
              }}
              onPress={() => movePeriod(1)}
              style={styles.arrow}
            >
              <Ionicons name="chevron-forward" size={22} color={Colors.primary} />
            </Pressable>
          </View>
        ) : null}

        {statistics.data ? (
          <>
            <PeriodKpiStrip data={statistics.data} english={english} />
            <ReportExportPanel
              data={statistics.data}
              english={english}
              exporting={exporting}
              statusMessage={exportNotice}
              onExport={handleExport}
            />
            <AdminCharts data={statistics.data} english={english} />
            <DetailedAnalyticsSection data={statistics.data} english={english} />
          </>
        ) : (
          <View style={[styles.loadingCard, Shadow.card]}>
            <Text style={styles.caption}>
              {english
                ? 'Statistics and report data are loading...'
                : 'Đang tải dữ liệu thống kê và báo cáo...'}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl * 1.5,
    gap: Spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
  headingCopy: { flex: 1, minWidth: 220, gap: 4 },
  headerQuickActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  title: { ...Typography.h1, color: Colors.textPrimary },
  subtitle: { ...Typography.body, color: Colors.textSecondary },
  caption: { ...Typography.caption, color: Colors.textMuted },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: Colors.textSecondary,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  statPressed: { opacity: 0.85 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statIconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { ...Typography.h1, fontVariant: ['tabular-nums'] },
  errorPanel: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorSoft,
  },
  error: { ...Typography.body, color: Colors.error },
  filters: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filter: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  filterActive: { backgroundColor: Colors.primaryDeep },
  filterLabel: { ...Typography.bodyBold, color: Colors.textSecondary },
  filterLabelActive: { ...Typography.bodyBold, color: Colors.white },
  periodPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  arrow: { padding: Spacing.md },
  periodLabel: { ...Typography.bodyBold, color: Colors.textPrimary },
  loadingCard: {
    padding: Spacing.lg,
    borderRadius: Radius.xl,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
});
