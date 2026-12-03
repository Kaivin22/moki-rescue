import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import type { RequestCardData } from '@/src/types/rescue';
import { useI18n } from '@/src/i18n';
import { statusLabel, statusColor, statusSoftColor } from '../status';

export function RequestSummaryCard({
  request,
  onPress,
  compact = false,
  onMore,
}: {
  request: RequestCardData;
  onPress: () => void;
  compact?: boolean;
  onMore?: () => void;
}) {
  const language = useI18n((state) => state.language);
  const toneColor = statusColor(request.status);
  const toneBg = statusSoftColor(request.status);
  return (
    <View style={[styles.card, Shadow.card, compact && styles.compact]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          language === 'en' ? `Open ${request.serviceLabel} request` : `Mở yêu cầu ${request.serviceLabel}`
        }
        style={({ pressed }) => [
          {
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            gap: compact ? 10 : Spacing.md,
          },
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: toneBg }, compact && styles.compactIcon]}>
          <Ionicons
            name={request.serviceIcon as keyof typeof Ionicons.glyphMap}
            size={compact ? 20 : 24}
            color={toneColor}
          />
        </View>
        <View style={styles.content}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={compact ? 1 : 2}>
              {request.serviceLabel}
            </Text>
            {request.etaMinutes ? (
              <View style={styles.etaPill}>
                <Ionicons name="time-outline" size={12} color={Colors.primaryDeep} />
                <Text style={styles.etaText}>
                  {language === 'en' ? `~${request.etaMinutes}m` : `~${request.etaMinutes} phút`}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.areaRow}>
            <Ionicons name="location-outline" size={13} color={Colors.textMuted} />
            <Text style={styles.area} numberOfLines={compact ? 1 : 2}>
              {request.pickupAreaLabel}
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: toneBg }]}>
            <View style={[styles.dot, { backgroundColor: toneColor }]} />
            <Text style={[styles.status, { color: toneColor }]} numberOfLines={1}>
              {statusLabel(request.status, language)}
            </Text>
          </View>
        </View>
        {request.attentionRequired ? (
          <View style={styles.attentionBadge}>
            <Ionicons
              name="warning-outline"
              size={18}
              color={Colors.warning}
              accessibilityLabel={
                language === 'en' ? 'Needs operational attention' : 'Cần điều phối kiểm tra'
              }
            />
          </View>
        ) : null}
        {!onMore && <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />}
      </Pressable>
      {onMore && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={language === 'en' ? 'History actions' : 'Thao tác lịch sử'}
          onPress={onMore}
          style={styles.moreButton}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={Colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderCurve: 'continuous',
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pressed: { opacity: 0.8 },
  compact: { padding: 12, gap: 10, borderRadius: Radius.md },
  compactIcon: { width: 40, height: 40 },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  content: { flex: 1, minWidth: 0, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  title: { ...Typography.bodyBold, color: Colors.textPrimary, flexShrink: 1 },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.accentSoft,
  },
  etaText: { ...Typography.label, color: Colors.primaryDeep, fontVariant: ['tabular-nums'] },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  area: { ...Typography.caption, color: Colors.textSecondary, flex: 1 },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
    marginTop: 2,
    maxWidth: '100%',
  },
  dot: { width: 7, height: 7, borderRadius: Radius.full, flexShrink: 0 },
  status: { ...Typography.label, flexShrink: 1 },
  attentionBadge: {
    width: 32,
    height: 32,
    borderRadius: Radius.full,
    backgroundColor: Colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: Radius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
