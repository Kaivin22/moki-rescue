import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { normalizeVietnamesePhone } from '@/src/features/auth/phone';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { rescueKeys } from '@/src/features/rescue/hooks/useRescueQueries';
import { useI18n } from '@/src/i18n';
import { accountsApi, accountsKey, accountRole, accountStatus, type ManagedAccount } from './accountsApi';
import { OperatorPage } from './OperatorPage';

export function AccountEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const en = useI18n((s) => s.language === 'en');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [saved]);
  const account = useQuery({
    queryKey: [...accountsKey, 'detail', id],
    queryFn: () => accountsApi.detail(id),
    enabled: Boolean(id),
    refetchOnWindowFocus: false,
  });
  return (
    <OperatorPage
      title={en ? 'Edit account' : 'Chỉnh sửa tài khoản'}
      fallback="/operator/providers"
      onRefresh={() => void account.refetch()}
      refreshing={account.isRefetching}
    >
      {account.isPending ? (
        <Text style={styles.note}>{en ? 'Loading account…' : 'Đang tải tài khoản…'}</Text>
      ) : null}
      {account.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message(account.error, en)}
        </Text>
      ) : null}
      {saved ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {en ? 'Changes saved.' : 'Đã lưu thay đổi.'}
        </Text>
      ) : null}
      {account.data ? (
        <AccountForm
          key={account.data.version}
          account={account.data}
          reload={() => void account.refetch()}
          onSaved={() => setSaved(true)}
        />
      ) : null}
    </OperatorPage>
  );
}
function message(error: unknown, en: boolean) {
  return error instanceof ApiClientError
    ? error.message
    : en
      ? 'Could not save. Reload before trying again.'
      : 'Chưa thực hiện được. Hãy tải lại trước khi thử lại.';
}
function AccountForm({
  account,
  reload,
  onSaved,
}: {
  account: ManagedAccount;
  reload: () => void;
  onSaved: () => void;
}) {
  const en = useI18n((s) => s.language === 'en');
  const router = useRouter();
  const client = useQueryClient();
  const [name, setName] = useState(account.displayName);
  const [email, setEmail] = useState(account.email ?? '');
  const [phone, setPhone] = useState(account.contactPhone ?? '');
  const [vehicle, setVehicle] = useState(account.vehicleLabel ?? '');
  const [active, setActive] = useState(account.accountActive);
  const [locale, setLocale] = useState(account.locale);
  const [validation, setValidation] = useState('');
  const [confirmation, setConfirmation] = useState<'delete' | 'active' | 'rejected' | null>(null);
  const invalidate = () => client.invalidateQueries({ queryKey: rescueKeys.all });
  const save = useMutation({
    mutationFn: () =>
      accountsApi.edit(account.userId, {
        displayName: name.trim(),
        email: email.trim(),
        contactPhone: phone.trim() ? (normalizeVietnamesePhone(phone) ?? phone.trim()) : '',
        locale,
        accountActive: active,
        vehicleLabel: vehicle.trim(),
        version: account.version,
      }),
    onSuccess: async () => {
      onSaved();
      await invalidate();
      reload();
    },
  });
  const action = useMutation({
    mutationFn: (decision: 'delete' | 'active' | 'rejected') =>
      decision === 'delete'
        ? accountsApi.delete(account.userId, account.version)
        : rescueApi.reviewProvider(account.userId, decision),
    onSuccess: async (_, decision) => {
      await invalidate();
      if (decision === 'delete') router.replace('/operator/providers');
      else {
        setConfirmation(null);
        reload();
      }
    },
  });
  const busy = save.isPending || action.isPending;
  const locked = busy || confirmation !== null;
  const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleString(en ? 'en-GB' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—';
  return (
    <View style={styles.form}>
      <View style={styles.summary}>
        <Text style={styles.heading}>
          {en ? 'Role: ' : 'Quyền: '}
          {accountRole(account.role, en)}
        </Text>
        <Text style={styles.note}>
          {accountStatus(account.status, en)}
          {!account.accountActive ? (en ? ' · Locked' : ' · Bị khóa') : ''}
        </Text>
        {account.teamName ? (
          <Text style={styles.note}>
            {en ? 'Shop' : 'Cửa hàng'}: {account.teamName}
          </Text>
        ) : null}
        <Text selectable style={styles.note}>
          {en ? 'Account ID' : 'Mã tài khoản'}: {account.userId}
        </Text>
        <Text style={styles.note}>
          {en ? 'Registered' : 'Đăng ký'}: {formatDate(account.createdAt)}
        </Text>
        <Text style={styles.note}>
          {en ? 'Last sign-in' : 'Đăng nhập gần nhất'}: {formatDate(account.lastSignInAt)}
        </Text>
      </View>
      <AppInput
        label={en ? 'Full name' : 'Họ và tên'}
        value={name}
        onChangeText={setName}
        editable={!locked}
        maxLength={80}
      />
      <AppInput
        label={en ? 'Sign-in email' : 'Email đăng nhập'}
        value={email}
        onChangeText={setEmail}
        editable={!locked}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        maxLength={254}
      />
      <AppInput
        label={en ? 'Contact phone' : 'Số điện thoại liên hệ'}
        value={phone}
        onChangeText={setPhone}
        editable={!locked}
        keyboardType="phone-pad"
        maxLength={16}
      />
      {account.role === 'provider' && account.teamId ? (
        <AppInput
          label={en ? 'Rescue vehicle' : 'Phương tiện cứu hộ'}
          value={vehicle}
          onChangeText={setVehicle}
          editable={!locked}
          maxLength={80}
        />
      ) : null}
      <View style={styles.setting}>
        <Text style={styles.label}>{en ? 'Account enabled' : 'Cho phép sử dụng tài khoản'}</Text>
        <Switch
          accessibilityLabel={en ? 'Account enabled' : 'Cho phép sử dụng tài khoản'}
          value={active}
          onValueChange={setActive}
          disabled={locked || account.role === 'admin'}
          trackColor={{ true: Colors.primary }}
        />
      </View>
      <View style={styles.setting}>
        <Text style={styles.label}>{en ? 'English language' : 'Sử dụng tiếng Anh'}</Text>
        <Switch
          accessibilityLabel={en ? 'English language' : 'Sử dụng tiếng Anh'}
          value={locale === 'en'}
          onValueChange={(value) => setLocale(value ? 'en' : 'vi')}
          disabled={locked}
          trackColor={{ true: Colors.primary }}
        />
      </View>
      {validation ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {validation}
        </Text>
      ) : null}
      {save.error || action.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message(save.error ?? action.error, en)}
        </Text>
      ) : null}
      <AppButton
        title={en ? 'Save changes' : 'Lưu thay đổi'}
        loading={save.isPending}
        disabled={locked}
        onPress={() => {
          setValidation('');
          save.reset();
          if (
            name.trim().length < 2 ||
            (account.email && !email.trim()) ||
            (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) ||
            (phone.trim() && !normalizeVietnamesePhone(phone)) ||
            (account.role === 'provider' && account.teamId && !phone.trim())
          ) {
            setValidation(
              en
                ? 'Check the name, email and Vietnamese contact phone.'
                : 'Kiểm tra họ tên, email và số điện thoại Việt Nam.',
            );
            return;
          }
          save.mutate();
        }}
      />
      {account.role === 'provider' && account.status === 'pending' ? (
        <View style={styles.review}>
          <Text style={styles.heading}>{en ? 'Provider approval' : 'Duyệt cứu hộ viên'}</Text>
          <View style={styles.setting}>
            <AppButton
              title={en ? 'Approve' : 'Chấp nhận'}
              style={styles.half}
              disabled={locked || !account.accountActive || account.teamStatus === 'suspended'}
              onPress={() => {
                action.reset();
                setConfirmation('active');
              }}
            />
            <AppButton
              title={en ? 'Reject' : 'Từ chối'}
              style={styles.half}
              variant="outline"
              disabled={locked || !account.accountActive}
              onPress={() => {
                action.reset();
                setConfirmation('rejected');
              }}
            />
          </View>
        </View>
      ) : null}
      {account.role === 'admin' ? (
        <Text style={styles.note}>
          {en
            ? 'Administrator access is managed in Administrator access.'
            : 'Thay đổi quyền admin tại mục Phân quyền quản trị. Không khóa hoặc xóa tài khoản admin tại đây.'}
        </Text>
      ) : (
        <AppButton
          title={en ? 'Delete account' : 'Xóa tài khoản'}
          variant="destructive"
          disabled={locked}
          onPress={() => {
            action.reset();
            setConfirmation('delete');
          }}
        />
      )}
      {confirmation ? (
        <View style={styles.confirm}>
          <Text style={styles.heading}>
            {confirmation === 'delete'
              ? en
                ? 'Delete this account?'
                : 'Xóa tài khoản này?'
              : en
                ? 'Confirm approval decision'
                : 'Xác nhận quyết định duyệt'}
          </Text>
          <Text style={styles.note}>
            {confirmation === 'delete'
              ? en
                ? `Remove ${account.displayName} from the app and disable sign-in. Closed case history is retained. This cannot be undone.`
                : `Xóa ${account.displayName} khỏi ứng dụng và vô hiệu hóa đăng nhập. Lịch sử ca vẫn được giữ lại. Không thể hoàn tác.`
              : `${account.displayName}: ${accountStatus(confirmation, en)}`}
          </Text>
          <AppButton
            title={en ? 'Confirm' : 'Xác nhận'}
            variant={confirmation === 'delete' ? 'destructive' : 'primary'}
            loading={action.isPending}
            onPress={() => action.mutate(confirmation)}
          />
          <AppButton
            title={en ? 'Cancel' : 'Hủy'}
            variant="outline"
            disabled={action.isPending}
            onPress={() => {
              setConfirmation(null);
              action.reset();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  form: { gap: Spacing.sm },
  summary: {
    padding: Spacing.md,
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
  },
  heading: { ...Typography.bodyBold, color: Colors.textPrimary },
  note: { ...Typography.caption, color: Colors.textSecondary },
  label: { ...Typography.body, flex: 1, color: Colors.textPrimary },
  error: { ...Typography.body, color: Colors.error },
  setting: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  half: { flex: 1 },
  review: { gap: Spacing.sm, marginTop: Spacing.md },
  confirm: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
  },
});
