import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { useI18n } from '@/src/i18n';
import { AccountFilters } from './AccountFilters';
import { accountsApi, accountsKey, accountStatus, type AccountFilter } from './accountsApi';
import { OperatorPage } from './OperatorPage';

export function ProviderDirectoryScreen() {
  const router = useRouter();
  const en = useI18n((state) => state.language === 'en');
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const directory = useInfiniteQuery({
    queryKey: [...accountsKey, filter, query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => accountsApi.list(filter, query, pageParam),
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
  });
  const visible = directory.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <OperatorPage title={en ? 'User accounts' : 'Quản lý tài khoản người dùng'}>
      <AccountFilters value={filter} onChange={setFilter} en={en} />
      <AppInput
        value={search}
        onChangeText={setSearch}
        maxLength={100}
        leftIcon="search-outline"
        placeholder={en ? 'Name, email or phone' : 'Tìm tên, email hoặc số điện thoại'}
        accessibilityLabel={en ? 'Search accounts' : 'Tìm tài khoản'}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.search}
      />
      {directory.isPending ? (
        <Text style={styles.note}>{en ? 'Loading accounts…' : 'Đang tải tài khoản…'}</Text>
      ) : null}
      {directory.error ? (
        <View style={styles.actions}>
          <Text accessibilityRole="alert" style={styles.error}>
            {directory.error instanceof ApiClientError
              ? directory.error.message
              : en
                ? 'Could not load accounts.'
                : 'Không tải được tài khoản.'}
          </Text>
          <AppButton
            title={en ? 'Retry' : 'Thử lại'}
            variant="outline"
            onPress={() => void directory.refetch()}
          />
        </View>
      ) : null}
      {directory.isSuccess && visible.length === 0 ? (
        <Text style={styles.note}>{en ? 'No matching accounts.' : 'Không có tài khoản phù hợp.'}</Text>
      ) : null}
      <View style={styles.list}>
        {visible.map((account) => (
          <View key={account.userId} style={styles.row}>
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {account.displayName}
              </Text>
              <Text style={styles.note} numberOfLines={1}>
                {account.role === 'customer'
                  ? en
                    ? 'Customer'
                    : 'Khách hàng'
                  : en
                    ? 'Provider'
                    : 'Cứu hộ viên'}{' '}
                · {accountStatus(account.status, en)}
              </Text>
              <Text style={account.accountActive ? styles.note : styles.error} numberOfLines={1}>
                {!account.accountActive
                  ? en
                    ? 'Account locked'
                    : 'Tài khoản bị khóa'
                  : (account.teamName ?? account.email ?? account.contactPhone ?? '—')}
              </Text>
            </View>
            <AppButton
              title={en ? 'Edit' : 'Chỉnh sửa'}
              variant="outline"
              fullWidth={false}
              onPress={() => router.push(`/operator/account/${account.userId}` as Href)}
              style={styles.edit}
            />
          </View>
        ))}
      </View>
      {directory.hasNextPage ? (
        <AppButton
          title={en ? 'Load more' : 'Xem thêm'}
          variant="outline"
          loading={directory.isFetchingNextPage}
          onPress={() => void directory.fetchNextPage()}
        />
      ) : null}
      <AppButton
        title={en ? 'Refresh list' : 'Tải lại danh sách'}
        variant="ghost"
        loading={directory.isRefetching}
        onPress={() => void directory.refetch()}
      />
    </OperatorPage>
  );
}
const styles = StyleSheet.create({
  search: { marginBottom: 0 },
  actions: { gap: Spacing.sm },
  list: { gap: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  info: { flex: 1, minWidth: 0, gap: 3 },
  name: { ...Typography.bodyBold, color: Colors.textPrimary },
  note: { ...Typography.caption, color: Colors.textSecondary },
  error: { ...Typography.caption, color: Colors.error },
  edit: { paddingHorizontal: 10, minHeight: 44 },
});
