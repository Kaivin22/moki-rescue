import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useLiveScreen } from '@/src/features/communications/shared';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useI18n } from '@/src/i18n';
import type { LiveOfferWave, LiveProviderSlot } from '@/src/types/rescue';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

function PulsingBeacon({ color, active }: { color: string; active: boolean }) {
  const reduceMotion = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [opacity] = useState(() => new Animated.Value(0.75));

  useEffect(() => {
    if (!active || reduceMotion) {
      scale.setValue(1);
      opacity.setValue(0.75);
      return;
    }
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, {
            toValue: 1.9,
            duration: 900,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(scale, { toValue: 1, duration: 0, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity, {
            toValue: 0,
            duration: 900,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, { toValue: 0.75, duration: 0, useNativeDriver: true }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, reduceMotion, scale, opacity]);

  return (
    <View style={styles.beaconWrap}>
      {active ? (
        <Animated.View
          style={[styles.beaconRing, { backgroundColor: color, opacity, transform: [{ scale }] }]}
        />
      ) : null}
      <View style={[styles.beaconDot, { backgroundColor: color }]} />
    </View>
  );
}

function formatRemainingSeconds(expiresAt: string | null, nowMs: number): number | null {
  if (!expiresAt) return null;
  const target = Date.parse(expiresAt);
  if (!Number.isFinite(target)) return null;
  return Math.max(0, Math.ceil((target - nowMs) / 1000));
}

function offerStatusLabel(status: LiveOfferWave['offerStatus'], en: boolean): string {
  switch (status) {
    case 'pending':
      return en ? 'Priority offer active' : 'Đang gửi ưu tiên';
    case 'accepted':
      return en ? 'Accepted' : 'Đã nhận ca';
    case 'declined':
      return en ? 'Declined' : 'Đã từ chối';
    case 'expired':
      return en ? 'Timed out' : 'Hết hạn';
    case 'withdrawn':
      return en ? 'Withdrawn' : 'Đã thu hồi';
  }
}

export function LiveDispatchBoard() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const en = useI18n((s) => s.language === 'en');
  const live = useLiveScreen();
  const [showOffline, setShowOffline] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clockOffsetRef = useRef(0);

  const query = useQuery({
    queryKey: ['operator', 'dispatch-live'],
    enabled: live,
    refetchInterval: live ? 3_000 : false,
    queryFn: async () => {
      const snapshot = await rescueApi.liveDispatch();
      const serverMs = Date.parse(snapshot.serverTime);
      if (Number.isFinite(serverMs)) {
        clockOffsetRef.current = serverMs - Date.now();
      }
      return snapshot;
    },
  });

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      setNowMs(Date.now() + clockOffsetRef.current);
    }, 1_000);
    return () => clearInterval(timer);
  }, [live]);

  const providers = useMemo(() => query.data?.providers ?? [], [query.data?.providers]);
  const recentOffers = useMemo(() => query.data?.recentOffers ?? [], [query.data?.recentOffers]);

  const prioritized = useMemo(() => providers.filter((p) => p.pendingOfferId !== null), [providers]);
  const onlineWaiting = useMemo(
    () => providers.filter((p) => p.online && !p.activeRequestId && !p.pendingOfferId),
    [providers],
  );
  const busyProviders = useMemo(() => providers.filter((p) => p.activeRequestId !== null), [providers]);
  const offlineProviders = useMemo(
    () => providers.filter((p) => !p.online && !p.activeRequestId && !p.pendingOfferId),
    [providers],
  );

  const visibleProviders: LiveProviderSlot[] = useMemo(
    () => (showOffline ? providers : [...prioritized, ...onlineWaiting, ...busyProviders]),
    [showOffline, providers, prioritized, onlineWaiting, busyProviders],
  );

  const totalOnlinePool = prioritized.length + onlineWaiting.length;

  return (
    <View style={[styles.board, Shadow.card]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <PulsingBeacon color={prioritized.length > 0 ? Colors.amber : Colors.success} active={live} />
          <View style={styles.flex}>
            <Text style={styles.boardTitle}>
              {en ? 'Live dispatch monitor' : 'Giám sát điều phối trực tiếp'}
            </Text>
            <Text style={styles.boardSub}>
              {en
                ? 'Updates every 3s · Exclusive 1-provider OSRM priority dispatch'
                : 'Tự làm mới mỗi 3 giây · Điều phối độc quyền 1 cứu hộ viên ưu tiên theo OSRM'}
            </Text>
          </View>
        </View>
        {offlineProviders.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showOffline ? (en ? 'Hide offline' : 'Ẩn ngoại tuyến') : en ? 'Show all' : 'Hiện tất cả'
            }
            onPress={() => setShowOffline((prev) => !prev)}
            style={styles.toggleChip}
          >
            <Text style={styles.toggleText}>
              {showOffline
                ? en
                  ? 'Active only'
                  : 'Chỉ hiện đang trực'
                : en
                  ? `Show offline (${offlineProviders.length})`
                  : `Hiện ngoại tuyến (${offlineProviders.length})`}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.kpiRow}>
        <View style={[styles.kpiPill, styles.kpiGreen]}>
          <View style={[styles.smallDot, { backgroundColor: Colors.success }]} />
          <Text style={styles.kpiText}>
            {totalOnlinePool} {en ? 'ready online' : 'sẵn sàng nhận ca'}
          </Text>
        </View>
        <View style={[styles.kpiPill, prioritized.length > 0 ? styles.kpiPriority : styles.kpiNeutral]}>
          <Ionicons
            name="notifications-outline"
            size={14}
            color={prioritized.length > 0 ? Colors.amber : Colors.textMuted}
          />
          <Text style={[styles.kpiText, prioritized.length > 0 && { color: Colors.amber }]}>
            {prioritized.length} {en ? 'priority offer sent' : 'đang ưu tiên nhận ca'}
          </Text>
        </View>
        <View style={[styles.kpiPill, styles.kpiBlue]}>
          <View style={[styles.smallDot, { backgroundColor: Colors.primary }]} />
          <Text style={styles.kpiText}>
            {busyProviders.length} {en ? 'on active case' : 'đang xử lý ca'}
          </Text>
        </View>
      </View>

      {prioritized.map((slot) => {
        const remaining = formatRemainingSeconds(slot.pendingOfferExpiresAt, nowMs);
        const distanceKm =
          slot.pendingOfferDistanceM != null ? (slot.pendingOfferDistanceM / 1000).toFixed(1) : '—';
        const etaMin =
          slot.pendingOfferEtaSeconds != null
            ? Math.max(1, Math.ceil(slot.pendingOfferEtaSeconds / 60))
            : null;
        return (
          <Pressable
            key={slot.pendingOfferId ?? slot.providerId}
            accessibilityRole="button"
            accessibilityLabel={`${slot.providerName} ${en ? 'priority offer' : 'đang nhận đề nghị ưu tiên'}`}
            onPress={() => {
              if (slot.pendingOfferRequestId) {
                router.push(`/rescue/${slot.pendingOfferRequestId}` as Href);
              }
            }}
            style={styles.prioritySpotlight}
          >
            <View style={styles.spotlightTop}>
              <View style={styles.spotlightBadge}>
                <PulsingBeacon color={Colors.amber} active />
                <Ionicons name="notifications" size={15} color={Colors.amber} />
                <Text style={styles.spotlightBadgeText}>
                  {en
                    ? `PRIORITY OFFER SENT (1/${Math.max(1, totalOnlinePool)} ONLINE)`
                    : `ĐANG GỬI THÔNG BÁO ƯU TIÊN (1/${Math.max(1, totalOnlinePool)} NGƯỜI ONLINE)`}
                </Text>
              </View>
              {remaining != null ? (
                <View style={styles.countdownPill}>
                  <Ionicons name="timer-outline" size={14} color={Colors.white} />
                  <Text style={styles.countdownText}>{en ? `${remaining}s left` : `còn ${remaining}s`}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.spotlightName}>
              {slot.providerName} · <Text style={styles.spotlightTeam}>{slot.teamName}</Text>
            </Text>
            <Text style={styles.spotlightMeta}>
              {slot.pendingOfferServiceLabel} · {slot.pendingOfferPickupLabel}
            </Text>
            <View style={styles.spotlightMetrics}>
              <View style={styles.metricTag}>
                <Ionicons name="navigate-outline" size={14} color={Colors.primaryDeep} />
                <Text style={styles.metricTagText}>{distanceKm} km</Text>
              </View>
              {etaMin != null ? (
                <View style={styles.metricTag}>
                  <Ionicons name="time-outline" size={14} color={Colors.primaryDeep} />
                  <Text style={styles.metricTagText}>
                    {etaMin} {en ? 'min (OSRM)' : 'phút (OSRM)'}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.spotlightLink}>{en ? 'Open case →' : 'Mở chi tiết ca →'}</Text>
            </View>
          </Pressable>
        );
      })}

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.subHeading}>
          {en ? 'Active rescue providers' : 'Trạng thái cứu hộ viên đang hoạt động'}
        </Text>
      </View>

      {visibleProviders.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.muted}>
            {en
              ? 'No rescue provider is currently online. Turn on availability on provider accounts to watch live dispatch.'
              : 'Chưa có cứu hộ viên nào bật "Sẵn sàng nhận ca". Hãy bật nhận ca ở các tài khoản cứu hộ viên để quan sát điều phối trực tiếp.'}
          </Text>
        </View>
      ) : (
        <View style={styles.providerGrid}>
          {visibleProviders.map((slot) => {
            const isPrioritized = slot.pendingOfferId !== null;
            const isBusy = slot.activeRequestId !== null;
            const remaining = formatRemainingSeconds(slot.pendingOfferExpiresAt, nowMs);
            const targetRequest = slot.pendingOfferRequestId ?? slot.activeRequestId;
            return (
              <Pressable
                key={slot.providerId}
                accessibilityRole="button"
                accessibilityLabel={`${slot.providerName}, ${slot.teamName}`}
                onPress={() => {
                  if (targetRequest) router.push(`/rescue/${targetRequest}` as Href);
                  else router.push(`/operator/team/${slot.teamId}/dispatch` as Href);
                }}
                style={[
                  styles.providerCard,
                  desktop && { flexBasis: '48%' },
                  isPrioritized && styles.providerCardPriority,
                  isBusy && styles.providerCardBusy,
                  !slot.online && !isBusy && !isPrioritized && styles.providerCardOffline,
                ]}
              >
                <View style={styles.providerTopRow}>
                  <PulsingBeacon
                    color={
                      isPrioritized
                        ? Colors.amber
                        : isBusy
                          ? Colors.primary
                          : slot.online
                            ? Colors.success
                            : Colors.borderStrong
                    }
                    active={isPrioritized}
                  />
                  <View style={styles.flex}>
                    <Text style={styles.providerName} numberOfLines={1}>
                      {slot.providerName}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {slot.teamName} ·{' '}
                      {slot.departureMode === 'current'
                        ? en
                          ? 'GPS departure'
                          : 'Từ vị trí GPS'
                        : en
                          ? 'Shop departure'
                          : 'Từ cửa hàng'}
                    </Text>
                  </View>
                </View>

                <View style={styles.statusRow}>
                  {isPrioritized ? (
                    <View style={[styles.stateBadge, styles.statePriority]}>
                      <Ionicons name="notifications" size={13} color={Colors.amber} />
                      <Text style={[styles.stateText, { color: Colors.amber }]}>
                        {en
                          ? `Notified first${remaining != null ? ` · ${remaining}s` : ''}`
                          : `Đang nhận thông báo ưu tiên${remaining != null ? ` · ${remaining}s` : ''}`}
                      </Text>
                    </View>
                  ) : isBusy ? (
                    <View style={[styles.stateBadge, styles.stateBusy]}>
                      <Ionicons name="bicycle-outline" size={13} color={Colors.primaryDeep} />
                      <Text style={[styles.stateText, { color: Colors.primaryDeep }]}>
                        {en ? 'Handling active case' : 'Đang xử lý ca cứu hộ'}
                      </Text>
                    </View>
                  ) : slot.online ? (
                    <View style={[styles.stateBadge, styles.stateReady]}>
                      <Ionicons name="checkmark-circle-outline" size={13} color={Colors.success} />
                      <Text style={[styles.stateText, { color: Colors.success }]}>
                        {prioritized.length > 0
                          ? en
                            ? 'Ready · Waiting turn (not notified)'
                            : 'Đang trực · Chờ lượt (không gửi trùng)'
                          : en
                            ? 'Online · Ready for offers'
                            : 'Đang trực · Sẵn sàng nhận ca'}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.stateBadge, styles.stateOffline]}>
                      <Text style={styles.stateOfflineText}>{en ? 'Offline' : 'Chưa bật nhận ca'}</Text>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {recentOffers.length > 0 ? (
        <View style={styles.cascadeWrap}>
          <Text style={styles.subHeading}>
            {en ? 'Recent exclusive offer sequence' : 'Nhật ký chuyển lượt đề nghị gần đây'}
          </Text>
          {recentOffers.slice(0, 8).map((offer) => {
            const isPending = offer.offerStatus === 'pending';
            const remaining = isPending ? formatRemainingSeconds(offer.expiresAt, nowMs) : null;
            return (
              <Pressable
                key={offer.offerId}
                accessibilityRole="button"
                accessibilityLabel={`${offer.providerName} ${offerStatusLabel(offer.offerStatus, en)}`}
                onPress={() => router.push(`/rescue/${offer.requestId}` as Href)}
                style={[styles.offerRow, isPending && styles.offerRowPending]}
              >
                <View style={styles.flex}>
                  <Text style={styles.offerLineTitle} numberOfLines={1}>
                    {offer.providerName} ({offer.teamName})
                  </Text>
                  <Text style={styles.muted} numberOfLines={1}>
                    {offer.serviceLabel} · {(offer.roadDistanceM / 1000).toFixed(1)} km ·{' '}
                    {Math.max(1, Math.ceil(offer.etaSeconds / 60))} {en ? 'min' : 'phút'} ·{' '}
                    {new Date(offer.offeredAt).toLocaleTimeString(en ? 'en-GB' : 'vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </Text>
                </View>
                <View
                  style={[
                    styles.offerPill,
                    offer.offerStatus === 'pending'
                      ? styles.statePriority
                      : offer.offerStatus === 'accepted'
                        ? styles.stateReady
                        : styles.stateOffline,
                  ]}
                >
                  <Text
                    style={[
                      styles.offerPillText,
                      offer.offerStatus === 'pending'
                        ? { color: Colors.amber }
                        : offer.offerStatus === 'accepted'
                          ? { color: Colors.success }
                          : { color: Colors.textSecondary },
                    ]}
                  >
                    {offerStatusLabel(offer.offerStatus, en)}
                    {remaining != null ? ` · ${remaining}s` : ''}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
    minWidth: 220,
  },
  flex: { flex: 1, minWidth: 0 },
  boardTitle: { ...Typography.h3, color: Colors.textPrimary },
  boardSub: { ...Typography.caption, color: Colors.textSecondary },
  toggleChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  toggleText: { ...Typography.caption, color: Colors.primaryDeep },
  beaconWrap: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beaconRing: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  beaconDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  kpiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  kpiGreen: { backgroundColor: Colors.successSoft },
  kpiPriority: { backgroundColor: Colors.amberSoft, borderWidth: 1, borderColor: Colors.amber },
  kpiNeutral: { backgroundColor: Colors.surfaceMuted },
  kpiBlue: { backgroundColor: Colors.primarySoft },
  kpiText: { ...Typography.caption, color: Colors.textPrimary },
  smallDot: { width: 8, height: 8, borderRadius: 4 },
  prioritySpotlight: {
    backgroundColor: Colors.accentSoft,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.xs,
    borderWidth: 2,
    borderColor: Colors.limeBorder,
  },
  spotlightTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  spotlightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  spotlightBadgeText: {
    ...Typography.label,
    color: Colors.amber,
  },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryDeep,
  },
  countdownText: { ...Typography.label, color: Colors.white },
  spotlightName: { ...Typography.h3, color: Colors.textPrimary },
  spotlightTeam: { ...Typography.body, color: Colors.textSecondary },
  spotlightMeta: { ...Typography.body, color: Colors.textSecondary },
  spotlightMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  metricTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.md,
    backgroundColor: Colors.cardBg,
  },
  metricTagText: { ...Typography.caption, color: Colors.primaryDeep },
  spotlightLink: { ...Typography.label, color: Colors.primaryDeep, marginLeft: 'auto' },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subHeading: { ...Typography.bodyBold, color: Colors.textPrimary },
  emptyBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
  },
  providerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  providerCard: {
    flexGrow: 1,
    flexBasis: '100%',
    minWidth: 240,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.sm,
  },
  providerCardPriority: {
    backgroundColor: Colors.amberSoft,
    borderWidth: 2,
    borderColor: Colors.amber,
  },
  providerCardBusy: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primaryBorder,
  },
  providerCardOffline: {
    opacity: 0.72,
  },
  providerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  providerName: { ...Typography.bodyBold, color: Colors.textPrimary },
  muted: { ...Typography.caption, color: Colors.textSecondary },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  stateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statePriority: { backgroundColor: Colors.cardBg, borderWidth: 1, borderColor: Colors.amber },
  stateReady: { backgroundColor: Colors.successSoft },
  stateBusy: { backgroundColor: Colors.cardBg },
  stateOffline: { backgroundColor: Colors.surface },
  stateText: { ...Typography.caption },
  stateOfflineText: { ...Typography.caption, color: Colors.textMuted },
  cascadeWrap: {
    gap: Spacing.xs,
    paddingTop: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  offerRowPending: {
    backgroundColor: Colors.amberSoft,
    borderColor: Colors.amber,
  },
  offerLineTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  offerPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  offerPillText: { ...Typography.caption },
});
