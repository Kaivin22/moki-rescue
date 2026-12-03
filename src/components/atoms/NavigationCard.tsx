import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { NotificationBadge } from './NotificationBadge';

export type NavigationTone = 'primary' | 'teal' | 'success' | 'warning' | 'indigo' | 'error';

const TONE_MAP: Record<NavigationTone, { bg: string; fg: string }> = {
  primary: { bg: Colors.primarySoft, fg: Colors.primary },
  teal: { bg: Colors.tealSoft, fg: Colors.teal },
  success: { bg: Colors.successSoft, fg: Colors.success },
  warning: { bg: Colors.amberSoft, fg: Colors.amber },
  indigo: { bg: Colors.indigoSoft, fg: Colors.indigo },
  error: { bg: Colors.errorSoft, fg: Colors.error },
};

export function NavigationCard({
  title,
  description,
  icon,
  onPress,
  badgeCount = 0,
  variant = 'default',
  danger = false,
  tone,
}: {
  title: string;
  description?: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  badgeCount?: number;
  variant?: 'default' | 'grouped';
  danger?: boolean;
  tone?: NavigationTone;
}) {
  const resolvedTone = TONE_MAP[tone ?? (danger ? 'error' : 'primary')];
  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        variant === 'default' && Shadow.card,
        variant === 'grouped' && styles.grouped,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badgeCount > 0 ? `${title} (${badgeCount})` : title}
    >
      <View style={[styles.iconWell, { backgroundColor: resolvedTone.bg }]}>
        <Ionicons name={icon} size={22} color={resolvedTone.fg} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, danger && { color: Colors.error }]}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <NotificationBadge count={badgeCount} />
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 68,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderCurve: 'continuous',
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  grouped: {
    minHeight: 60,
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    paddingVertical: 12,
  },
  iconWell: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { backgroundColor: Colors.surfaceMuted },
  title: { ...Typography.bodyBold, color: Colors.textPrimary },
  description: { ...Typography.caption, color: Colors.textSecondary },
});
