import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { apiRequest, ApiClientError } from '@/src/features/rescue/api/client';
import { useLiveScreen } from '@/src/features/communications/shared';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';

interface Review {
  id: string;
  providerName: string;
  rating: number;
  comment: string | null;
  hidden: boolean;
  createdAt: string;
}
interface Page {
  items: Review[];
  nextOffset: number | null;
}
export default function ReviewsScreen() {
  const english = useI18n((s) => s.language === 'en');
  const userId = useAuthStore((s) => s.user?.id);
  const provider = useAuthStore((s) => s.profile?.role === 'provider');
  const live = useLiveScreen();
  const reviews = useInfiniteQuery({
    queryKey: ['reviews', userId],
    enabled: !!userId && live,
    refetchInterval: live ? 15000 : false,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<Page>(`/api/reviews?offset=${pageParam}`),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTintColor: Colors.textPrimary,
          headerStyle: { backgroundColor: Colors.cardBg },
          title: provider
            ? english
              ? 'My customer feedback'
              : 'Khách đánh giá tôi'
            : english
              ? 'Customer reviews'
              : 'Đánh giá từ khách hàng',
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={reviews.isRefetching} onRefresh={() => void reviews.refetch()} />
        }
      >
        {provider ? (
          <Text style={styles.body}>
            {english
              ? 'Ratings and feedback for cases you completed.'
              : 'Số sao và phản hồi của khách về các ca bạn đã thực hiện.'}
          </Text>
        ) : null}
        {reviews.isPending ? <Text>{english ? 'Loading…' : 'Đang tải…'}</Text> : null}
        {reviews.isError ? (
          <View style={styles.card}>
            <Text accessibilityRole="alert" style={{ color: Colors.error }}>
              {reviews.error instanceof ApiClientError
                ? reviews.error.message
                : english
                  ? 'Could not load reviews.'
                  : 'Chưa tải được đánh giá.'}
            </Text>
            <AppButton title={english ? 'Retry' : 'Thử lại'} onPress={() => void reviews.refetch()} />
          </View>
        ) : null}
        {reviews.isSuccess && !items.length ? (
          <Text style={styles.body}>
            {provider
              ? english
                ? 'No customer has reviewed your completed cases yet.'
                : 'Chưa có khách gửi đánh giá cho các ca bạn đã hoàn thành.'
              : english
                ? 'No reviews yet.'
                : 'Chưa có đánh giá.'}
          </Text>
        ) : null}
        {items.map((item) => (
          <View key={item.id} style={styles.card}>
            {!provider ? <Text style={styles.title}>{item.providerName}</Text> : null}
            <View style={styles.stars} accessibilityLabel={`${item.rating}/5`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Ionicons
                  key={star}
                  name={star <= item.rating ? 'star' : 'star-outline'}
                  size={20}
                  color={Colors.accentDark}
                />
              ))}
              <Text style={styles.title}>{item.rating}/5</Text>
            </View>
            <Text style={styles.body}>
              {item.comment?.trim() ||
                (english
                  ? 'The customer rated this case without a comment.'
                  : 'Khách đã chấm sao, không để lại nhận xét.')}
            </Text>
            <Text style={{ color: Colors.textMuted }}>
              {new Date(item.createdAt).toLocaleDateString(english ? 'en-GB' : 'vi-VN')}
              {item.hidden ? (english ? ' · Hidden' : ' · Đã ẩn') : ''}
            </Text>
          </View>
        ))}
        {reviews.hasNextPage ? (
          <AppButton
            title={english ? 'Load more' : 'Xem thêm'}
            loading={reviews.isFetchingNextPage}
            onPress={() => void reviews.fetchNextPage()}
          />
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
    backgroundColor: Colors.background,
    flexGrow: 1,
  },
  card: { backgroundColor: Colors.cardBg, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  body: { ...Typography.body, color: Colors.textSecondary },
  title: { ...Typography.bodyBold, color: Colors.textPrimary },
  stars: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
});
