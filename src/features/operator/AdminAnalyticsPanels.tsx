import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import type { OperatorStatistics } from '@/src/types/rescue';
import {
  cancellationReasonLabel,
  formatReportPeriodLabel,
  percentage,
  resolveStatisticsOverview,
  teamStatusLabel,
  type ReportFormat,
} from './reportExport';

interface PeriodKpiStripProps {
  data: OperatorStatistics;
  english: boolean;
}

export function PeriodKpiStrip({ data, english }: PeriodKpiStripProps) {
  const { desktop } = useResponsiveLayout();
  const overview = resolveStatisticsOverview(data);

  const items: {
    label: string;
    value: string;
    sub: string;
    icon: keyof typeof Ionicons.glyphMap;
    bg: string;
    fg: string;
  }[] = [
    {
      label: english ? 'Cases in period' : 'Tổng ca trong kỳ',
      value: String(overview.totalCases),
      sub: english
        ? `${overview.activeCustomers} customers · ${overview.activeProviders} providers`
        : `${overview.activeCustomers} khách · ${overview.activeProviders} cứu hộ viên`,
      icon: 'layers-outline',
      bg: Colors.primarySoft,
      fg: Colors.primaryDeep,
    },
    {
      label: english ? 'Completion rate' : 'Tỷ lệ hoàn thành',
      value: `${overview.completionRate.toFixed(1)}%`,
      sub: english
        ? `${overview.completedCases} completed · ${overview.cancelledCases} cancelled`
        : `${overview.completedCases} hoàn thành · ${overview.cancelledCases} hủy`,
      icon: 'checkmark-done-circle-outline',
      bg: Colors.successSoft,
      fg: Colors.success,
    },
    {
      label: english ? 'Average ETA' : 'ETA trung bình',
      value:
        overview.averageEtaMinutes != null
          ? `${overview.averageEtaMinutes.toFixed(1)} ${english ? 'min' : 'phút'}`
          : '—',
      sub: english ? 'Road dispatch estimate' : 'Ước tính di chuyển thực tế',
      icon: 'speedometer-outline',
      bg: Colors.tealSoft,
      fg: Colors.teal,
    },
    {
      label: english ? 'Service quality' : 'Đánh giá trung bình',
      value: overview.averageRating != null ? `${overview.averageRating.toFixed(2)} ★` : '—',
      sub: english ? `${overview.reviewCount} verified reviews` : `${overview.reviewCount} lượt đánh giá`,
      icon: 'star-outline',
      bg: Colors.amberSoft,
      fg: Colors.amber,
    },
    {
      label: english ? 'Incident reports' : 'Khiếu nại / sự cố',
      value: String(overview.incidentCount),
      sub: english ? `${overview.openIncidents} still open` : `${overview.openIncidents} đang chờ xử lý`,
      icon: 'shield-half-outline',
      bg: overview.openIncidents > 0 ? Colors.errorSoft : Colors.indigoSoft,
      fg: overview.openIncidents > 0 ? Colors.error : Colors.indigo,
    },
  ];

  return (
    <View style={styles.kpiRow}>
      {items.map((item) => (
        <View key={item.label} style={[styles.kpiCard, Shadow.card, desktop && styles.kpiCardDesktop]}>
          <View style={styles.kpiHeader}>
            <View style={[styles.kpiIconWrap, { backgroundColor: item.bg }]}>
              <Ionicons name={item.icon} size={18} color={item.fg} />
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              {item.label}
            </Text>
          </View>
          <Text style={[styles.kpiValue, { color: item.fg }]}>{item.value}</Text>
          <Text style={styles.kpiSub} numberOfLines={1}>
            {item.sub}
          </Text>
        </View>
      ))}
    </View>
  );
}

interface ReportExportPanelProps {
  data: OperatorStatistics;
  english: boolean;
  exporting: ReportFormat | null;
  statusMessage: string | null;
  onExport: (format: ReportFormat) => void;
}

