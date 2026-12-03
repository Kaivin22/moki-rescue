import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, usePathname, useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';

export function ScreenHeader({
  title,
  onBack,
  hideBack = false,
  rightAction,
}: {
  title: string;
  onBack?: () => void;
  hideBack?: boolean;
  rightAction?: ReactNode;
}) {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const language = useI18n((state) => state.language);
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/(tabs)')));
  return (
    <View
      style={[
        styles.header,
        desktop && { paddingHorizontal: 32, minHeight: 80 },
        { paddingTop: insets.top + Spacing.sm },
      ]}
    >
      {!hideBack && (
        <Pressable
          onPress={goBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={language === 'en' ? 'Go back' : 'Quay lại'}
          style={styles.back}
        >
          <Ionicons name="arrow-back" size={24} color={Colors.textPrimary} />
        </Pressable>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        {desktop && !hideBack && (
          <Link
            href={
              (path.startsWith('/operator/team/')
                ? '/operator/teams'
                : path.startsWith('/operator')
                  ? '/management'
                  : path.startsWith('/rescue/')
                    ? '/activity'
                    : path.startsWith('/profile/')
                      ? '/profile'
                      : path.startsWith('/partnership/')
                        ? '/partnership'
                        : '/') as Href
            }
            style={{ ...Typography.caption, color: Colors.primary }}
          >
            {language === 'en'
              ? 'Workspace'
              : path.startsWith('/operator')
                ? 'Quản lý'
                : path.startsWith('/rescue')
                  ? 'Ca của tôi'
                  : path.startsWith('/profile')
                    ? 'Tài khoản'
                    : 'Trang chủ'}{' '}
            / {title}
          </Link>
        )}
        <Text style={[styles.title, { flex: 0 }, desktop && { textAlign: 'left' }]} numberOfLines={2}>
          {title}
        </Text>
      </View>
      {rightAction ?? (!desktop && !hideBack ? <View style={styles.spacer} /> : null)}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.cardBg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { width: 44 },
  title: { ...Typography.h3, color: Colors.textPrimary, flex: 1, textAlign: 'center' },
});
