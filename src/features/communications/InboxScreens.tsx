import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/src/constants/colors';
import { AppButton } from '@/src/components/atoms/AppButton';
import { ConfirmAction } from '@/src/components/atoms/ConfirmAction';
import { NavigationCard } from '@/src/components/atoms/NavigationCard';
import { useAuthStore } from '@/src/stores/authStore';
import { useI18n } from '@/src/i18n';
import { communicationApi as api, nextCursor, type Cursor } from './api';
import { CommunicationPage, QueryState, More, dateText, s, useLiveScreen, errorText } from './shared';

export function NotificationEntry({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const en = useI18n((state) => state.language === 'en');
  const userId = useAuthStore((state) => state.user?.id);
  const live = useLiveScreen();
  const query = useQuery({
    queryKey: ['communication', userId, 'unread'],
    queryFn: api.unread,
    enabled: !!userId && live,
    refetchInterval: live ? 15000 : false,
  });
  if (compact)
    return (
      <Pressable
        onPress={() => router.push('/notifications' as Href)}
        accessibilityRole="button"
        accessibilityLabel={
          en
            ? `Notifications, ${query.data?.count ?? 0} unread`
            : `Thông báo, ${query.data?.count ?? 0} chưa đọc`
        }
        style={({ pressed }) => ({
          minWidth: 48,
          minHeight: 48,
          padding: 12,
          borderRadius: 16,
          flexDirection: 'row',
          gap: 6,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? Colors.surface : Colors.cardBg,
        })}
      >
        <Ionicons name="notifications-outline" size={22} color={Colors.primary} />
        {!!query.data?.count && (
          <Text style={{ color: Colors.primary, fontWeight: '600' }}>
            {query.data.count > 99 ? '99+' : query.data.count}
          </Text>
        )}
      </Pressable>
    );
  return (
    <NavigationCard
      icon="notifications-outline"
      title={en ? 'Notifications' : 'Thông báo'}
      description={
        query.isError
          ? en
            ? 'Could not load unread count. Open to retry.'
            : 'Chưa tải được số chưa đọc. Mở để thử lại.'
          : query.data
            ? `${query.data.count} ${en ? 'unread' : 'chưa đọc'}`
            : en
              ? 'Open inbox'
              : 'Mở hộp thông báo'
      }
      onPress={() => router.push('/notifications' as Href)}
    />
  );
}

export function InboxScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const en = useI18n((state) => state.language === 'en');
  const userId = useAuthStore((state) => state.user?.id);
  const [unread, setUnread] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const live = useLiveScreen();
  const query = useInfiniteQuery({
    queryKey: ['communication', userId, 'inbox', unread],
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam }) => api.inbox(unread, pageParam),
    getNextPageParam: nextCursor,
    enabled: !!userId && live,
    refetchInterval: live ? 15000 : false,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const remove = async (id?: string) => {
    await api.deleteNotification(id);
    await client.invalidateQueries({ queryKey: ['communication', userId] });
  };
  return (
    <CommunicationPage
      title={en ? 'Notifications' : 'Thông báo'}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
    >
      <Text style={s.body}>
        {en
          ? 'Updates are saved here even without device push. Requires an internet connection.'
          : 'Thông báo được lưu tại đây dù chưa bật push trên điện thoại. Cần kết nối mạng để cập nhật.'}
      </Text>
      <View style={s.filters}>
        {[false, true].map((value) => (
          <AppButton
            key={String(value)}
            fullWidth={false}
            title={value ? (en ? 'Unread' : 'Chưa đọc') : en ? 'All' : 'Tất cả'}
            variant={unread === value ? 'primary' : 'outline'}
            onPress={() => setUnread(value)}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en ? 'Notification options' : 'Tùy chọn thông báo'}
          accessibilityState={{ expanded: showActions }}
          onPress={() => setShowActions((value) => !value)}
          style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="ellipsis-horizontal" size={24} color={Colors.textPrimary} />
        </Pressable>
      </View>
      <QueryState query={query} empty={!items.length} />
      {showActions && items.length > 0 ? (
        <ConfirmAction
          title={en ? 'Delete all notifications' : 'Xóa tất cả thông báo'}
          message={
            en
              ? 'Delete your entire inbox, including notifications on other pages?'
              : 'Xóa toàn bộ thông báo của bạn, kể cả những trang chưa tải?'
          }
          onConfirm={() => remove()}
        />
      ) : null}
      {items.map((item) => (
        <View key={item.id}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.readAt ? '' : en ? 'Unread. ' : 'Chưa đọc. '}${item.title}`}
            style={[s.card, !item.readAt && s.unread]}
            onPress={() => router.push(`/notifications/${item.id}` as Href)}
          >
            <Text style={s.title}>
              {!item.readAt ? '● ' : ''}
              {item.title}
            </Text>
            <Text style={s.body} numberOfLines={2}>
              {item.body}
            </Text>
            <Text style={s.body}>{dateText(item.createdAt, en)}</Text>
          </Pressable>
        </View>
      ))}
      <More query={query} />
    </CommunicationPage>
  );
}

export function NotificationDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return <NotificationDetail key={id} id={id} />;
}
function NotificationDetail({ id }: { id: string }) {
  const router = useRouter();
  const en = useI18n((state) => state.language === 'en');
  const userId = useAuthStore((state) => state.user?.id);
  const client = useQueryClient();
  const attempted = useRef(false);
  const query = useQuery({
    queryKey: ['communication', userId, 'notification', id],
    queryFn: () => api.notification(id),
    enabled: !!userId && !!id,
  });
  const mark = useMutation({
    mutationFn: () => api.read(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['communication', userId] }),
  });
  const { mutate } = mark;
  useEffect(() => {
    if (query.data && !query.data.readAt && !attempted.current) {
      attempted.current = true;
      mutate();
    }
  }, [query.data, mutate]);
  const item = query.data;
  return (
    <CommunicationPage
      title={en ? 'Notification details' : 'Chi tiết thông báo'}
      fallback={'/notifications' as Href}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
    >
      <QueryState query={query} />
      {mark.isError && (
        <>
          <Text style={s.error}>{errorText(mark.error, en)}</Text>
          <AppButton
            title={en ? 'Mark as read' : 'Đánh dấu đã đọc'}
            loading={mark.isPending}
            onPress={() => mark.mutate()}
          />
        </>
      )}
      {item && (
        <>
          <Text style={s.title}>{item.title}</Text>
          <Text style={s.body}>{dateText(item.createdAt, en)}</Text>
          <Text selectable style={s.body}>
            {item.body}
          </Text>
          {item.targetType !== 'announcement' && (
            <AppButton
              title={en ? 'Open related content' : 'Mở nội dung liên quan'}
              onPress={() =>
                router.push(
                  (item.targetType === 'shop_application'
                    ? `/partnership/application/${item.targetId}`
                    : item.targetType === 'team_invitation'
                      ? '/partnership/invitations'
                      : item.targetType === 'shop'
                        ? '/partnership'
                        : item.targetType === 'support'
                          ? `/support/${item.targetId}`
                          : `/rescue/${item.targetId}`) as Href,
                )
              }
            />
          )}
          {item.targetType === 'announcement' && (
            <Text style={s.body}>
              {en
                ? 'This is a one-way announcement. For questions, open a separate support ticket from Help.'
                : 'Đây là thông báo một chiều. Nếu cần trao đổi, mở phiếu riêng tại Trợ giúp.'}
            </Text>
          )}
          <ConfirmAction
            title={en ? 'Delete notification' : 'Xóa thông báo'}
            message={
              en ? 'Delete this notification from your inbox?' : 'Xóa thông báo này khỏi hộp thư của bạn?'
            }
            onConfirm={async () => {
              await api.deleteNotification(id);
              await client.cancelQueries({ queryKey: ['communication', userId, 'notification', id] });
              router.dismissTo('/notifications' as Href);
              client.removeQueries({ queryKey: ['communication', userId, 'notification', id], exact: true });
              await Promise.all([
                client.invalidateQueries({ queryKey: ['communication', userId, 'inbox'] }),
                client.invalidateQueries({ queryKey: ['communication', userId, 'unread'] }),
              ]);
            }}
          />
        </>
      )}
    </CommunicationPage>
  );
}