export function ReportExportPanel({
  data,
  english,
  exporting,
  statusMessage,
  onExport,
}: ReportExportPanelProps) {
  const { desktop } = useResponsiveLayout();
  const periodLabel = formatReportPeriodLabel(data, english);
  const overview = resolveStatisticsOverview(data);

  return (
    <View style={[styles.reportCard, Shadow.card]}>
      <View style={[styles.reportTop, desktop && styles.reportTopDesktop]}>
        <View style={styles.reportInfo}>
          <View style={styles.reportBadge}>
            <Ionicons name="document-attach-outline" size={15} color={Colors.primaryDeep} />
            <Text style={styles.reportBadgeText}>
              {english ? 'OPERATIONS REPORT HUB' : 'TRUNG TÂM BÁO CÁO VẬN HÀNH'}
            </Text>
          </View>
          <Text style={styles.reportTitle}>
            {english ? `Export period report (${periodLabel})` : `Xuất báo cáo thống kê (${periodLabel})`}
          </Text>
          <Text style={styles.reportDesc}>
            {english
              ? 'Includes executive KPIs, case status breakdown, service demand, partner team leaderboard, and daily/monthly series.'
              : 'Bao gồm toàn bộ KPI tổng hợp, phân bố trạng thái, cơ cấu dịch vụ, xếp hạng đội cứu hộ và bảng số liệu chi tiết theo ngày/tháng.'}
          </Text>
          <View style={styles.reportMetaRow}>
            <View style={styles.metaPill}>
              <Ionicons name="calendar-outline" size={13} color={Colors.textSecondary} />
              <Text style={styles.metaPillText}>
                {data.fromDate} → {data.toDate}
              </Text>
            </View>
            <View style={styles.metaPill}>
              <Ionicons name="stats-chart-outline" size={13} color={Colors.textSecondary} />
              <Text style={styles.metaPillText}>
                {overview.totalCases} {english ? 'cases' : 'ca'} · {(data.services ?? []).length}{' '}
                {english ? 'services' : 'dịch vụ'} · {(data.teams ?? []).length} {english ? 'teams' : 'đội'}
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.reportActions, desktop && styles.reportActionsDesktop]}>
          <AppButton
            title={
              exporting === 'doc'
                ? english
                  ? 'Generating Word...'
                  : 'Đang tạo file Word...'
                : english
                  ? 'Export Word (.doc)'
                  : 'Xuất file Word (.doc)'
            }
            variant="brand"
            leftIcon="document-text-outline"
            loading={exporting === 'doc'}
            disabled={exporting !== null}
            onPress={() => onExport('doc')}
          />
          <AppButton
            title={
              exporting === 'xls'
                ? english
                  ? 'Generating Excel...'
                  : 'Đang tạo file Excel...'
                : english
                  ? 'Export Excel (.xls)'
                  : 'Xuất file Excel (.xls)'
            }
            variant="primary"
            leftIcon="grid-outline"
            loading={exporting === 'xls'}
            disabled={exporting !== null}
            onPress={() => onExport('xls')}
          />
          {Platform.OS !== 'web' ? (
            <Text style={styles.mobileHint}>
              {english
                ? 'On mobile, tapping opens the system Share sheet. Use Web for direct .doc / .xls downloads.'
                : 'Trên điện thoại sẽ mở chia sẻ nhanh. Mở bản Web để tải trực tiếp tệp .doc / .xls.'}
            </Text>
          ) : null}
        </View>
      </View>

      {statusMessage ? (
        <View style={styles.statusNotice} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.statusNoticeText}>{statusMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}

interface DetailedAnalyticsProps {
  data: OperatorStatistics;
  english: boolean;
}

export function DetailedAnalyticsSection({ data, english }: DetailedAnalyticsProps) {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const services = data.services ?? [];
  const teams = data.teams ?? [];
  const cancellations = data.cancellations ?? [];
  const overview = resolveStatisticsOverview(data);
  const maxServiceCount = Math.max(1, ...services.map((item) => item.totalCount));

  return (
    <View style={styles.sectionStack}>
      <View style={[styles.twoCol, desktop && styles.twoColDesktop]}>
        {/* Service Type Breakdown */}
        <View style={[styles.card, Shadow.card, desktop && styles.colFlex]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.cardTitle}>
                {english ? 'Demand by service type' : 'Phân tích theo loại dịch vụ'}
              </Text>
              <Text style={styles.cardSubtitle}>
                {english
                  ? 'Volume, completion rate, and average ETA per roadside service.'
                  : 'Số ca, tỷ lệ hoàn thành và ETA trung bình của từng nhóm sự cố.'}
              </Text>
            </View>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>
                {services.length} {english ? 'services' : 'dịch vụ'}
              </Text>
            </View>
          </View>

          {services.length === 0 ? (
            <Text style={styles.emptyText}>
              {english ? 'No service statistics yet.' : 'Chưa có dữ liệu dịch vụ trong kỳ.'}
            </Text>
          ) : (
            <View style={styles.listStack}>
              {services.map((service) => {
                const barWidth = Math.max(
                  service.totalCount > 0 ? 8 : 0,
                  Math.round((service.totalCount / maxServiceCount) * 100),
                );
                const share = percentage(service.totalCount, overview.totalCases);
                const completionRate = percentage(service.completedCount, service.totalCount);
                return (
                  <View key={service.serviceCode} style={styles.serviceRow}>
                    <View style={styles.serviceTop}>
                      <View style={styles.serviceNameWrap}>
                        <View style={styles.serviceIconBox}>
                          <Ionicons
                            name={(service.iconName as keyof typeof Ionicons.glyphMap) || 'construct-outline'}
                            size={16}
                            color={Colors.primaryDeep}
                          />
                        </View>
                        <Text style={styles.serviceName} numberOfLines={1}>
                          {service.serviceLabel}
                        </Text>
                      </View>
                      <Text style={styles.serviceCount}>
                        {service.totalCount} <Text style={styles.serviceShare}>({share.toFixed(1)}%)</Text>
                      </Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${barWidth}%` }]} />
                    </View>
                    <View style={styles.serviceFooter}>
                      <Text style={styles.serviceMeta}>
                        {english ? 'Completed' : 'Hoàn thành'}: {service.completedCount} (
                        {completionRate.toFixed(0)}%) · {english ? 'Cancelled' : 'Hủy'}:{' '}
                        {service.cancelledCount}
                      </Text>
                      {service.averageEtaMinutes != null ? (
                        <Text style={styles.serviceEta}>
                          ETA {service.averageEtaMinutes.toFixed(1)} {english ? 'min' : 'phút'}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Partner Team Performance */}
        <View style={[styles.card, Shadow.card, desktop && styles.colFlex]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.cardTitle}>
                {english ? 'Partner team performance' : 'Hiệu suất đội cứu hộ đối tác'}
              </Text>
              <Text style={styles.cardSubtitle}>
                {english
                  ? 'Ranked by assigned case volume and completion rate in this period.'
                  : 'Xếp hạng theo số ca tiếp nhận, tỷ lệ hoàn thành và đánh giá khách hàng.'}
              </Text>
            </View>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>
                {teams.length} {english ? 'teams' : 'đội'}
              </Text>
            </View>
          </View>

          {teams.length === 0 ? (
            <Text style={styles.emptyText}>
              {english ? 'No partner teams found.' : 'Chưa có đội cứu hộ đối tác nào.'}
            </Text>
          ) : (
            <View style={styles.listStack}>
              {teams.map((team, index) => {
                const rate = percentage(team.completedCases, team.totalCases);
                const statusColor =
                  team.status === 'verified'
                    ? Colors.success
                    : team.status === 'suspended'
                      ? Colors.error
                      : Colors.warning;
                const statusBg =
                  team.status === 'verified'
                    ? Colors.successSoft
                    : team.status === 'suspended'
                      ? Colors.errorSoft
                      : Colors.warningSoft;
                return (
                  <Pressable
                    key={team.teamId}
                    accessibilityRole="button"
                    accessibilityLabel={`${team.teamName}: ${team.totalCases} ${english ? 'cases' : 'ca'}`}
                    onPress={() => router.push(`/operator/team/${team.teamId}`)}
                    style={({ pressed }) => [styles.teamRow, pressed && styles.rowPressed]}
                  >
                    <View style={[styles.rankBadge, index < 3 && styles.rankBadgeTop]}>
                      <Text style={[styles.rankText, index < 3 && styles.rankTextTop]}>#{index + 1}</Text>
                    </View>
                    <View style={styles.teamMain}>
                      <View style={styles.teamNameRow}>
                        <Text style={styles.teamName} numberOfLines={1}>
                          {team.teamName}
                        </Text>
                        <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                          <Text style={[styles.statusPillText, { color: statusColor }]}>
                            {teamStatusLabel(team.status, english)}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.teamMeta}>
                        {team.activeProviders} {english ? 'active staff' : 'nhân sự'} · {team.completedCases}/
                        {team.totalCases} {english ? 'completed' : 'hoàn thành'} · {team.cancelledCases}{' '}
                        {english ? 'cancelled' : 'hủy'}
                      </Text>
                    </View>
                    <View style={styles.teamMetrics}>
                      <Text style={styles.teamRate}>{rate.toFixed(0)}%</Text>
                      <Text style={styles.teamRating}>
                        {team.averageRating != null ? `★ ${team.averageRating.toFixed(1)}` : '—'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Cancellation Reasons */}
      <View style={[styles.card, Shadow.card]}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.cardTitle}>
              {english ? 'Cancellation breakdown' : 'Phân tích lý do hủy / không hoàn thành ca'}
            </Text>
            <Text style={styles.cardSubtitle}>
              {english
                ? 'Helps operators spot dispatch delays, location mismatches, or unmet demand.'
                : 'Giúp quản trị nhận diện nguyên nhân hủy để tối ưu thời gian điều phối và chất lượng phục vụ.'}
            </Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              {overview.cancelledCases} {english ? 'cancelled' : 'ca hủy'}
            </Text>
          </View>
        </View>
        {cancellations.length === 0 ? (
          <View style={styles.cleanEmptyRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={Colors.success} />
            <Text style={styles.cleanEmptyText}>
              {english
                ? 'No cancelled cases recorded in this period.'
                : 'Không có ca hủy nào trong khoảng thời gian đã chọn.'}
            </Text>
          </View>
        ) : (
          <View style={styles.cancelGrid}>
            {cancellations.map((item) => {
              const share = percentage(item.count, overview.cancelledCases);
              return (
                <View key={item.code} style={styles.cancelItem}>
                  <View style={styles.cancelTop}>
                    <Text style={styles.cancelLabel} numberOfLines={2}>
                      {cancellationReasonLabel(item.code, english)}
                    </Text>
                    <Text style={styles.cancelCount}>{item.count}</Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.cancelBarFill, { width: `${Math.max(8, Math.round(share))}%` }]} />
                  </View>
                  <Text style={styles.cancelShare}>
                    {share.toFixed(1)}% {english ? 'of cancellations' : 'tổng số ca hủy'}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  kpiCard: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 6,
  },
  kpiCardDesktop: {
    flexBasis: '18%',
  },
  kpiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kpiIconWrap: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '600',
    flex: 1,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiSub: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  reportCard: {
    backgroundColor: Colors.surfaceTint,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  reportTop: {
    gap: Spacing.md,
  },
  reportTopDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportInfo: {
    flex: 1,
    gap: 6,
  },
  reportBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  reportBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primaryDeep,
    letterSpacing: 0.4,
  },
  reportTitle: {
    ...Typography.h3,
    color: Colors.primaryDeep,
  },
  reportDesc: {
    ...Typography.caption,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  reportMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.cardBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metaPillText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  reportActions: {
    gap: Spacing.sm,
  },
  reportActionsDesktop: {
    minWidth: 230,
  },
  mobileHint: {
    fontSize: 11,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  statusNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.successSoft,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusNoticeText: {
    ...Typography.caption,
    color: Colors.success,
    fontWeight: '600',
    flex: 1,
  },
  sectionStack: {
    gap: Spacing.md,
  },
  twoCol: {
    gap: Spacing.md,
  },
  twoColDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  colFlex: {
    flex: 1,
    minWidth: 0,
  },
  card: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  cardSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  countBadge: {
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primaryDeep,
  },
  listStack: {
    gap: 12,
  },
  serviceRow: {
    gap: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  serviceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  serviceNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  serviceIconBox: {
    width: 30,
    height: 30,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceName: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
    flex: 1,
  },
  serviceCount: {
    ...Typography.bodyBold,
    color: Colors.primaryDeep,
    fontVariant: ['tabular-nums'],
  },
  serviceShare: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  progressTrack: {
    height: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
  },
  serviceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  serviceMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  serviceEta: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.teal,
  },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowPressed: {
    opacity: 0.82,
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: {
    backgroundColor: Colors.accent,
  },
  rankText: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.textSecondary,
  },
  rankTextTop: {
    color: Colors.textOnAccent,
  },
  teamMain: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  teamNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  teamName: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
    flexShrink: 1,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  teamMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  teamMetrics: {
    alignItems: 'flex-end',
    gap: 2,
  },
  teamRate: {
    ...Typography.bodyBold,
    color: Colors.primaryDeep,
    fontVariant: ['tabular-nums'],
  },
  teamRating: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.amber,
    fontVariant: ['tabular-nums'],
  },
  emptyText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  cleanEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.successSoft,
    padding: 12,
    borderRadius: Radius.md,
  },
  cleanEmptyText: {
    ...Typography.caption,
    color: Colors.success,
    fontWeight: '600',
  },
  cancelGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  cancelItem: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 220,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    gap: 6,
  },
  cancelTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cancelLabel: {
    ...Typography.caption,
    color: Colors.textPrimary,
    fontWeight: '600',
    flex: 1,
  },
  cancelCount: {
    ...Typography.bodyBold,
    color: Colors.error,
    fontVariant: ['tabular-nums'],
  },
  cancelBarFill: {
    height: '100%',
    borderRadius: Radius.full,
    backgroundColor: Colors.error,
  },
  cancelShare: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
});
