import { ContentDialog } from '@/src/components/atoms/ConfirmDialog';
import { AppButton } from '@/src/components/atoms/AppButton';
import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useLiveScreen } from '@/src/features/communications/shared';
import { apiRequest, ApiClientError } from '@/src/features/rescue/api/client';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

export interface ProviderReviewSummary {
  providerId: string;
  providerName: string;
  teamName: string;
  averageRating: number;
  reviewCount: number;
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
}

export interface ProviderReviewItem {
  id: string;
  requestId: string | null;
  providerId: string;
  providerName: string;
  teamName: string;
  serviceLabel: string;
  pickupAreaLabel: string | null;
  rating: number;
  comment: string | null;
  hidden: boolean;
  createdAt: string;
}

const STAR_LEVELS = [5, 4, 3, 2, 1] as const;

export function ProviderReviewsBrowser({
  adminMode = false,
  embedded = false,
}: {
  adminMode?: boolean;
  embedded?: boolean;
}) {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const english = useI18n((s) => s.language === 'en');
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.profile?.role);
  const isProvider = role === 'provider';
  const live = useLiveScreen();

  const [search, setSearch] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'visible' | 'hidden'>('all');
  const [activeReview, setActiveReview] = useState<ProviderReviewItem | null>(null);

  const providersQuery = useQuery({
    queryKey: ['reviews', 'providers', userId],
    enabled: !!userId && live,
    refetchInterval: live ? 20_000 : false,
    queryFn: () => apiRequest<ProviderReviewSummary[]>('/api/reviews/providers'),
  });

  const providers = useMemo(() => {
    const raw = providersQuery.data ?? [];
    const sorted = [...raw].sort(
      (a, b) =>
        b.averageRating - a.averageRating ||
        b.reviewCount - a.reviewCount ||
        a.providerName.localeCompare(b.providerName),
    );
    const term = search.trim().toLowerCase();
    if (!term) return sorted;
    return sorted.filter(
      (item) => item.providerName.toLowerCase().includes(term) || item.teamName.toLowerCase().includes(term),
    );
  }, [providersQuery.data, search]);

  const effectiveProviderId = isProvider ? (userId ?? null) : selectedProviderId;
  const selectedProvider = useMemo(
    () => (providersQuery.data ?? []).find((item) => item.providerId === effectiveProviderId) ?? null,
    [providersQuery.data, effectiveProviderId],
  );

  const reviewsQuery = useQuery({
    queryKey: [
      'reviews',
      'provider-detail',
      effectiveProviderId,
      starFilter,
      adminMode ? visibilityFilter : 'visible',
    ],
    enabled: !!userId && !!effectiveProviderId && live,
    refetchInterval: live ? 15_000 : false,
    queryFn: () => {
      const params = new URLSearchParams();
      if (starFilter != null) params.set('rating', String(starFilter));
      if (adminMode) params.set('status', visibilityFilter);
      const qs = params.toString();
      return apiRequest<ProviderReviewItem[]>(
        `/api/reviews/providers/${effectiveProviderId}${qs ? `?${qs}` : ''}`,
      );
    },
  });

  const sortedReviews = useMemo(
    () =>
      [...(reviewsQuery.data ?? [])].sort(
        (a, b) => b.rating - a.rating || Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    [reviewsQuery.data],
  );

  const starCount = (provider: ProviderReviewSummary | null, star: number) => {
    if (!provider) return 0;
    if (star === 5) return provider.fiveStarCount;
    if (star === 4) return provider.fourStarCount;
    if (star === 3) return provider.threeStarCount;
    if (star === 2) return provider.twoStarCount;
    return provider.oneStarCount;
  };

  const refresh = () => {
    void providersQuery.refetch();
    if (effectiveProviderId) void reviewsQuery.refetch();
  };

  const bodyContent = (
    <>
      {!effectiveProviderId ? (
        <>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={20} color={Colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={
                english ? 'Search rescue provider or team name…' : 'Tìm kiếm tên cứu hộ viên hoặc đội cứu hộ…'
              }
              placeholderTextColor={Colors.textMuted}
              accessibilityLabel={english ? 'Search rescue providers' : 'Tìm kiếm cứu hộ viên'}
              style={styles.searchInput}
            />
            {search ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={english ? 'Clear search' : 'Xóa từ khóa'}
                onPress={() => setSearch('')}
                style={styles.clearBtn}
              >
                <Ionicons name="close-circle" size={20} color={Colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.hint}>
            {english
              ? 'Sorted from highest to lowest average star rating. Tap a provider to view customer reviews.'
              : 'Sắp xếp giảm dần theo trung bình sao đánh giá. Bấm vào cứu hộ viên để xem đánh giá từ khách hàng.'}
          </Text>

          {providersQuery.isPending ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={Colors.primary} />
              <Text style={styles.muted}>{english ? 'Loading…' : 'Đang tải…'}</Text>
            </View>
          ) : null}

          {providersQuery.isError ? (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.errorText}>
                {providersQuery.error instanceof ApiClientError
                  ? providersQuery.error.message
                  : english
                    ? 'Could not load rescue providers.'
                    : 'Chưa tải được danh sách cứu hộ viên.'}
              </Text>
              <AppButton
                title={english ? 'Retry' : 'Thử lại'}
                onPress={() => void providersQuery.refetch()}
              />
            </View>
          ) : null}

          {providersQuery.isSuccess && !providers.length ? (
            <View style={styles.card}>
              <Text style={styles.muted}>
                {english ? 'No matching rescue providers found.' : 'Không tìm thấy cứu hộ viên phù hợp.'}
              </Text>
            </View>
          ) : null}

          <View style={styles.list}>
            {providers.map((item, index) => (
              <Pressable
                key={item.providerId}
                accessibilityRole="button"
                accessibilityLabel={`${item.providerName}, ${item.teamName}, ${item.averageRating.toFixed(1)}/5`}
                onPress={() => {
                  setSelectedProviderId(item.providerId);
                  setStarFilter(null);
                  setActiveReview(null);
                }}
                style={({ pressed }) => [styles.providerCard, Shadow.card, pressed && styles.cardPressed]}
              >
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>#{index + 1}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.providerName}>{item.providerName}</Text>
                  <Text style={styles.teamName}>{item.teamName}</Text>
                  <Text style={styles.reviewMeta}>
                    {item.reviewCount > 0
                      ? english
                        ? `${item.reviewCount} customer review${item.reviewCount > 1 ? 's' : ''}`
                        : `${item.reviewCount} lượt đánh giá`
                      : english
                        ? 'No reviews yet'
                        : 'Chưa có đánh giá'}
                  </Text>
                </View>
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={16} color={Colors.amber} />
                  <Text style={styles.ratingPillText}>
                    {item.reviewCount > 0 ? item.averageRating.toFixed(1) : '0.0'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <>
          {!isProvider ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={english ? 'Back to rescue providers' : 'Quay lại danh sách cứu hộ viên'}
              onPress={() => {
                setSelectedProviderId(null);
                setStarFilter(null);
                setActiveReview(null);
              }}
              style={styles.backRow}
            >
              <Ionicons name="arrow-back" size={18} color={Colors.primaryDeep} />
              <Text style={styles.backText}>
                {english ? 'All rescue providers' : 'Danh sách cứu hộ viên'}
              </Text>
            </Pressable>
          ) : null}

          {selectedProvider ? (
            <View style={[styles.summaryCard, Shadow.card]}>
              <View style={styles.flex}>
                <Text style={styles.summaryName}>{selectedProvider.providerName}</Text>
                <Text style={styles.teamName}>{selectedProvider.teamName}</Text>
                <Text style={styles.reviewMeta}>
                  {english
                    ? `${selectedProvider.reviewCount} total reviews · Tap a review to inspect the related case`
                    : `${selectedProvider.reviewCount} đánh giá · Bấm vào từng đánh giá để xem ca cứu hộ liên quan`}
                </Text>
              </View>
              <View style={styles.bigRatingBox}>
                <View style={styles.starsRow}>
                  <Ionicons name="star" size={22} color={Colors.amber} />
                  <Text style={styles.bigRatingValue}>
                    {selectedProvider.reviewCount > 0 ? selectedProvider.averageRating.toFixed(1) : '0.0'}
                  </Text>
                </View>
                <Text style={styles.muted}>/ 5.0</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.filterSection}>
            <Text style={styles.filterLabel}>{english ? 'Filter by star rating' : 'Lọc theo số sao'}</Text>
            <View style={styles.chipRow} accessibilityRole="radiogroup">
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={english ? 'All stars' : 'Tất cả sao'}
                accessibilityState={{ checked: starFilter === null }}
                onPress={() => setStarFilter(null)}
                style={[styles.chip, starFilter === null && styles.chipActive]}
              >
                <Text style={[styles.chipText, starFilter === null && styles.chipTextActive]}>
                  {english ? 'All' : 'Tất cả'}
                </Text>
              </Pressable>
              {STAR_LEVELS.map((star) => {
                const active = starFilter === star;
                const count = starCount(selectedProvider, star);
                return (
                  <Pressable
                    key={star}
                    accessibilityRole="radio"
                    accessibilityLabel={`${star} ${english ? 'stars' : 'sao'}`}
                    accessibilityState={{ checked: active }}
                    onPress={() => setStarFilter(star)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Ionicons name="star" size={14} color={active ? Colors.white : Colors.amber} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {star} ({count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {adminMode ? (
              <View style={styles.chipRow} accessibilityRole="radiogroup">
                {(
                  [
                    ['all', english ? 'All status' : 'Tất cả trạng thái'],
                    ['visible', english ? 'Visible' : 'Đang hiển thị'],
                    ['hidden', english ? 'Hidden' : 'Đã ẩn'],
                  ] as const
                ).map(([value, label]) => {
                  const active = visibilityFilter === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={label}
                      accessibilityState={{ checked: active }}
                      onPress={() => setVisibilityFilter(value)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {reviewsQuery.isPending ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={Colors.primary} />
              <Text style={styles.muted}>{english ? 'Loading reviews…' : 'Đang tải đánh giá…'}</Text>
            </View>
          ) : null}

          {reviewsQuery.isError ? (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.errorText}>
                {reviewsQuery.error instanceof ApiClientError
                  ? reviewsQuery.error.message
                  : english
                    ? 'Could not load reviews.'
                    : 'Chưa tải được danh sách đánh giá.'}
              </Text>
              <AppButton title={english ? 'Retry' : 'Thử lại'} onPress={() => void reviewsQuery.refetch()} />
            </View>
          ) : null}

          {reviewsQuery.isSuccess && !sortedReviews.length ? (
            <View style={styles.card}>
              <Text style={styles.muted}>
                {starFilter != null
                  ? english
                    ? `No ${starFilter}-star reviews for this provider.`
                    : `Chưa có đánh giá ${starFilter} sao cho cứu hộ viên này.`
                  : english
                    ? 'No customer reviews for this provider yet.'
                    : 'Chưa có đánh giá nào cho cứu hộ viên này.'}
              </Text>
            </View>
          ) : null}

          <View style={styles.list}>
            {sortedReviews.map((review) => (
              <Pressable
                key={review.id}
                accessibilityRole="button"
                accessibilityLabel={`${review.rating}/5. ${review.comment || ''}`}
                onPress={() => setActiveReview(review)}
                style={({ pressed }) => [styles.reviewCard, Shadow.card, pressed && styles.cardPressed]}
              >
                <View style={styles.reviewHeader}>
                  <View style={styles.starsRow} accessibilityLabel={`${review.rating}/5`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Ionicons
                        key={star}
                        name={star <= review.rating ? 'star' : 'star-outline'}
                        size={18}
                        color={Colors.amber}
                      />
                    ))}
                    <Text style={styles.ratingLabel}>{review.rating}/5</Text>
                  </View>
                  <View style={styles.reviewMetaRight}>
                    {review.hidden ? (
                      <View style={styles.hiddenBadge}>
                        <Text style={styles.hiddenBadgeText}>{english ? 'Hidden' : 'Đã ẩn'}</Text>
                      </View>
                    ) : null}
                    <Text style={styles.dateText}>
                      {new Date(review.createdAt).toLocaleDateString(english ? 'en-GB' : 'vi-VN')}
                    </Text>
                  </View>
                </View>
                <Text style={styles.commentText}>
                  {review.comment?.trim() ||
                    (english
                      ? 'The customer rated this case without a written comment.'
                      : 'Khách đã chấm sao, không để lại nhận xét.')}
                </Text>
                <View style={styles.tapHintRow}>
                  <Ionicons name="document-text-outline" size={14} color={Colors.primary} />
                  <Text style={styles.tapHintText}>
                    {english ? 'Tap to view related rescue case' : 'Bấm để xem ca cứu hộ liên quan'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </>
  );

  return (
    <>
      {embedded ? (
        <View style={styles.embeddedContainer}>{bodyContent}</View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            desktop && { maxWidth: PageWidths.wide, width: '100%', alignSelf: 'center', padding: 32 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={providersQuery.isRefetching || reviewsQuery.isRefetching}
              onRefresh={refresh}
            />
          }
        >
          {bodyContent}
        </ScrollView>
      )}

      {activeReview ? (
        <ContentDialog
          visible
          title={english ? 'Related rescue case' : 'Ca cứu hộ liên quan'}
          onClose={() => setActiveReview(null)}
        >
          <View style={styles.modalBody}>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Ionicons
                  key={star}
                  name={star <= activeReview.rating ? 'star' : 'star-outline'}
                  size={20}
                  color={Colors.amber}
                />
              ))}
              <Text style={styles.ratingLabel}>{activeReview.rating}/5</Text>
            </View>
            <Text style={styles.commentText}>
              {activeReview.comment?.trim() ||
                (english ? 'No written comment.' : 'Khách không để lại nhận xét.')}
            </Text>
            <View style={styles.caseInfoBox}>
              <Text style={styles.caseInfoRow}>
                <Text style={styles.caseInfoLabel}>{english ? 'Provider: ' : 'Cứu hộ viên: '}</Text>
                {activeReview.providerName} ({activeReview.teamName})
              </Text>
              <Text style={styles.caseInfoRow}>
                <Text style={styles.caseInfoLabel}>{english ? 'Service: ' : 'Dịch vụ: '}</Text>
                {activeReview.serviceLabel}
              </Text>
              {activeReview.pickupAreaLabel ? (
                <Text style={styles.caseInfoRow}>
                  <Text style={styles.caseInfoLabel}>{english ? 'Location: ' : 'Khu vực đón: '}</Text>
                  {activeReview.pickupAreaLabel}
                </Text>
              ) : null}
              <Text style={styles.caseInfoRow}>
                <Text style={styles.caseInfoLabel}>{english ? 'Reviewed on: ' : 'Ngày đánh giá: '}</Text>
                {new Date(activeReview.createdAt).toLocaleString(english ? 'en-US' : 'vi-VN')}
              </Text>
            </View>
            {activeReview.requestId ? (
              <AppButton
                title={english ? 'Open rescue case details' : 'Mở chi tiết ca cứu hộ'}
                leftIcon="document-text-outline"
                onPress={() => {
                  const target = `/rescue/${activeReview.requestId}` as Href;
                  setActiveReview(null);
                  router.push(target);
                }}
              />
            ) : (
              <Text style={styles.muted}>
                {english
                  ? 'Full case details are private to the participants and administrators.'
                  : 'Chi tiết ca cứu hộ chỉ hiển thị với khách hàng của ca đó, cứu hộ viên phụ trách và quản trị viên.'}
              </Text>
            )}
            {adminMode ? (
              <AppButton
                title={english ? 'Moderate review (hide / restore)' : 'Kiểm duyệt đánh giá (ẩn / hiện)'}
                leftIcon="shield-outline"
                variant="outline"
                onPress={() => {
                  const target = `/operator/reviews/${activeReview.id}` as Href;
                  setActiveReview(null);
                  router.push(target);
                }}
              />
            ) : null}
            <AppButton
              title={english ? 'Close' : 'Đóng'}
              variant="ghost"
              onPress={() => setActiveReview(null)}
            />
          </View>
        </ContentDialog>
      ) : null}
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
  embeddedContainer: { gap: Spacing.md },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 50,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: {
    ...Typography.body,
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    color: Colors.textPrimary,
  },
  clearBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  hint: { ...Typography.caption, color: Colors.textSecondary },
  centerBox: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl },
  list: { gap: Spacing.sm },
  card: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  providerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardPressed: { opacity: 0.85 },
  rankBadge: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { ...Typography.label, color: Colors.primaryDeep },
  flex: { flex: 1, minWidth: 0 },
  providerName: { ...Typography.bodyBold, color: Colors.textPrimary },
  teamName: { ...Typography.caption, color: Colors.textSecondary },
  reviewMeta: { ...Typography.caption, color: Colors.textMuted, marginTop: 2 },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.amberSoft,
  },
  ratingPillText: { ...Typography.bodyBold, color: Colors.amber },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  backText: { ...Typography.label, color: Colors.primaryDeep },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  summaryName: { ...Typography.h3, color: Colors.textPrimary },
  bigRatingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: Colors.amberSoft,
  },
  bigRatingValue: { ...Typography.h2, color: Colors.amber },
  filterSection: { gap: Spacing.sm },
  filterLabel: { ...Typography.label, color: Colors.textSecondary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.primaryDeep,
    borderColor: Colors.primaryDeep,
  },
  chipText: { ...Typography.caption, color: Colors.textPrimary },
  chipTextActive: { color: Colors.white },
  reviewCard: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingLabel: { ...Typography.bodyBold, color: Colors.textPrimary, marginLeft: 4 },
  reviewMetaRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  hiddenBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.errorSoft,
  },
  hiddenBadgeText: { ...Typography.caption, color: Colors.error },
  dateText: { ...Typography.caption, color: Colors.textMuted },
  commentText: { ...Typography.body, color: Colors.textPrimary },
  tapHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  tapHintText: { ...Typography.caption, color: Colors.primary },
  muted: { ...Typography.caption, color: Colors.textMuted },
  errorText: { ...Typography.body, color: Colors.error },
  modalBody: { gap: Spacing.md },
  caseInfoBox: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  caseInfoRow: { ...Typography.body, color: Colors.textSecondary },
  caseInfoLabel: { ...Typography.bodyBold, color: Colors.textPrimary },
});
