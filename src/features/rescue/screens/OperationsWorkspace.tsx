import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/constants/colors';
import { Fonts, Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { RequestSummaryCard } from '@/src/features/rescue/components/RequestSummaryCard';
import { ProviderAvailabilityCard } from '../components/ProviderAvailabilityCard';
import { RatingBadge } from '@/src/features/rescue/components/RatingBadge';
import { rescueKeys, useRequests } from '@/src/features/rescue/hooks/useRescueQueries';
import { useAuthStore } from '@/src/stores/authStore';
import { RescueTiming } from '@/src/features/rescue/config/operational';
import { stopAvailabilityBackgroundTracking } from '@/src/features/rescue/services/availabilityBackgroundLocation';
import type { ProviderStatus } from '@/src/types/rescue';
import { isStaffRole } from '@/src/features/auth/roles';
import { useCopy, useI18n } from '@/src/i18n';
import { AppButton } from '@/src/components/atoms/AppButton';
import { NavigationCard } from '@/src/components/atoms/NavigationCard';
import { AppInput } from '@/src/components/atoms/AppInput';
import { useFunctionNotices } from '@/src/features/communications/useFunctionNotices';
import { LiveDispatchBoard } from '@/src/features/operator/LiveDispatchBoard';
import { canChangeAvailability } from '@/src/features/rescue/availabilityPolicy';

const COPY = {
  vi: {
    attentionQueue: 'Ca cần chú ý',
    auditLog: 'Nhật ký quản trị',
    teamReputation: 'Uy tín đội',
    qualityNotice: 'Cảnh báo chất lượng từ đơn vị điều phối',
    suspensionReview: 'Đội đã nhận nhiều cảnh báo; admin đang xem xét trạng thái hợp tác.',
    warningCount: 'cảnh báo',
    offerError: 'Đề nghị không còn khả dụng. Hãy tải lại danh sách.',
    declineError: 'Không thể từ chối đề nghị. Hãy tải lại danh sách.',
    retryError: 'Không thể tìm lại đội cứu hộ.',
    title: 'Vận hành',
    requestError: 'Không tải được danh sách ca. Kéo xuống để thử lại.',
    loadingTeam: 'Đang tải đội cứu hộ…',
    providerError: 'Không tải được trạng thái cứu hộ viên.',
    offers: 'Đề nghị mới',
    offersError: 'Không tải được đề nghị mới.',
    minutes: 'phút',
    byRoad: 'km theo đường bộ',
    accepting: 'Đang nhận…',
    accept: 'Nhận ca',
    declining: 'Đang từ chối…',
    decline: 'Từ chối',
    noOffers: 'Chưa có đề nghị phù hợp.',
    active: 'Ca đang xử lý',
    staffSubtitle: 'Hàng đợi điều phối và mạng lưới đối tác đã xác minh.',
    manage: 'Mở menu quản lý',
    teams: 'Tình trạng đội',
    teamsError: 'Không tải được tình trạng đội đối tác.',
    providers: 'cứu hộ viên',
    open: 'Ca đang mở',
    retrying: 'Đang tìm…',
    retry: 'Tìm lại đội',
    verified: 'Đã xác minh',
    pending: 'Chờ xác minh',
    suspended: 'Đình chỉ',
  },
  en: {
    attentionQueue: 'Requests needing attention',
    auditLog: 'Administration audit log',
    teamReputation: 'Team reputation',
    qualityNotice: 'Quality warning from dispatch',
    suspensionReview: 'The team has multiple warnings; an admin is reviewing partner status.',
    warningCount: 'warnings',
    offerError: 'This offer is no longer available. Refresh the list.',
    declineError: 'Could not decline this offer. Refresh the list.',
    retryError: 'Could not find another rescue team.',
    title: 'Operations',
    requestError: 'Could not load requests. Pull down to try again.',
    loadingTeam: 'Loading rescue team…',
    providerError: 'Could not load provider status.',
    offers: 'New offers',
    offersError: 'Could not load new offers.',
    minutes: 'min',
    byRoad: 'km by road',
    accepting: 'Accepting…',
    accept: 'Accept request',
    declining: 'Declining…',
    decline: 'Decline',
    noOffers: 'No suitable offers.',
    active: 'Active request',
    staffSubtitle: 'Dispatch queue and verified partner network.',
    manage: 'Open management menu',
    teams: 'Team status',
    teamsError: 'Could not load partner team status.',
    providers: 'providers',
    open: 'Open requests',
    retrying: 'Searching…',
    retry: 'Find another team',
    verified: 'Verified',
    pending: 'Pending verification',
    suspended: 'Suspended',
  },
} as const;

export function OperationsWorkspace() {
  const { desktop, navigation } = useResponsiveLayout();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const role = useAuthStore((state) => state.profile?.role);
  const providerId = useAuthStore((state) => state.profile?.id);
  const isProvider = role === 'provider';
  const isStaff = role ? isStaffRole(role) : false;
  const requests = useRequests(false);
  const client = useQueryClient();
  const provider = useQuery({
    queryKey: rescueKeys.providerStatus,
    queryFn: rescueApi.providerStatus,
    refetchInterval: RescueTiming.providerOffersRefetchMs,
    enabled: isProvider,
  });
  const personalStatistics = useQuery({
    queryKey: ['rescue', 'provider-statistics', providerId],
    queryFn: rescueApi.providerStatistics,
    enabled: isProvider,
  });
  const offers = useQuery({
    queryKey: rescueKeys.offers,
    queryFn: rescueApi.offers,
    enabled: isProvider && provider.isSuccess && provider.data.available,
    refetchInterval: provider.data?.available ? RescueTiming.providerOffersRefetchMs : false,
  });
  const teams = useQuery({
    queryKey: rescueKeys.teams,
    queryFn: rescueApi.teams,
    enabled: isStaff,
    refetchInterval: 10000,
  });
  const availability = useMutation({
    mutationFn: rescueApi.setAvailability,
    onSuccess: (data) => client.setQueryData(rescueKeys.providerStatus, data),
  });
  const accept = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => rescueApi.acceptOffer(id, version),
    onSuccess: ({ requestId }) => {
      // Stop availability immediately, including when the status refresh is offline.
      client.setQueryData<ProviderStatus>(rescueKeys.providerStatus, (previous) =>
        previous ? { ...previous, available: false } : previous,
      );
      void stopAvailabilityBackgroundTracking().catch(() => undefined);
      void client.invalidateQueries({ queryKey: rescueKeys.all });
      router.push(`/rescue/${requestId}`);
    },
  });
  const decline = useMutation({
    mutationFn: rescueApi.declineOffer,
    onSuccess: () => void offers.refetch(),
  });
  const retry = useMutation({
    mutationFn: rescueApi.retryDispatch,
    onSuccess: () => void client.invalidateQueries({ queryKey: rescueKeys.requests(false) }),
  });
  const reassign = useMutation({
    mutationFn: rescueApi.reassignDispatch,
    onSuccess: () => void client.invalidateQueries({ queryKey: rescueKeys.requests(false) }),
  });
  useEffect(() => {
    void stopAvailabilityBackgroundTracking().catch(() => undefined);
  }, []);
  const [search, setSearch] = useState('');
  const notices = useFunctionNotices();
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase();
  const term = normalize(search.trim());
  const visibleTeams = (teams.data ?? []).filter((team) =>
    normalize(`${team.name} ${team.baseAddress ?? ''}`).includes(term),
  );
  const visibleRequests = (requests.data ?? []).filter(
    (request) => !isStaff || normalize(`${request.serviceLabel} ${request.pickupAreaLabel}`).includes(term),
  );
  const [message, setMessage] = useState<string | null>(null);
  const c = useCopy(COPY);
  const english = useI18n((state) => state.language === 'en');
  const canToggle = canChangeAvailability({
    loaded: provider.isSuccess,
    failed: provider.isError,
    busy: availability.isPending,
    provider: provider.data,
    hasActiveRequest: Boolean(requests.data?.length),
  });
  const availabilityLockReason = (() => {
    if (!isProvider || canToggle || availability.isPending) return null;
    if (provider.isError) {
      return english
        ? 'Could not load shift readiness from the server. Pull down to retry.'
        : 'Không kết nối được máy chủ để tải trạng thái nhận ca. Kéo xuống để thử lại.';
    }
    if (!provider.data) {
      return english ? 'Loading team readiness…' : 'Đang tải trạng thái đội cứu hộ…';
    }
    if (provider.data.status !== 'active') {
      return english
        ? 'Your provider membership is inactive. Contact an administrator.'
        : 'Tư cách cứu hộ viên chưa hoạt động. Liên hệ quản trị viên để kích hoạt.';
    }
    if (provider.data.teamStatus !== 'verified' || !provider.data.shopInServiceArea) {
      return english
        ? 'Your shop must be verified and located inside the Da Nang service area.'
        : 'Cửa hàng cần được xác minh và có tọa độ nằm trong vùng phục vụ Đà Nẵng.';
    }
    if (!provider.data.hoursConfigured) {
      return english
        ? 'Shop receiving hours are not configured yet. Ask an admin to set the team schedule.'
        : 'Cửa hàng chưa thiết lập khung giờ nhận cứu hộ. Hãy liên hệ quản trị viên cấu hình lịch hoạt động cho đội.';
    }
    if (provider.data.receivingPaused) {
      return english
        ? 'Shop receiving is temporarily paused by the operator.'
        : 'Cửa hàng đang tạm ngừng nhận ca cứu hộ. Liên hệ quản trị viên để mở lại.';
    }
    if (!provider.data.receivingUntil) {
      return english
        ? 'Currently outside your shop receiving hours. Readiness can only be enabled during open hours.'
        : 'Hiện đang ngoài khung giờ nhận cứu hộ của cửa hàng. Bạn chỉ có thể bật nhận ca trong giờ hoạt động đã cấu hình.';
    }
    if (requests.data?.length) {
      return english
        ? 'Complete your active case before turning availability back on.'
        : 'Bạn đang có ca cứu hộ chưa kết thúc. Hoàn thành ca hiện tại trước khi bật nhận ca mới.';
    }
    return null;
  })();
  const loadError =
    provider.error ?? requests.error ?? teams.error ?? (provider.data?.available ? offers.error : null);

  const report = (error: unknown, fallback: string) => {
    setMessage(error instanceof ApiClientError ? error.message : fallback);
  };

  const declineOffer = async (id: string) => {
    setMessage(null);
    try {
      await decline.mutateAsync(id);
    } catch (error) {
      report(error, c.declineError);
      void offers.refetch();
    }
  };

  const acceptOffer = async (id: string, version: number) => {
    setMessage(null);
    try {
      await accept.mutateAsync({ id, version });
    } catch (error) {
      report(error, c.offerError);
      void offers.refetch();
    }
  };

  const retryDispatch = async (requestId: string) => {
    setMessage(null);
    try {
      await retry.mutateAsync(requestId);
    } catch (error) {
      report(error, c.retryError);
    }
  };

  const refresh = () => {
    void requests.refetch();
    if (isProvider) {
      void provider.refetch();
      void personalStatistics.refetch();
      if (provider.data?.available) void offers.refetch();
    }
    if (isStaff) void teams.refetch();
  };

  const requestCards = (
    <>
      {visibleRequests.map((request) => (
        <View key={request.id} style={styles.requestWrap}>
          <RequestSummaryCard
            compact={isStaff}
            request={request}
            onPress={() => router.push(`/rescue/${request.id}`)}
          />
          {isStaff && request.status === 'no_provider' ? (
            <AppButton
              title={retry.isPending ? c.retrying : c.retry}
              onPress={() => void retryDispatch(request.id)}
              disabled={retry.isPending}
              size="sm"
              variant="outline"
              style={{ flex: 1 }}
            />
          ) : null}
          {isStaff && request.status === 'needs_dispatch' ? (
            <AppButton
              title={reassign.isPending ? c.retrying : c.retry}
              onPress={() =>
                void reassign.mutateAsync(request.id).catch((error) => report(error, c.retryError))
              }
              disabled={reassign.isPending}
              size="sm"
              variant="outline"
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      ))}
    </>
  );
  const personalStats = isProvider && (
    <View style={[styles.offer, Shadow.card]}>
      <Text style={styles.cardTitle}>{english ? 'My statistics' : 'Thống kê của tôi'}</Text>
      {personalStatistics.isPending ? (
        <Text style={styles.muted}>{english ? 'Loading statistics…' : 'Đang tải thống kê…'}</Text>
      ) : null}
      {personalStatistics.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {english
            ? 'Could not load personal statistics. Pull down to retry.'
            : 'Không tải được thống kê cá nhân. Kéo xuống để thử lại.'}
        </Text>
      ) : null}
      {personalStatistics.data ? (
        <>
          <View style={styles.statsRow}>
            <View style={[styles.statTile, { backgroundColor: Colors.successSoft }]}>
              <Text style={[styles.statValue, { color: Colors.success }]}>
                {personalStatistics.data.completedCases}
              </Text>
              <Text style={styles.statLabel}>{english ? 'Completed' : 'Hoàn thành'}</Text>
            </View>
            <View style={[styles.statTile, { backgroundColor: Colors.primarySoft }]}>
              <Text style={[styles.statValue, { color: Colors.primaryDeep }]}>
                {personalStatistics.data.activeCases}
              </Text>
              <Text style={styles.statLabel}>{english ? 'In progress' : 'Đang xử lý'}</Text>
            </View>
            <View style={[styles.statTile, { backgroundColor: Colors.amberSoft }]}>
              <Text style={[styles.statValue, { color: Colors.amber }]}>
                {personalStatistics.data.cancelledCases}
              </Text>
              <Text style={styles.statLabel}>{english ? 'Cancelled' : 'Đã hủy'}</Text>
            </View>
          </View>
          <RatingBadge
            rating={personalStatistics.data.rating}
            label={english ? 'My ratings' : 'Đánh giá của tôi'}
            compact
          />
        </>
      ) : null}
    </View>
  );
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { maxWidth: PageWidths.wide, padding: 32 },
          { paddingBottom: Spacing.xl + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={
              requests.isRefetching || provider.isRefetching || offers.isRefetching || teams.isRefetching
            }
            onRefresh={refresh}
          />
        }
      >
        <View style={styles.pageHeading}>
          <Text style={styles.title}>
            {isProvider
              ? english
                ? 'My rescue shift'
                : 'Trạm nhận ca của tôi'
              : english
                ? 'Dispatch queue'
                : 'Hàng đợi điều phối'}
          </Text>
          {!navigation && <NotificationEntry compact />}
        </View>
        {message ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {message}
          </Text>
        ) : null}
        {loadError ? (
          <View>
            <Text accessibilityRole="alert" style={styles.error}>
              {loadError instanceof ApiClientError ? loadError.message : c.requestError}
            </Text>
            <AppButton
              title={english ? 'Retry connection' : 'Thử kết nối lại'}
              variant="outline"
              onPress={refresh}
            />
          </View>
        ) : null}
        {isProvider ? (
          <View style={{ flexDirection: desktop ? 'row' : 'column', gap: 24, alignItems: 'flex-start' }}>
            <View style={{ width: desktop ? '40%' : '100%', gap: 16 }}>
              <ProviderAvailabilityCard
                key={providerId}
                status={provider.data}
                teamLabel={provider.data?.teamName ?? (provider.isError ? c.providerError : c.loadingTeam)}
                canChange={canToggle}
                lockReason={availabilityLockReason}
                english={english}
                save={availability.mutateAsync}
              />
              {personalStats}
              <NavigationCard
                icon="star-outline"
                title={english ? 'Reviews about my service' : 'Khách đánh giá tôi'}
                badgeCount={notices.data?.counts.reviews}
                description={
                  english
                    ? 'Ratings and feedback from your completed cases'
                    : 'Xem số sao và phản hồi về các ca bạn đã thực hiện'
                }
                onPress={() => router.push('/reviews')}
              />
              {provider.data &&
              (!provider.data.shopInServiceArea || provider.data.teamStatus !== 'verified') ? (
                <Text style={styles.notice}>
                  {english
                    ? 'Your shop must be verified and have coordinates inside the service area. Contact an administrator.'
                    : 'Cửa hàng cần được xác minh và có tọa độ trong vùng phục vụ. Liên hệ admin để cập nhật.'}
                </Text>
              ) : null}
              {!provider.data?.available && requests.data?.length ? (
                <Text style={styles.notice}>
                  {english
                    ? 'Finish your current case before receiving another.'
                    : 'Hoàn thành ca đang xử lý trước khi bật nhận ca mới.'}
                </Text>
              ) : null}
              {provider.data && provider.data.status !== 'active' ? (
                <Text style={styles.notice}>
                  {english
                    ? 'Your provider membership is inactive. Contact an administrator.'
                    : 'Tư cách cứu hộ viên chưa hoạt động. Liên hệ quản trị viên để kiểm tra.'}
                </Text>
              ) : null}
              {provider.data?.qualityNotice ? (
                <View style={styles.qualityNotice}>
                  <Ionicons name="warning-outline" size={20} color={Colors.warning} />
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>{c.qualityNotice}</Text>
                    <Text style={styles.muted}>{provider.data.qualityNotice}</Text>
                    <Text style={styles.warning}>
                      {provider.data.qualityWarningCount} {c.warningCount}
                    </Text>
                    {provider.data.suspensionReviewRecommended ? (
                      <Text style={styles.dangerText}>{c.suspensionReview}</Text>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
              <Text style={styles.section}>{c.offers}</Text>
              {(provider.data?.available ? (offers.data ?? []) : []).map((offer) => (
                <View key={offer.id} style={[styles.offer, styles.offerUrgent, Shadow.elevated]}>
                  <View style={styles.offerTop}>
                    <View style={styles.offerBadgeWrap}>
                      <Ionicons name="flash-outline" size={14} color={Colors.primaryDeep} />
                      <Text style={styles.offerBadgeText}>{english ? 'New request' : 'Ca cứu hộ mới'}</Text>
                    </View>
                    <View style={styles.offerMetricPills}>
                      <View style={styles.etaPill}>
                        <Ionicons name="time-outline" size={13} color={Colors.primaryDeep} />
                        <Text style={styles.eta}>
                          {Math.max(1, Math.ceil(offer.etaSeconds / 60))} {c.minutes}
                        </Text>
                      </View>
                      <View style={styles.distancePill}>
                        <Ionicons name="navigate-outline" size={13} color={Colors.teal} />
                        <Text style={styles.distance}>{(offer.roadDistanceM / 1000).toFixed(1)} km</Text>
                      </View>
                    </View>
                  </View>
                  <Text style={styles.offerTitle}>{offer.serviceLabel}</Text>
                  <View style={styles.offerAddressRow}>
                    <Ionicons name="location-outline" size={15} color={Colors.textMuted} />
                    <Text style={styles.muted}>{offer.pickupAreaLabel}</Text>
                  </View>
                  {offer.issueDescription ? (
                    <View style={styles.issueBox}>
                      <Text style={styles.cardTitle}>{offer.issueDescription}</Text>
                    </View>
                  ) : null}
                  <View style={styles.offerActions}>
                    <AppButton
                      title={accept.isPending ? c.accepting : c.accept}
                      leftIcon="checkmark-circle-outline"
                      onPress={() => void acceptOffer(offer.id, offer.requestVersion)}
                      disabled={accept.isPending || decline.isPending}
                      size="sm"
                      variant="primary"
                      style={{ flex: 1 }}
                    />
                    <AppButton
                      title={decline.isPending ? c.declining : c.decline}
                      onPress={() => void declineOffer(offer.id)}
                      disabled={accept.isPending || decline.isPending}
                      size="sm"
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ))}
              {provider.data?.available && offers.isSuccess && offers.data.length === 0 ? (
                <Text style={styles.muted}>{c.noOffers}</Text>
              ) : null}
              <Text style={styles.section}>{c.active}</Text>
              {requestCards}
              {requests.isSuccess && requests.data.length === 0 ? (
                <Text style={styles.muted}>
                  {english
                    ? 'No case is currently assigned to you.'
                    : 'Hiện chưa có ca nào được giao cho bạn.'}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {isStaff ? (
          <>
            <LiveDispatchBoard />
            <AppInput
              accessibilityLabel={english ? 'Search dispatch' : 'Tìm kiếm điều phối'}
              placeholder={english ? 'Shop, service or address' : 'Tìm cửa hàng, dịch vụ hoặc địa chỉ'}
              leftIcon="search-outline"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            <Text style={styles.section}>{c.teams}</Text>
            {teams.isError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {c.teamsError}
              </Text>
            ) : null}
            <View style={styles.teamGrid}>
              {visibleTeams.map((team) => (
                <Pressable
                  key={team.id}
                  style={[styles.teamCard, desktop && { flexBasis: '47%' }]}
                  accessibilityRole="button"
                  accessibilityLabel={team.name}
                  onPress={() => router.push(`/operator/team/${team.id}/dispatch`)}
                >
                  <View style={styles.teamIcon}>
                    <Ionicons name="storefront-outline" size={21} color={Colors.primary} />
                  </View>
                  <View style={styles.teamCopy}>
                    <View style={styles.teamHeading}>
                      <Text style={styles.teamName} numberOfLines={1}>
                        {team.name}
                      </Text>
                      <Text style={(team.readyProviders ?? 0) > 0 ? styles.verified : styles.muted}>
                        {team.readyProviders == null
                          ? english
                            ? 'Unknown'
                            : 'Chưa rõ'
                          : team.readyProviders > 0
                            ? `${team.readyProviders} ${english ? 'ready' : 'sẵn sàng'}`
                            : english
                              ? 'Offline'
                              : 'Chưa sẵn sàng'}
                      </Text>
                    </View>
                    <Text style={styles.muted} numberOfLines={1}>
                      {team.activeProviders} {c.providers} · {c[team.status]}
                    </Text>
                    {team.baseAddress ? (
                      <Text style={styles.muted} numberOfLines={1}>
                        {team.baseAddress}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                </Pressable>
              ))}
            </View>
            <Text style={styles.section}>{c.open}</Text>
          </>
        ) : null}

        {isStaff && requestCards}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, gap: Spacing.md, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { ...Typography.h1, color: Colors.textPrimary, flex: 1, minWidth: 0 },
  pageHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  subtitle: { ...Typography.body, color: Colors.textSecondary },
  section: { ...Typography.h3, color: Colors.textPrimary, marginTop: Spacing.sm },
  cardTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  muted: { ...Typography.caption, color: Colors.textSecondary },
  error: {
    ...Typography.body,
    color: Colors.error,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.errorSoft,
  },
  notice: {
    ...Typography.caption,
    color: Colors.textSecondary,
    padding: Spacing.md,
    backgroundColor: Colors.sky,
    borderRadius: Radius.md,
  },
  offer: {
    padding: 20,
    gap: 12,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  offerUrgent: {
    borderWidth: 1.5,
    borderColor: Colors.primaryBorder,
  },
  statsRow: { flexDirection: 'row', gap: Spacing.sm },
  statTile: {
    flex: 1,
    padding: 12,
    borderRadius: Radius.md,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { ...Typography.h2, fontVariant: ['tabular-nums'] },
  statLabel: { ...Typography.label, color: Colors.textSecondary, textAlign: 'center' },
  offerBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primarySoft,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: Radius.full,
  },
  offerBadgeText: { ...Typography.label, color: Colors.primaryDeep },
  offerMetricPills: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.accentSoft,
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.tealSoft,
  },
  offerAddressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  issueBox: {
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  offerBadge: {
    ...Typography.caption,
    color: Colors.primary,
    backgroundColor: Colors.sky,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.full,
  },
  offerTitle: { ...Typography.h2, color: Colors.textPrimary },
  offerTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eta: { ...Typography.label, color: Colors.primaryDeep, fontVariant: ['tabular-nums'] },
  distance: { ...Typography.label, color: Colors.teal, fontVariant: ['tabular-nums'] },
  acceptButton: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.accent,
  },
  acceptText: { ...Typography.bodyBold, color: Colors.textOnAccent },
  offerActions: { flexDirection: 'row', gap: Spacing.sm },
  declineButton: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
  },
  declineText: { ...Typography.bodyBold, color: Colors.textSecondary },
  teamGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  teamCard: {
    width: '100%',
    padding: 12,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  teamIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
  },
  teamCopy: { flex: 1, minWidth: 0, gap: 3 },
  teamHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamName: { ...Typography.bodyBold, color: Colors.textPrimary, flex: 1, minWidth: 0 },
  teamStatus: { ...Typography.caption, textTransform: 'capitalize' },
  verified: { color: Colors.success },
  warning: { color: Colors.warning },
  dangerText: { ...Typography.caption, color: Colors.error },
  qualityNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.warning,
    backgroundColor: Colors.warningSoft,
  },
  requestWrap: { gap: Spacing.xs },
  retryButton: {
    alignSelf: 'flex-end',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm,
  },
  retryText: { ...Typography.caption, color: Colors.primary, fontFamily: Fonts.bodySemi },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    padding: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  manageText: { ...Typography.bodyBold, color: Colors.primary },
  flex: { flex: 1 },
  disabled: { opacity: 0.5 },
});
