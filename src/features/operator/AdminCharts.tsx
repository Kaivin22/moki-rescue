import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import type { OperatorStatistics } from '@/src/types/rescue';
import { StatusChart } from './StatusChart';
import { statusSlices } from './statisticsCharts';

export function AdminCharts({ data, english }: { data: OperatorStatistics; english: boolean }) {
  const { desktop } = useResponsiveLayout();
  const [hovered, setHovered] = useState<string | null>(null);
  const max = Math.max(1, ...data.daily.map((day) => day.count));
  const total = data.daily.reduce((sum, day) => sum + day.count, 0);
  const totalCompleted = data.daily.reduce((sum, day) => sum + (day.completed ?? 0), 0);
  const totalCancelled = data.daily.reduce((sum, day) => sum + (day.cancelled ?? 0), 0);
  const slices = statusSlices(data, english);
  const formatDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  const formatBucket = (date: string) =>
    data.granularity === 'month' ? `T${date.slice(5, 7)}` : formatDate(date);
  const today = data.daily.at(-1)?.count ?? 0;
  const yesterday = data.daily.at(-2)?.count ?? 0;
  const change = today - yesterday;
  const activeDay = hovered ? data.daily.find((day) => day.date === hovered) : null;

  return (
    <View style={[styles.row, desktop && styles.rowDesktop]}>
      <View style={[styles.card, Shadow.card, desktop && styles.flexCard]}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderText}>
            <Text style={styles.title}>
              {english ? 'Request volume & outcomes' : 'Lưu lượng yêu cầu & kết quả xử lý'}
            </Text>
            <Text style={styles.caption}>
              {formatDate(data.fromDate)}/{data.fromDate.slice(0, 4)} – {formatDate(data.toDate)}/
              {data.toDate.slice(0, 4)} · {english ? 'Vietnam time (UTC+7)' : 'Giờ Việt Nam (UTC+7)'}
            </Text>
          </View>
          {!data.period || data.period === 'week' ? (
            <View
              style={[
                styles.deltaBadge,
                { backgroundColor: change >= 0 ? Colors.successSoft : Colors.warningSoft },
              ]}
            >
              <Text style={[styles.deltaText, { color: change >= 0 ? Colors.success : Colors.warning }]}>
                {change > 0 ? `+${change}` : String(change)} {english ? 'vs. yesterday' : 'so với hôm qua'}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.total}>
            {total} <Text style={styles.totalUnit}>{english ? 'requests' : 'yêu cầu'}</Text>
          </Text>
          <View style={styles.inlineLegend}>
            <View style={styles.legendChip}>
              <View style={[styles.legendDot, { backgroundColor: Colors.success }]} />
              <Text style={styles.legendText}>
                {english ? 'Done' : 'Hoàn thành'}: {totalCompleted}
              </Text>
            </View>
            <View style={styles.legendChip}>
              <View style={[styles.legendDot, { backgroundColor: Colors.skyBlue }]} />
              <Text style={styles.legendText}>
                {english ? 'Other / Cancelled' : 'Khác / Hủy'}: {Math.max(0, total - totalCompleted)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.inspectBar}>
          <Text accessibilityLiveRegion="polite" style={styles.inspectText}>
            {activeDay
              ? `${data.granularity === 'month' ? `${activeDay.date.slice(5, 7)}/${activeDay.date.slice(0, 4)}` : formatDate(activeDay.date)}: ${activeDay.count} ${english ? 'total' : 'tổng'} · ${activeDay.completed ?? 0} ${english ? 'completed' : 'hoàn thành'} · ${activeDay.cancelled ?? 0} ${english ? 'cancelled' : 'đã hủy'}`
              : english
                ? 'Hover or tap any column to inspect completed vs. cancelled cases.'
                : 'Rê chuột hoặc chạm vào cột để xem chi tiết hoàn thành và hủy.'}
          </Text>
        </View>

        <View style={styles.plot}>
          <View style={styles.axis}>
            <Text style={styles.tick}>{max}</Text>
            <Text style={styles.tick}>{Math.round(max / 2)}</Text>
            <Text style={styles.tick}>0</Text>
          </View>
          <ScrollView
            horizontal
            contentContainerStyle={desktop ? { flexGrow: 1 } : undefined}
            showsHorizontalScrollIndicator={data.daily.length > (desktop ? 31 : 12)}
            style={styles.chartScroll}
          >
            <View
              style={[
                styles.bars,
                {
                  width:
                    data.daily.length > (desktop ? 31 : 12) ? data.daily.length * 44 : desktop ? '100%' : 280,
                },
              ]}
            >
              {data.daily.map((day) => {
                const totalHeight = day.count > 0 ? Math.max(8, (day.count / max) * 124) : 4;
                const completedCount = day.completed ?? 0;
                const completedHeight =
                  day.count > 0 ? Math.round((completedCount / day.count) * totalHeight) : 0;
                const isHighlighted = hovered === day.date || day.date === data.toDate;
                return (
                  <Pressable
                    key={day.date}
                    style={styles.column}
                    accessibilityRole="button"
                    onHoverIn={() => setHovered(day.date)}
                    onHoverOut={() => setHovered(null)}
                    onFocus={() => setHovered(day.date)}
                    onBlur={() => setHovered(null)}
                    onPress={() => setHovered(hovered === day.date ? null : day.date)}
                    accessibilityLabel={`${data.granularity === 'month' ? day.date.slice(0, 7) : day.date}: ${day.count}`}
                  >
                    <View style={styles.track}>
                      <Text style={[styles.tick, isHighlighted && styles.tickActive]}>{day.count}</Text>
                      <View
                        style={[
                          styles.barShell,
                          {
                            height: totalHeight,
                            backgroundColor:
                              day.count === 0
                                ? Colors.surface
                                : isHighlighted
                                  ? Colors.primaryDeep
                                  : Colors.skyBlue,
                          },
                        ]}
                      >
                        {completedHeight > 0 ? (
                          <View style={[styles.barCompleted, { height: completedHeight }]} />
                        ) : null}
                      </View>
                    </View>
                    <Text style={[styles.date, isHighlighted && styles.dateActive]}>
                      {desktop && data.daily.length > 12 ? day.date.slice(8, 10) : formatBucket(day.date)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
        <Text style={styles.footnote}>
          {english
            ? `Counted by request creation date · ${totalCancelled} cancelled in period.`
            : `Đếm theo ngày tạo yêu cầu · ${totalCancelled} ca hủy trong kỳ.`}
        </Text>
      </View>

      <View style={[styles.card, Shadow.card, desktop && styles.donutCard]}>
        <Text style={styles.title}>{english ? 'Case status distribution' : 'Tỷ lệ trạng thái ca'}</Text>
        <Text style={styles.caption}>
          {english
            ? 'Current status of requests created in the selected period.'
            : 'Trạng thái hiện tại của các yêu cầu được tạo trong kỳ đã chọn.'}
        </Text>
        <StatusChart slices={slices} english={english} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: Spacing.md, alignItems: 'stretch' },
  rowDesktop: { flexDirection: 'row' },
  flexCard: { flex: 1.35, minWidth: 0 },
  donutCard: { flex: 1, minWidth: 0 },
  card: {
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  cardHeaderText: { flex: 1, minWidth: 180, gap: 2 },
  title: { ...Typography.h3, color: Colors.textPrimary },
  caption: { ...Typography.caption, color: Colors.textSecondary },
  deltaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  deltaText: { fontSize: 12, fontWeight: '700' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  total: { ...Typography.h1, color: Colors.primaryDeep, fontVariant: ['tabular-nums'] },
  totalUnit: { ...Typography.body, color: Colors.textSecondary, fontWeight: '500' },
  inlineLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  legendChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { ...Typography.caption, color: Colors.textSecondary },
  inspectBar: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  inspectText: { ...Typography.caption, color: Colors.textPrimary },
  plot: { height: 190, flexDirection: 'row', gap: 6, marginTop: 4 },
  axis: { width: 28, paddingTop: 18, paddingBottom: 24, justifyContent: 'space-between' },
  bars: { flexDirection: 'row', gap: 5 },
  chartScroll: { flex: 1 },
  column: { flex: 1, minWidth: 0 },
  track: {
    height: 160,
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 5,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  barShell: {
    width: '76%',
    maxWidth: 34,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barCompleted: {
    width: '100%',
    backgroundColor: Colors.success,
  },
  tick: { fontSize: 11, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  tickActive: { color: Colors.primaryDeep, fontWeight: '700' },
  date: { fontSize: 10, textAlign: 'center', color: Colors.textSecondary, paddingTop: 6 },
  dateActive: { color: Colors.primaryDeep, fontWeight: '700' },
  footnote: { ...Typography.caption, color: Colors.textMuted },
});
