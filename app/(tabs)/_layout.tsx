import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import { useHasAppAccess } from '@/src/features/auth/access';
import { useFunctionNotices } from '@/src/features/communications/useFunctionNotices';
import { managementSections } from '@/src/features/communications/functionNotices';

function TabIcon({
  name,
  focused,
  size,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  size: number;
}) {
  return (
    <View style={[styles.iconPill, focused && styles.iconPillActive]}>
      <Ionicons name={name} color={focused ? Colors.primaryDeep : Colors.textMuted} size={size - 2} />
    </View>
  );
}

export default function TabLayout() {
  const { navigation } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const role = useAuthStore((state) => state.profile?.role ?? 'customer');
  const user = useAuthStore((state) => state.user);
  const hasAccess = useHasAppAccess();
  const notices = useFunctionNotices();
  const counts = notices.data?.counts ?? {};
  const managementCount = managementSections.reduce((sum, section) => sum + (counts[section] ?? 0), 0);
  const { t, language } = useI18n();
  const isCustomer = role === 'customer';
  const english = language === 'en';
  const web = Platform.OS === 'web';

  if (!user || !hasAccess) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primaryDeep,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: [
          styles.bar,
          Shadow.card,
          navigation && { display: 'none' },
          { height: Math.max(68, 48 + 20 * fontScale) + insets.bottom, paddingBottom: insets.bottom },
        ],
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: styles.label,
        tabBarIconStyle: styles.icon,
        tabBarBadgeStyle: { backgroundColor: Colors.notificationBadge, color: Colors.notificationBadgeText },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarItemStyle: web ? { display: 'none' } : undefined,
          ...(web && { tabBarStyle: { display: 'none' } }),
          title: web
            ? t('nav.home')
            : role === 'provider'
              ? english
                ? 'My shift'
                : 'Nhận ca'
              : role === 'admin'
                ? english
                  ? 'Overview'
                  : 'Tổng quan'
                : t('nav.home'),
          tabBarIcon: ({ focused, size }) => (
            <TabIcon
              name={web ? 'home' : role === 'provider' ? 'radio' : role === 'admin' ? 'grid' : 'home'}
              focused={focused}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="overview"
        options={{
          href: web && !isCustomer ? undefined : null,
          title:
            role === 'provider' ? (english ? 'My shift' : 'Nhận ca') : english ? 'Overview' : 'Tổng quan',
          tabBarIcon: ({ focused, size }) => (
            <TabIcon name={role === 'provider' ? 'radio' : 'grid'} focused={focused} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="request"
        options={{
          href: isCustomer ? undefined : null,
          title: t('nav.request'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="shield" focused={focused} size={size} />,
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          tabBarBadge:
            role !== 'admin' && counts.cases ? (counts.cases > 99 ? '99+' : counts.cases) : undefined,
          title:
            role === 'provider'
              ? english
                ? 'My jobs'
                : 'Ca của tôi'
              : role === 'admin'
                ? english
                  ? 'All cases'
                  : 'Toàn bộ ca'
                : t('nav.activity'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="time" focused={focused} size={size} />,
        }}
      />
      <Tabs.Screen
        name="operations"
        options={{
          tabBarBadge: counts.dispatch ? (counts.dispatch > 99 ? '99+' : counts.dispatch) : undefined,
          href: role === 'admin' ? undefined : null,
          title: english ? 'Dispatch' : 'Điều phối',
          tabBarIcon: ({ focused, size }) => <TabIcon name="radio" focused={focused} size={size} />,
        }}
      />
      <Tabs.Screen
        name="management"
        options={{
          href: role === 'admin' ? undefined : null,
          title: english ? 'Management' : 'Quản lý',
          tabBarBadge: managementCount ? (managementCount > 99 ? '99+' : managementCount) : undefined,
          tabBarIcon: ({ focused, size }) => <TabIcon name="apps" focused={focused} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('nav.profile'),
          tabBarIcon: ({ focused, size }) => <TabIcon name="person" focused={focused} size={size} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: Colors.cardBg,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: Spacing.xs,
  },
  label: { ...Typography.nav, marginBottom: Spacing.xs },
  icon: { marginTop: 2 },
  iconPill: {
    width: 48,
    height: 30,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: Colors.primarySoft,
  },
});
