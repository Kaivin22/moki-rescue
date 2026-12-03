import { useQuery } from '@tanstack/react-query';
import { communicationApi } from '@/src/features/communications/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, usePathname, type Href } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';
import { Colors } from '@/src/constants/colors';
import { Radius, Typography } from '@/src/constants/spacing';
import { useAuthStore } from '@/src/stores/authStore';
import { useHasAppAccess } from '@/src/features/auth/access';
import { useI18n } from '@/src/i18n';
import { useFunctionNotices } from '@/src/features/communications/useFunctionNotices';
import { managementSections } from '@/src/features/communications/functionNotices';
import { NotificationBadge } from '@/src/components/atoms/NotificationBadge';
import { BrandLogo } from '@/src/components/atoms/BrandLogo';
import { useResponsiveLayout } from './useResponsiveLayout';

export function WebWorkspace({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'web') return children;
  return (
    <View style={s.workspace}>
      <WebSidebar />
      <View style={s.main}>{children}</View>
    </View>
  );
}

function WebSidebar() {
  const { tablet, navigation } = useResponsiveLayout();
  const profile = useAuthStore((s) => s.profile);
  const access = useHasAppAccess();
  const path = usePathname();
  const en = useI18n((s) => s.language === 'en');
  const notices = useFunctionNotices();
  const userId = useAuthStore((s) => s.user?.id);
  const showSidebar = navigation && access && path !== '/';
  const unread = useQuery({
    queryKey: ['communication', userId, 'unread'],
    queryFn: communicationApi.unread,
    enabled: !!userId && showSidebar,
    refetchInterval: showSidebar ? 15000 : false,
  });
  const counts = notices.data?.counts ?? {};
  const excluded =
    /^\/(?:login|register|forgot-password|reset-password|complete-profile|onboarding|auth-callback|test-login|sms-login)(?:\/|$)/.test(
      path,
    );
  if (!showSidebar || !profile || excluded) return null;
  const admin = profile.role === 'admin';
  const provider = profile.role === 'provider';
  const links: {
    path: string;
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    count?: number;
    active: boolean;
  }[] = [
    {
      path: '/',
      title: en ? 'Home' : 'Trang chủ',
      icon: 'home-outline',
      active: false,
    },
    ...(admin || provider
      ? [
          {
            path: '/overview',
            title: admin ? (en ? 'Overview' : 'Tổng quan') : en ? 'My shift' : 'Nhận ca',
            icon: admin ? ('grid-outline' as const) : ('radio-outline' as const),
            active: path === '/overview',
          },
        ]
      : []),
    ...(!admin && !provider
      ? [
          {
            path: '/request',
            title: en ? 'Request rescue' : 'Gọi cứu hộ',
            icon: 'shield-checkmark-outline' as const,
            active: path === '/request',
          },
        ]
      : []),
    {
      path: '/activity',
      title: en ? 'Cases' : admin ? 'Toàn bộ ca' : 'Ca của tôi',
      icon: 'time-outline',
      count: counts.cases,
      active: path === '/activity' || path.startsWith('/rescue'),
    },
    ...(admin
      ? [
          {
            path: '/operations',
            title: en ? 'Dispatch' : 'Điều phối',
            icon: 'radio-outline' as const,
            count: counts.dispatch,
            active: path === '/operations',
          },
          {
            path: '/management',
            title: en ? 'Management' : 'Quản lý',
            icon: 'apps-outline' as const,
            count: managementSections.reduce((sum, key) => sum + (counts[key] ?? 0), 0),
            active: path === '/management' || path.startsWith('/operator'),
          },
        ]
      : [
          {
            path: '/partner-shops',
            title: en ? 'Partner shops' : 'Cửa hàng hợp tác',
            icon: 'storefront-outline' as const,
            active: path === '/partner-shops',
          },
        ]),
    {
      path: '/notifications',
      count: unread.data?.count,
      title: en ? 'Notifications' : 'Thông báo',
      icon: 'notifications-outline',
      active: path.startsWith('/notifications'),
    },
    {
      path: '/profile',
      title: en ? 'Account' : 'Tài khoản',
      icon: 'person-outline',
      active: path.startsWith('/profile'),
    },
    {
      path: '/help',
      title: en ? 'Help' : 'Trợ giúp',
      icon: 'help-circle-outline',
      active: path.startsWith('/help') || path.startsWith('/support'),
    },
  ];
  return (
    <View style={[s.sidebar, tablet && { width: 84, padding: 10 }]}>
      <Link href="/" asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={en ? 'Moki Rescue home' : 'Trang chủ Moki Rescue'}
          style={StyleSheet.flatten([s.brand, tablet && { justifyContent: 'center' }])}
        >
          <BrandLogo size={42} />
          {!tablet && (
            <View style={s.brandMeta}>
              <Text style={s.brandName}>Moki Rescue</Text>
              <View style={s.roleChip}>
                <Text style={s.roleChipText}>
                  {en
                    ? admin
                      ? 'Operations'
                      : provider
                        ? 'Provider'
                        : 'Customer'
                    : admin
                      ? 'Quản trị vận hành'
                      : provider
                        ? 'Cứu hộ viên'
                        : 'Khách hàng'}
                </Text>
              </View>
            </View>
          )}
        </Pressable>
      </Link>
      <ScrollView contentContainerStyle={s.links} showsVerticalScrollIndicator={false}>
        {links.map((link) => (
          <Link key={link.path} href={link.path as Href} asChild>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={link.title}
              accessibilityState={{ selected: link.active }}
              style={StyleSheet.flatten([
                s.link,
                tablet && { justifyContent: 'center', paddingHorizontal: 0, gap: 0 },
                link.active && s.highlight,
              ])}
            >
              {link.active && !tablet ? <View style={s.activeIndicator} /> : null}
              <Ionicons
                name={link.icon}
                size={20}
                color={link.active ? Colors.primaryDeep : Colors.textSecondary}
              />
              {!tablet && <Text style={[s.linkText, link.active && s.selected]}>{link.title}</Text>}
              <View style={tablet ? { position: 'absolute', top: 2, right: 2 } : undefined}>
                <NotificationBadge count={link.count ?? 0} />
              </View>
            </Pressable>
          </Link>
        ))}
      </ScrollView>
      <View style={[s.identity, tablet && { justifyContent: 'center', padding: 8 }]}>
        <View style={s.avatarBadge}>
          <Text style={s.avatarText}>{(profile.display_name || 'M').slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={[s.identityText, tablet && { display: 'none' }]}>
          <Text numberOfLines={1} style={s.name}>
            {profile.display_name}
          </Text>
          <Text style={s.role}>{admin ? 'Quản trị viên' : provider ? 'Cứu hộ viên' : 'Khách hàng'}</Text>
        </View>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  workspace: { flex: 1, flexDirection: 'row', minHeight: 0 },
  sidebar: {
    width: 260,
    backgroundColor: Colors.cardBg,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
    padding: 18,
    gap: 14,
  },
  brand: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    minHeight: 52,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  brandMeta: { flex: 1, minWidth: 0, gap: 4 },
  brandName: { ...Typography.h3, color: Colors.primaryDeep },
  roleChip: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  roleChipText: { ...Typography.label, color: Colors.primaryDeep },
  role: { ...Typography.caption, color: Colors.textSecondary },
  links: { gap: 4, paddingVertical: 4 },
  link: {
    position: 'relative',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: Radius.md,
  },
  highlight: { backgroundColor: Colors.primarySoft },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDeep,
  },
  linkText: { ...Typography.body, color: Colors.textSecondary, flex: 1 },
  selected: { color: Colors.primaryDeep, ...Typography.bodyBold },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
  },
  avatarBadge: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: { ...Typography.bodyBold, color: Colors.white },
  identityText: { flex: 1, minWidth: 0 },
  name: { ...Typography.bodyBold, color: Colors.textPrimary },
  main: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: Colors.background },
});
