import { RefreshAction } from '@/src/components/atoms/RefreshAction';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { contactPhone } from '@/src/features/auth/accountAuth';
import { OperatorPage } from '@/src/features/operator/OperatorPage';
import {
  supportContactApi,
  supportContactKey,
  useSupportContact,
  type SupportContact,
} from '@/src/features/support/supportContact';
import { Spacing } from '@/src/constants/spacing';
import { s, errorText } from '@/src/features/communications/shared';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import { normalizeVietnamesePhone } from '@/src/features/auth/phone';

export default function SupportContactScreen() {
  const en = useI18n((s) => s.language === 'en');
  const query = useSupportContact();
  return (
    <OperatorPage title={en ? 'Support contact' : 'Liên hệ hỗ trợ'}>
      {query.data ? (
        <ContactForm initial={query.data} reload={async () => (await query.refetch()).data} />
      ) : (
        <Text style={s.body}>{en ? 'Loading support contact…' : 'Đang tải số hỗ trợ…'}</Text>
      )}
    </OperatorPage>
  );
}

function ContactForm({
  initial,
  reload,
}: {
  initial: SupportContact;
  reload: () => Promise<SupportContact | undefined>;
}) {
  const en = useI18n((s) => s.language === 'en');
  const user = useAuthStore((s) => s.user);
  const client = useQueryClient();
  const [phone, setPhone] = useState(initial.phone ?? '');
  const [hours, setHours] = useState(initial.hours);
  const [version, setVersion] = useState(initial.version);
  const [message, setMessage] = useState('');
  const save = useMutation({
    mutationFn: () =>
      supportContactApi.save({
        phone: normalizeVietnamesePhone(phone),
        hours: hours.trim(),
        version,
      }),
    onSuccess: (value) => {
      client.setQueryData(supportContactKey, value);
      setVersion(value.version);
      setMessage(en ? 'Support contact saved.' : 'Đã cập nhật số liên hệ hỗ trợ.');
    },
  });
  const ownPhone = user ? normalizeVietnamesePhone(contactPhone(user) ?? '') : null;
  return (
    <View style={{ gap: Spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={s.body}>{en ? 'Public contact' : 'Số hỗ trợ công khai'}</Text>
        <RefreshAction
          onPress={() =>
            void reload().then((value) => {
              if (value) {
                setPhone(value.phone ?? '');
                setHours(value.hours);
                setVersion(value.version);
                setMessage('');
                save.reset();
              }
            })
          }
        />
      </View>
      <Text style={s.body}>
        {en
          ? 'Publish the administrator or support desk number that users can call. This number is visible to all users.'
          : 'Nhập số của admin hoặc bộ phận hỗ trợ. Số này được công khai để người dùng gọi khi cần trợ giúp.'}
      </Text>
      <AppInput
        label={en ? 'Support phone number' : 'Số điện thoại hỗ trợ'}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        maxLength={20}
      />
      <AppButton
        title={en ? 'Use my account number' : 'Dùng số tài khoản admin của tôi'}
        variant="outline"
        disabled={!ownPhone || save.isPending}
        onPress={() => ownPhone && setPhone(ownPhone)}
      />
      {!ownPhone ? (
        <Text style={s.body}>
          {en
            ? 'Add a valid Vietnamese contact number to your account to use this option.'
            : 'Tài khoản admin cần có số liên hệ Việt Nam hợp lệ để dùng lựa chọn này.'}
        </Text>
      ) : null}
      <AppInput
        label={en ? 'Support hours (optional)' : 'Giờ hỗ trợ (không bắt buộc)'}
        value={hours}
        onChangeText={setHours}
        maxLength={120}
        placeholder={en ? 'For example: 07:00–21:00 daily' : 'Ví dụ: 07:00–21:00 hằng ngày'}
      />
      {save.error ? (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(save.error, en)}
        </Text>
      ) : null}
      {message ? <Text style={s.body}>{message}</Text> : null}
      <AppButton
        title={en ? 'Save support contact' : 'Lưu số hỗ trợ'}
        loading={save.isPending}
        disabled={!normalizeVietnamesePhone(phone)}
        onPress={() => {
          setMessage('');
          save.mutate();
        }}
      />
    </View>
  );
}
