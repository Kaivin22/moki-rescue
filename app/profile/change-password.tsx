import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { accountError } from '@/src/features/auth/accountAuth';
import { useCopy, useI18n } from '@/src/i18n';
import { supabase } from '@/src/services/supabase';
import { useAuthStore } from '@/src/stores/authStore';

const COPY = {
  vi: {
    title: 'Đổi mật khẩu',
    subtitle: 'Cập nhật mật khẩu đăng nhập mới cho tài khoản Moki Rescue của bạn.',
    oauthSubtitle:
      'Tài khoản này đang đăng nhập qua Google. Bạn có thể tạo thêm mật khẩu để đăng nhập bằng email.',
    currentLabel: 'Mật khẩu hiện tại',
    currentPlaceholder: 'Nhập mật khẩu đang dùng',
    newLabel: 'Mật khẩu mới',
    newPlaceholder: 'Ít nhất 8 ký tự',
    confirmLabel: 'Xác nhận mật khẩu mới',
    confirmPlaceholder: 'Nhập lại mật khẩu mới',
    submit: 'Cập nhật mật khẩu',
    currentRequired: 'Hãy nhập mật khẩu hiện tại.',
    currentWrong: 'Mật khẩu hiện tại không chính xác.',
    minLength: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
    mismatch: 'Xác nhận mật khẩu mới không trùng khớp.',
    samePassword: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    noEmail: 'Tài khoản này chưa có địa chỉ email để đổi mật khẩu.',
    success: 'Đã đổi mật khẩu thành công.',
    hide: 'Ẩn mật khẩu',
    show: 'Hiện mật khẩu',
  },
  en: {
    title: 'Change password',
    subtitle: 'Set a new password for your Moki Rescue account.',
    oauthSubtitle:
      'This account currently signs in with Google. You can add a password to sign in with email as well.',
    currentLabel: 'Current password',
    currentPlaceholder: 'Enter current password',
    newLabel: 'New password',
    newPlaceholder: 'At least 8 characters',
    confirmLabel: 'Confirm new password',
    confirmPlaceholder: 'Re-enter new password',
    submit: 'Update password',
    currentRequired: 'Enter your current password.',
    currentWrong: 'Current password is incorrect.',
    minLength: 'New password must be at least 8 characters.',
    mismatch: 'Password confirmation does not match.',
    samePassword: 'New password must be different from your current password.',
    noEmail: 'This account does not have an email address for password updates.',
    success: 'Your password has been updated.',
    hide: 'Hide password',
    show: 'Show password',
  },
} as const;

function PasswordInput({
  label,
  value,
  onChangeText,
  placeholder,
  editable,
  autoComplete,
  hideLabel,
  showLabel,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  editable: boolean;
  autoComplete: 'current-password' | 'new-password';
  hideLabel: string;
  showLabel: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <Ionicons name="lock-closed-outline" size={20} color={Colors.textMuted} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.textMuted}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          editable={editable}
          accessibilityLabel={label}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? hideLabel : showLabel}
          onPress={() => setVisible((prev) => !prev)}
          style={styles.eye}
        >
          <Ionicons name={visible ? 'eye-outline' : 'eye-off-outline'} size={20} color={Colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

export default function ChangePasswordScreen() {
  const { desktop } = useResponsiveLayout();
  const user = useAuthStore((state) => state.user);
  const english = useI18n((state) => state.language === 'en');
  const c = useCopy(COPY);

  const providers = Array.isArray(user?.app_metadata?.providers)
    ? (user.app_metadata.providers as string[])
    : [];
  const hasEmailPassword =
    providers.includes('email') ||
    user?.app_metadata?.provider === 'email' ||
    Boolean(user?.identities?.some((identity) => identity.provider === 'email'));

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async () => {
    if (busy) return;
    setError('');
    setSuccess('');

    if (!user?.email) {
      setError(c.noEmail);
      return;
    }
    if (hasEmailPassword && !currentPassword) {
      setError(c.currentRequired);
      return;
    }
    if (newPassword.length < 8) {
      setError(c.minLength);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(c.mismatch);
      return;
    }
    if (hasEmailPassword && currentPassword === newPassword) {
      setError(c.samePassword);
      return;
    }

    setBusy(true);
    try {
      if (hasEmailPassword) {
        const verified = await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });
        if (verified.error) {
          setError(c.currentWrong);
          return;
        }
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(c.success);
    } catch (e) {
      setError(accountError(e, english));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            desktop && { width: '100%', maxWidth: PageWidths.narrow, alignSelf: 'center', padding: 32 },
          ]}
        >
          <View style={styles.hero}>
            <View style={styles.iconBadge}>
              <Ionicons name="key-outline" size={28} color={Colors.primaryDeep} />
            </View>
            <Text style={styles.title}>{c.title}</Text>
            <Text style={styles.subtitle}>{hasEmailPassword ? c.subtitle : c.oauthSubtitle}</Text>
          </View>

          <View style={styles.card}>
            {hasEmailPassword ? (
              <PasswordInput
                label={c.currentLabel}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder={c.currentPlaceholder}
                editable={!busy}
                autoComplete="current-password"
                hideLabel={c.hide}
                showLabel={c.show}
              />
            ) : null}
            <PasswordInput
              label={c.newLabel}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={c.newPlaceholder}
              editable={!busy}
              autoComplete="new-password"
              hideLabel={c.hide}
              showLabel={c.show}
            />
            <PasswordInput
              label={c.confirmLabel}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={c.confirmPlaceholder}
              editable={!busy}
              autoComplete="new-password"
              hideLabel={c.hide}
              showLabel={c.show}
            />
            {error ? (
              <View style={styles.errorBox} accessibilityRole="alert">
                <Ionicons name="alert-circle-outline" size={18} color={Colors.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
            {success ? (
              <View style={styles.successBox} accessibilityLiveRegion="polite">
                <Ionicons name="checkmark-circle-outline" size={18} color={Colors.success} />
                <Text style={styles.successText}>{success}</Text>
              </View>
            ) : null}
            <AppButton title={c.submit} loading={busy} onPress={() => void handleSubmit()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  hero: {
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.xl,
    backgroundColor: Colors.sky,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: Radius.lg,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...Typography.h2, color: Colors.textPrimary },
  subtitle: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
  card: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  fieldGroup: { gap: Spacing.xs },
  label: { ...Typography.label, color: Colors.textPrimary },
  inputRow: {
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceMuted,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  input: {
    ...Typography.body,
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    color: Colors.textPrimary,
    paddingVertical: Spacing.sm,
  },
  eye: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorSoft,
  },
  errorText: { ...Typography.caption, color: Colors.error, flex: 1 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.successSoft,
  },
  successText: { ...Typography.caption, color: Colors.success, flex: 1 },
});
