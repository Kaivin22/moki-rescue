import { NavigationCard, type NavigationTone } from '@/src/components/atoms/NavigationCard';
import { appDialog } from '@/src/components/atoms/ConfirmDialog';
import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useAuthStore } from '@/src/stores/authStore';
import { getAppVersionLabel } from '@/src/utils/appInfo';
import { unregisterPushNotifications } from '@/src/features/notifications/pushNotifications';
import { stopAllProviderBackgroundTracking } from '@/src/features/rescue/services/backgroundLocation';
import { roleLabel } from '@/src/features/auth/roles';
import { useCopy, useI18n } from '@/src/i18n';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';
import { contactPhone } from '@/src/features/auth/accountAuth';

const COPY = {
  vi: {
    hidden: 'Không hiển thị',
    title: 'Tài khoản',
    user: 'Người dùng',
    loadingRole: 'Đang tải vai trò…',
    accountId: 'Mã tài khoản',
    account: 'Tài khoản',
    edit: 'Chỉnh sửa hồ sơ',
    editSub: 'Tên hiển thị và số điện thoại liên hệ',
    security: 'Bảo mật tài khoản',
    securitySub: 'Email và trạng thái phiên đăng nhập',
    changePassword: 'Đổi mật khẩu',
    changePasswordSub: 'Cập nhật mật khẩu đăng nhập tài khoản',
    settings: 'Cài đặt',
    settingsSub: 'Ngôn ngữ, vị trí và dữ liệu',
    support: 'Trợ giúp và minh bạch',
    help: 'Trung tâm trợ giúp',
    helpSub: 'An toàn và xử lý vấn đề trong ca',
    privacy: 'Chính sách quyền riêng tư',
    terms: 'Điều khoản sử dụng',
    logout: 'Đăng xuất',
    logoutError: 'Chưa xác nhận được việc thu hồi phiên trên máy chủ. Vui lòng đăng nhập lại để thử lại.',
  },
  en: {
    hidden: 'Not displayed',
    title: 'Account',
    user: 'User',
    loadingRole: 'Loading role…',
    accountId: 'Account ID',
    account: 'Account',
    edit: 'Edit profile',
    editSub: 'Display name and contact phone',
    security: 'Account security',
    securitySub: 'Email and current session status',
    changePassword: 'Change password',
    changePasswordSub: 'Update your account password',
    settings: 'Settings',
    settingsSub: 'Language, location, and data',
    support: 'Help and transparency',
    help: 'Help center',
    helpSub: 'Safety and resolving issues during a request',
    privacy: 'Privacy policy',
    terms: 'Terms of use',
    logout: 'Sign out',
    logoutError: 'Server session revocation could not be confirmed. Sign in again to retry.',
  },
} as const;

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  danger = false,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
  danger?: boolean;
  tone?: NavigationTone;
}) {
  return (
    <NavigationCard
      title={title}
      description={subtitle}
      icon={icon}
      onPress={onPress}
      variant="grouped"
      danger={danger}
      tone={tone}
    />
  );
}

