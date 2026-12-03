import { Redirect, Stack, usePathname } from 'expo-router';
import { View } from 'react-native';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { Colors } from '@/src/constants/colors';
import { useAuthStore } from '@/src/stores/authStore';
import { useHasAppAccess } from '@/src/features/auth/access';
import { useCopy } from '@/src/i18n';
const COPY = {
  vi: {
    edit: 'Chỉnh sửa hồ sơ',
    settings: 'Cài đặt',
    security: 'Bảo mật tài khoản',
    changePassword: 'Đổi mật khẩu',
    delete: 'Xóa tài khoản',
    back: 'Quay lại',
  },
  en: {
    edit: 'Edit profile',
    settings: 'Settings',
    security: 'Account security',
    changePassword: 'Change password',
    delete: 'Delete account',
    back: 'Go back',
  },
} as const;

export default function ProfileLayout() {
  const path = usePathname();
  const user = useAuthStore((state) => state.user);
  const hasAccess = useHasAppAccess();
  const c = useCopy(COPY);
  if (!user || !hasAccess) return <Redirect href="/(auth)/login" />;
  const title = path.endsWith('/edit')
    ? c.edit
    : path.endsWith('/change-password')
      ? c.changePassword
      : path.endsWith('/security')
        ? c.security
        : path.endsWith('/delete-account')
          ? c.delete
          : c.settings;
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={title} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }} />
    </View>
  );
}
