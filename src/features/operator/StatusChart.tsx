import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { statusSegments, type statusSlices } from './statisticsCharts';

export interface StatusChartProps {
  slices: ReturnType<typeof statusSlices>;
  english: boolean;
}

export function StatusChart({ slices, english }: StatusChartProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const segments = statusSegments(slices);
  const activeSlice = selected ? slices.find((slice) => slice.key === selected) : null;
  const centerValue = activeSlice ? String(activeSlice.count) : String(total);
  const centerLabel = activeSlice ? activeSlice.label : english ? 'Total cases' : 'Tổng số ca';

  return (
    <View style={styles.wrap}>
      <Svg
        viewBox="0 0 200 200"
        height={210}
        width="100%"
        accessibilityLabel={english ? 'Case status distribution' : 'Phân bố trạng thái ca'}
      >
        {!total && <Circle cx={100} cy={100} r={80} fill={Colors.surface} />}
        {segments.map((slice) => {
          const props = {
            fill: slice.color,
            opacity: selected && selected !== slice.key ? 0.35 : 1,
            onPress: () => setSelected(selected === slice.key ? null : slice.key),
          };
          return slice.count === total ? (
            <Circle key={slice.key} cx={100} cy={100} r={80} {...props} />
          ) : (
            <Path key={slice.key} d={slice.path} stroke={Colors.cardBg} strokeWidth={2.5} {...props} />
          );
        })}
        <Circle cx={100} cy={100} r={49} fill={Colors.cardBg} />
        <SvgText x={100} y={98} textAnchor="middle" fontSize={26} fontWeight="800" fill={Colors.primaryDeep}>
          {centerValue}
        </SvgText>
        <SvgText
          x={100}
          y={116}
          textAnchor="middle"
          fontSize={10}
          fontWeight="600"
          fill={Colors.textSecondary}
        >
          {centerLabel.length > 18 ? `${centerLabel.slice(0, 17)}…` : centerLabel}
        </SvgText>
      </Svg>
      <View style={styles.legendList}>
        {slices.map((slice) => {
          const share = total ? ((slice.count / total) * 100).toFixed(1) : '0.0';
          const isSelected = selected === slice.key;
          return (
            <Pressable
              key={slice.key}
              accessibilityRole="button"
              accessibilityLabel={`${slice.label}: ${slice.count}`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => setSelected(isSelected ? null : slice.key)}
              style={[styles.legendRow, isSelected && styles.legendRowSelected]}
            >
              <View style={[styles.dot, { backgroundColor: slice.color }]} />
              <Text style={styles.label} numberOfLines={1}>
                {slice.label}
              </Text>
              <Text style={styles.count}>{slice.count}</Text>
              <Text style={styles.share}>{share}%</Text>
            </Pressable>
          );
        })}
      </View>
      {!total && (
        <Text style={styles.empty}>
          {english ? 'No requests in this period.' : 'Chưa có yêu cầu trong khoảng thời gian này.'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.md },
  legendList: { gap: 6 },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  legendRowSelected: {
    backgroundColor: Colors.surfaceTint,
    borderColor: Colors.primary,
  },
  dot: { width: 11, height: 11, borderRadius: 6 },
  label: { ...Typography.caption, color: Colors.textPrimary, flex: 1 },
  count: { ...Typography.bodyBold, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  share: {
    ...Typography.caption,
    color: Colors.textSecondary,
    minWidth: 44,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  empty: { ...Typography.caption, color: Colors.textSecondary },
});
