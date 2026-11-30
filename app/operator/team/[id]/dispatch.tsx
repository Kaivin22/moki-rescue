import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { normalizeVietnamesePhone } from '@/src/features/auth/phone';
import { displayPhone } from '@/src/features/rescue/services/rescueDetailsPolicy';
import { useLiveScreen } from '@/src/features/communications/shared';
import { useI18n } from '@/src/i18n';

export default function TeamDispatchScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const english = useI18n((s) => s.language === 'en');
  const live = useLiveScreen();
  const [callError, setCallError] = useState('');
  const teams = useQuery({
    queryKey: ['rescue', 'teams'],
    queryFn: rescueApi.teams,
    enabled: live,
    refetchInterval: live ? 10000 : false,
  });
  const team = teams.data?.find((t) => t.id === id);
  const providers = useQuery({
    queryKey: ['rescue', 'providers', id],
    queryFn: () => rescueApi.providers(id),
    enabled: !!id && live,
    refetchInterval: live ? 10000 : false,
  });
  async function call(phone: string) {
    setCallError('');
    try {
      await Linking.openURL(`tel:${phone}`);
    } catch {
      setCallError(
        english
          ? 'Could not open the Phone app. Dial the displayed number.'
          : 'Không mở được ứng dụng Điện thoại. Hãy nhập số hiển thị vào trình gọi điện.',
      );
    }
  }
  const error = teams.error || providers.error;
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScreenHeader title={team?.name || (english ? 'Team dispatch' : 'Điều phối đội cứu hộ')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={providers.isRefetching}
            onRefresh={() => {
              void providers.refetch();
              void teams.refetch();
            }}
          />
        }
      >
        {team?.baseAddress ? <Text style={styles.body}>{team.baseAddress}</Text> : null}
        <Text style={styles.body}>
          {english
            ? 'Contact a provider to discuss helping the customer. Agreeing by phone does not assign a case in the app.'
            : 'Liên hệ cứu hộ viên để trao đổi hỗ trợ khách. Thỏa thuận qua điện thoại chưa tự giao ca trên ứng dụng.'}
        </Text>
        {providers.isPending ? <Text style={styles.body}>{english ? 'Loading…' : 'Đang tải…'}</Text> : null}
        {error ? (
          <View style={styles.card}>
            <Text style={styles.error}>
              {error instanceof ApiClientError
                ? error.message
                : english
                  ? 'Could not load the team.'
                  : 'Chưa tải được thông tin đội.'}
            </Text>
            <AppButton
              title={english ? 'Retry' : 'Thử lại'}
              onPress={() => {
                void providers.refetch();
                void teams.refetch();
              }}
            />
          </View>
        ) : null}
        {callError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {callError}
          </Text>
        ) : null}
        {providers.data
          ?.filter((p) => p.status !== 'left')
          .map((provider) => {
            const phone = normalizeVietnamesePhone(provider.contactPhone);
            return (
              <View key={provider.userId} style={styles.card}>
                <Text style={styles.title}>{provider.displayName}</Text>
                <Text style={provider.available ? styles.ready : styles.body}>
                  {provider.available
                    ? english
                      ? 'Ready to receive requests'
                      : 'Sẵn sàng nhận ca'
                    : english
                      ? 'Not ready to receive requests'
                      : 'Không sẵn sàng nhận ca'}
                </Text>
                {provider.status !== 'active' ? (
                  <Text style={styles.body}>
                    {english ? 'Membership: ' : 'Tình trạng nhân sự: '}
                    {provider.status === 'pending'
                      ? english
                        ? 'Awaiting approval'
                        : 'Chờ duyệt'
                      : provider.status === 'suspended'
                        ? english
                          ? 'Suspended'
                          : 'Đã khóa'
                        : english
                          ? 'Rejected'
                          : 'Đã từ chối'}
                  </Text>
                ) : null}
                {phone ? (
                  <>
                    <Text selectable style={styles.body}>
                      {displayPhone(phone)}
                    </Text>
                    <AppButton
                      title={`${english ? 'Call' : 'Gọi'} ${provider.displayName}`}
                      variant="outline"
                      onPress={() => void call(phone)}
                    />
                  </>
                ) : (
                  <Text style={styles.body}>
                    {english
                      ? 'No valid contact number supplied.'
                      : 'Chưa cập nhật số điện thoại liên hệ hợp lệ.'}
                  </Text>
                )}
              </View>
            );
          })}
        {providers.isSuccess && !providers.data.some((p) => p.status !== 'left') ? (
          <Text style={styles.body}>
            {english ? 'No providers in this team.' : 'Đội chưa có cứu hộ viên.'}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: { padding: Spacing.md, gap: Spacing.sm, borderRadius: Radius.lg, backgroundColor: Colors.cardBg },
  title: { ...Typography.h3, color: Colors.textPrimary },
  body: { ...Typography.body, color: Colors.textSecondary },
  ready: { ...Typography.bodyBold, color: Colors.success },
  error: { ...Typography.body, color: Colors.error },
});
