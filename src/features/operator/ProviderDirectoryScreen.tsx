import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { appDialog } from '@/src/components/atoms/ConfirmDialog';
import { DataTable } from '@/src/components/layout/DataTable';
import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { useI18n } from '@/src/i18n';
import { AccountFilters } from './AccountFilters';
import {
  accountsApi,
  accountsKey,
  accountRole,
  accountStatus,
  type AccountFilter,
  type ManagedAccount,
} from './accountsApi';
import { OperatorPage } from './OperatorPage';
import { TeamManagementScreen } from './TeamManagementScreen';

export function ProviderDirectoryScreen() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const { pane } = useLocalSearchParams<{ pane?: string }>();
  const client = useQueryClient();
  const en = useI18n((s) => s.language === 'en');
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [role, setRole] = useState<ManagedAccount['role'] | 'all'>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const directory = useInfiniteQuery({
    queryKey: [...accountsKey, filter, query, role],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => accountsApi.list(filter, query, pageParam, role),
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
    enabled: pane !== 'permissions',
  });
  const review = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'rejected' }) =>
      rescueApi.reviewProvider(id, status),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['rescue'] });
    },
  });
  const approve = (account: ManagedAccount, status: 'active' | 'rejected') =>
    appDialog.alert(
      en ? 'Review membership' : 'Duyệt tư cách cứu hộ viên',
      `${account.displayName} — ${en ? (status === 'active' ? 'Approve?' : 'Reject?') : status === 'active' ? 'Chấp nhận?' : 'Từ chối?'}`,
      [
        { text: en ? 'Cancel' : 'Hủy', style: 'cancel' },
        {
          text: en ? 'Confirm' : 'Xác nhận',
          style: status === 'rejected' ? 'destructive' : 'default',
          onPress: () => review.mutateAsync({ id: account.userId, status }),
        },
      ],
    );
  const visible = directory.data?.pages.flatMap((page) => page.items) ?? [];
  const actions = (account: ManagedAccount) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {account.status === 'pending' && account.teamId && (
        <>
          <AppButton
            title={en ? 'Approve' : 'Duyệt'}
            size="sm"
            fullWidth={false}
            disabled={review.isPending}
            onPress={() => approve(account, 'active')}
          />
          <AppButton
            title={en ? 'Reject' : 'Từ chối'}
            size="sm"
            fullWidth={false}
            variant="outline"
            disabled={review.isPending}
            onPress={() => approve(account, 'rejected')}
          />
        </>
      )}
      <AppButton
        title={en ? 'Edit' : 'Chỉnh sửa'}
        size="sm"
        variant="outline"
        fullWidth={false}
        onPress={() => router.push(`/operator/account/${account.userId}` as Href)}
      />
    </View>
  );
  return (
    <OperatorPage
      title={en ? 'Accounts & permissions' : 'Quản lý tài khoản & phân quyền'}
      width="wide"
      onRefresh={pane === 'permissions' ? undefined : () => void directory.refetch()}
      refreshing={directory.isRefetching}
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[
          ['accounts', 'Tài khoản', 'Accounts'],
          ['permissions', 'Phân quyền', 'Permissions'],
        ].map(([key, vi, english]) => (
          <AppButton
            key={key}
            title={en ? english : vi}
            fullWidth={false}
            variant={(pane ?? 'accounts') === key ? 'primary' : 'outline'}
            onPress={() => router.setParams({ pane: key })}
          />
        ))}
      </View>
      {pane === 'permissions' ? (
        <TeamManagementScreen section="admins" embedded />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(['all', 'customer', 'provider', 'admin'] as const).map((value) => (
              <AppButton
                key={value}
                title={value === 'all' ? (en ? 'All roles' : 'Tất cả vai trò') : accountRole(value, en)}
                fullWidth={false}
                size="sm"
                variant={role === value ? 'primary' : 'outline'}
                onPress={() => setRole(value)}
              />
            ))}
          </ScrollView>
          <View
            style={{
              flexDirection: desktop ? 'row' : 'column',
              gap: 12,
              alignItems: desktop ? 'center' : undefined,
            }}
          >
            <View style={desktop ? { flex: 1, minWidth: 0 } : undefined}>
              <AccountFilters value={filter} onChange={setFilter} en={en} />
            </View>
            <AppInput
              style={desktop ? { width: 320, marginBottom: 0 } : { marginBottom: 0 }}
              value={search}
              onChangeText={setSearch}
              maxLength={100}
              leftIcon="search-outline"
              placeholder={en ? 'Name, email or phone' : 'Tìm tên, email hoặc số điện thoại'}
              accessibilityLabel={en ? 'Search accounts' : 'Tìm tài khoản'}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          {directory.isPending && <Text>{en ? 'Loading…' : 'Đang tải tài khoản…'}</Text>}
          {directory.error && (
            <Text accessibilityRole="alert" style={{ color: Colors.error }}>
              {directory.error instanceof ApiClientError
                ? directory.error.message
                : en
                  ? 'Could not load accounts.'
                  : 'Không tải được tài khoản.'}
            </Text>
          )}
          {directory.isSuccess && !visible.length && (
            <Text>{en ? 'No matching accounts.' : 'Không có tài khoản phù hợp.'}</Text>
          )}
          <DataTable
            columns={[
              { title: en ? 'Account' : 'Tài khoản', flex: 1.5 },
              { title: en ? 'Role' : 'Quyền' },
              { title: en ? 'Status' : 'Trạng thái' },
              { title: en ? 'Shop' : 'Cửa hàng' },
              { title: en ? 'Actions' : 'Thao tác', flex: 2 },
            ]}
            rows={visible.map((account) => ({
              key: account.userId,
              cells: [
                <View key="cell-0">
                  <Text style={{ ...Typography.bodyBold, color: Colors.textPrimary }}>
                    {account.displayName}
                  </Text>
                  <Text style={{ ...Typography.caption, color: Colors.textSecondary }}>{account.email}</Text>
                </View>,
                accountRole(account.role, en),
                account.accountActive ? accountStatus(account.status, en) : en ? 'Locked' : 'Bị khóa',
                account.teamName ?? '—',
                actions(account),
              ],
              mobile: (
                <View style={{ padding: 16, gap: 8, borderRadius: 16, backgroundColor: Colors.cardBg }}>
                  <Text style={{ ...Typography.bodyBold, color: Colors.textPrimary }}>
                    {account.displayName}
                  </Text>
                  <Text>
                    {en ? 'Role: ' : 'Quyền: '}
                    {accountRole(account.role, en)} · {accountStatus(account.status, en)}
                  </Text>
                  <Text>{account.teamName ?? account.email ?? '—'}</Text>
                  {actions(account)}
                </View>
              ),
            }))}
          />
          {directory.hasNextPage && (
            <AppButton
              title={en ? 'Load more' : 'Xem thêm'}
              variant="outline"
              loading={directory.isFetchingNextPage}
              onPress={() => void directory.fetchNextPage()}
            />
          )}
        </>
      )}
    </OperatorPage>
  );
}