export default function ProfileScreen() {
  const { desktop, navigation } = useResponsiveLayout();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile, signOut } = useAuthStore();
  const c = useCopy(COPY);
  const language = useI18n((state) => state.language);
  const phone = contactPhone(user);
  const maskedPhone = phone ? `${phone.slice(0, 4)}••••${phone.slice(-3)}` : c.hidden;
  const logout = async () => {
    await Promise.allSettled([unregisterPushNotifications(), stopAllProviderBackgroundTracking()]);
    try {
      await signOut();
      router.replace('/(auth)/login');
    } catch {
      appDialog.alert(c.logout, c.logoutError);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { width: '100%', maxWidth: PageWidths.standard, alignSelf: 'center', padding: 32 },
          { paddingBottom: 90 + insets.bottom },
        ]}
      >
        <Text style={styles.title}>{c.title}</Text>

        <View style={[styles.identity, Shadow.elevated]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitial}>
              {(profile?.display_name ?? c.user).slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name}>{profile?.display_name ?? c.user}</Text>
            <View style={styles.rolePill}>
              <Text style={styles.role}>{profile ? roleLabel(profile.role, language) : c.loadingRole}</Text>
            </View>
            <Text style={styles.phone}>{maskedPhone}</Text>
            <Text style={styles.accountId} numberOfLines={1}>
              {c.accountId}: {profile?.id ?? '…'}
            </Text>
          </View>
        </View>

        {!navigation && profile?.role !== 'customer' ? (
          <View style={styles.card}>
            <MenuRow
              icon={profile?.role === 'admin' ? 'settings-outline' : 'radio-outline'}
              title={
                profile?.role === 'admin'
                  ? language === 'en'
                    ? 'Manage partner network'
                    : 'Quản lý mạng lưới'
                  : language === 'en'
                    ? 'My rescue shift'
                    : 'Trạm nhận ca của tôi'
              }
              subtitle={
                profile?.role === 'admin'
                  ? language === 'en'
                    ? 'Teams, verification and access'
                    : 'Đội, xác minh và phân quyền'
                  : language === 'en'
                    ? 'Availability and assigned jobs'
                    : 'Trạng thái sẵn sàng và ca được giao'
              }
              onPress={() =>
                router.push(
                  profile?.role === 'admin'
                    ? '/operator'
                    : Platform.OS === 'web'
                      ? '/(tabs)/overview'
                      : '/(tabs)',
                )
              }
            />
          </View>
        ) : null}
        <View style={{ flexDirection: desktop ? 'row' : 'column', gap: 24 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
            <Text style={styles.section}>{c.account}</Text>
            <View style={[styles.card, Shadow.card]}>
              <MenuRow
                icon="storefront-outline"
                tone="teal"
                title={language === 'en' ? 'Shop partnership' : 'Hợp tác cửa hàng'}
                subtitle={
                  language === 'en'
                    ? 'Applications, representation and invitations'
                    : 'Đăng ký, đại diện và lời mời tham gia'
                }
                onPress={() => router.push('/partnership' as Href)}
              />
              <MenuRow
                icon="person-outline"
                tone="primary"
                title={c.edit}
                subtitle={c.editSub}
                onPress={() => router.push('/profile/edit')}
              />
              <MenuRow
                icon="shield-checkmark-outline"
                tone="success"
                title={c.security}
                subtitle={c.securitySub}
                onPress={() => router.push('/profile/security')}
              />
              <MenuRow
                icon="key-outline"
                tone="warning"
                title={c.changePassword}
                subtitle={c.changePasswordSub}
                onPress={() => router.push('/profile/change-password')}
              />
              <MenuRow
                icon="settings-outline"
                tone="indigo"
                title={c.settings}
                subtitle={c.settingsSub}
                onPress={() => router.push('/profile/settings')}
              />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
            <Text style={styles.section}>{c.support}</Text>
            {!navigation && (
              <View style={[styles.card, Shadow.card]}>
                <NotificationEntry />
              </View>
            )}
            <View style={[styles.card, Shadow.card]}>
              <MenuRow
                icon="star-outline"
                tone="warning"
                title={language === 'en' ? 'Customer reviews' : 'Đánh giá từ khách hàng'}
                onPress={() => router.push('/reviews')}
              />
            </View>
            <View style={[styles.card, Shadow.card]}>
              <MenuRow
                icon="help-buoy-outline"
                tone="teal"
                title={c.help}
                subtitle={c.helpSub}
                onPress={() => router.push('/help')}
              />
              <MenuRow
                icon="shield-checkmark-outline"
                tone="primary"
                title={c.privacy}
                onPress={() => router.push('/legal/privacy')}
              />
              <MenuRow
                icon="document-text-outline"
                tone="indigo"
                title={c.terms}
                onPress={() => router.push('/legal/terms')}
              />
            </View>

            <View style={[styles.card, Shadow.card]}>
              <MenuRow icon="log-out-outline" title={c.logout} onPress={() => void logout()} danger />
            </View>
          </View>
        </View>
        <Text style={styles.version}>{getAppVersionLabel()}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md },
  title: { ...Typography.h1, color: Colors.textPrimary },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.primaryDeep,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: Radius.xl,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarInitial: { ...Typography.h1, color: Colors.primaryDeep },
  name: { ...Typography.h2, color: Colors.white },
  rolePill: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.heroGlass,
    borderWidth: 1,
    borderColor: Colors.heroBorder,
  },
  role: { ...Typography.label, color: Colors.accent },
  phone: { ...Typography.caption, color: Colors.heroSubtext, marginTop: 6 },
  accountId: { ...Typography.caption, color: Colors.heroSubtext, marginTop: 2 },
  section: { ...Typography.label, color: Colors.textSecondary, marginTop: Spacing.sm },
  card: {
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  row: {
    minHeight: 68,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  pressed: { backgroundColor: Colors.surface },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sky,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  rowSubtitle: { ...Typography.caption, color: Colors.textMuted },
  dangerIcon: { backgroundColor: Colors.errorSoft },
  dangerText: { color: Colors.error },
  version: { ...Typography.caption, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.md },
  flex: { flex: 1 },
});
