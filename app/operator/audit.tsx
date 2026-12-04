import { AppButton } from '@/src/components/atoms/AppButton';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { DataTable } from '@/src/components/layout/DataTable';
import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useCopy, useI18n } from '@/src/i18n';
import type { AuditLogEntry, LiveOfferWave } from '@/src/types/rescue';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';

type LogTab = 'audit' | 'offers';
type AuditCategory = 'all' | 'dispatch' | 'rescue' | 'partner' | 'support' | 'account';
type OfferStatusFilter = 'all' | 'pending' | 'accepted' | 'declined' | 'expired' | 'withdrawn';
type DaysFilter = 0 | 1 | 7 | 30;

const COPY = {
  vi: {
    title: 'Nhật ký vận hành',
    intro:
      'Tra cứu tập trung lịch sử thao tác quản trị, vòng đời ca cứu hộ và toàn bộ các lượt chuyển đề nghị điều phối.',
    tabAudit: 'Nhật ký hệ thống',
    tabOffers: 'Chuyển lượt đề nghị',
    searchAuditPlaceholder: 'Tìm người thực hiện, mã đối tượng hoặc mã thao tác...',
    searchOffersPlaceholder: 'Tìm cứu hộ viên, cửa hàng, dịch vụ, khu vực hoặc mã ca...',
    groupLabel: 'Nhóm sự kiện',
    statusLabel: 'Trạng thái đề nghị',
    timeLabel: 'Khoảng thời gian',
    clearFilters: 'Xóa bộ lọc',
    actor: 'Người thực hiện',
    system: 'Hệ thống',
    entity: 'Đối tượng',
    code: 'Mã',
    openCase: 'Mở ca',
    openTicket: 'Mở phiếu',
    expandId: 'Mã đầy đủ',
    collapseId: 'Thu gọn',
    emptyAudit: 'Không có sự kiện nào khớp bộ lọc hiện tại.',
    emptyOffers: 'Không có lượt chuyển đề nghị nào khớp bộ lọc hiện tại.',
    error: 'Không tải được dữ liệu nhật ký.',
    loadMore: 'Tải thêm sự kiện',
    countSuffix: 'bản ghi',
    offeredAt: 'Gửi lúc',
    respondedAt: 'Phản hồi',
    categories: {
      all: 'Tất cả',
      dispatch: 'Điều phối',
      rescue: 'Ca cứu hộ',
      partner: 'Cửa hàng & Thợ',
      support: 'Hỗ trợ & Thông báo',
      account: 'Tài khoản',
    },
    offerStatuses: {
      all: 'Tất cả',
      pending: 'Đang gửi ưu tiên',
      accepted: 'Đã nhận ca',
      declined: 'Đã từ chối',
      expired: 'Hết hạn',
      withdrawn: 'Đã thu hồi',
    },
    days: {
      0: 'Tất cả',
      1: '24 giờ',
      7: '7 ngày',
      30: '30 ngày',
    },
    types: {
      profile: 'Tài khoản',
      provider: 'Cứu hộ viên',
      rescue_team: 'Cửa hàng / Đội',
      team: 'Cửa hàng / Đội',
      rescue_request: 'Ca cứu hộ',
      dispatch_offer: 'Đề nghị nhận ca',
      case_attention_flag: 'Cảnh báo ca',
      service_type: 'Dịch vụ',
      review: 'Đánh giá',
      announcement: 'Thông báo',
      support_ticket: 'Phiếu hỗ trợ',
      incident_report: 'Khiếu nại',
      shop_application: 'Hồ sơ đối tác',
      team_invitation: 'Lời mời nhân sự',
      support_contact: 'Kênh hỗ trợ',
    },
  },
  en: {
    title: 'Operational logs',
    intro:
      'Search administrative actions, rescue case lifecycle events, and exclusive dispatch offer transfer history.',
    tabAudit: 'System events',
    tabOffers: 'Offer transfers',
    searchAuditPlaceholder: 'Search actor, entity ID, or action code...',
    searchOffersPlaceholder: 'Search provider, shop, service, pickup area, or case ID...',
    groupLabel: 'Event group',
    statusLabel: 'Offer status',
    timeLabel: 'Time range',
    clearFilters: 'Reset filters',
    actor: 'Actor',
    system: 'System',
    entity: 'Entity',
    code: 'ID',
    openCase: 'Open case',
    openTicket: 'Open ticket',
    expandId: 'Full ID',
    collapseId: 'Hide ID',
    emptyAudit: 'No operational events match the current filters.',
    emptyOffers: 'No dispatch offer transfers match the current filters.',
    error: 'Could not load operational logs.',
    loadMore: 'Load more events',
    countSuffix: 'records',
    offeredAt: 'Offered',
    respondedAt: 'Responded',
    categories: {
      all: 'All',
      dispatch: 'Dispatch',
      rescue: 'Rescue cases',
      partner: 'Shops & Staff',
      support: 'Support & Alerts',
      account: 'Accounts',
    },
    offerStatuses: {
      all: 'All',
      pending: 'Priority active',
      accepted: 'Accepted',
      declined: 'Declined',
      expired: 'Timed out',
      withdrawn: 'Withdrawn',
    },
    days: {
      0: 'All time',
      1: '24h',
      7: '7 days',
      30: '30 days',
    },
    types: {
      profile: 'Account',
      provider: 'Provider',
      rescue_team: 'Partner shop',
      team: 'Partner shop',
      rescue_request: 'Rescue case',
      dispatch_offer: 'Dispatch offer',
      case_attention_flag: 'Case alert',
      service_type: 'Service',
      review: 'Review',
      announcement: 'Announcement',
      support_ticket: 'Support ticket',
      incident_report: 'Complaint',
      shop_application: 'Shop application',
      team_invitation: 'Staff invitation',
      support_contact: 'Support contact',
    },
  },
} as const;

const AUDIT_CATEGORIES: AuditCategory[] = ['all', 'dispatch', 'rescue', 'partner', 'support', 'account'];
const OFFER_STATUSES: OfferStatusFilter[] = [
  'all',
  'pending',
  'accepted',
  'declined',
  'expired',
  'withdrawn',
];
const DAYS_OPTIONS: DaysFilter[] = [0, 1, 7, 30];

export default function AuditLogScreen() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const c = useCopy(COPY);
  const english = useI18n((state) => state.language === 'en');

  const [tabOverride, setTabOverride] = useState<LogTab | null>(null);
  const [category, setCategory] = useState<AuditCategory>('all');
  const [offerStatus, setOfferStatus] = useState<OfferStatusFilter>('all');
  const [days, setDays] = useState<DaysFilter>(0);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const tab: LogTab = tabOverride ?? (params.tab === 'offers' ? 'offers' : 'audit');
  const setTab = (next: LogTab) => setTabOverride(next);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const pageSize = 30;
  const auditQuery = useInfiniteQuery({
    queryKey: ['rescue', 'audit-logs', category, debouncedSearch, days],
    enabled: tab === 'audit',
    initialPageParam: undefined as { before: string; beforeId: number } | undefined,
    queryFn: ({ pageParam }) =>
      rescueApi.auditLogs(pageParam, pageSize, {
        category,
        search: debouncedSearch || undefined,
        days: days || undefined,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.length < pageSize
        ? undefined
        : lastPage[lastPage.length - 1]
          ? {
              before: lastPage[lastPage.length - 1].createdAt,
              beforeId: lastPage[lastPage.length - 1].id,
            }
          : undefined,
  });

  const offersQuery = useQuery({
    queryKey: ['rescue', 'dispatch-offers-log', offerStatus, debouncedSearch, days],
    enabled: tab === 'offers',
    queryFn: () =>
      rescueApi.dispatchOffers({
        status: offerStatus,
        search: debouncedSearch || undefined,
        days: days || undefined,
        limit: 80,
      }),
  });

  const entries = auditQuery.data?.pages.flatMap((page) => page) ?? [];
  const offers = offersQuery.data ?? [];
  const hasActiveFilter =
    Boolean(debouncedSearch) || days !== 0 || (tab === 'audit' ? category !== 'all' : offerStatus !== 'all');

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setDays(0);
    if (tab === 'audit') setCategory('all');
    else setOfferStatus('all');
  };

  const refreshing = tab === 'audit' ? auditQuery.isRefetching : offersQuery.isRefetching;
  const onRefresh = () => {
    if (tab === 'audit') void auditQuery.refetch();
    else void offersQuery.refetch();
  };

  const openEntityTarget = (entry: AuditLogEntry) => {
    if (!entry.entityId) return;
    if (entry.entityType === 'rescue_request') {
      router.push(`/rescue/${entry.entityId}` as Href);
    } else if (entry.entityType === 'support_ticket') {
      router.push(`/support/${entry.entityId}` as Href);
    }
  };

  const canJumpEntity = (entry: AuditLogEntry) =>
    Boolean(
      entry.entityId && (entry.entityType === 'rescue_request' || entry.entityType === 'support_ticket'),
    );

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScreenHeader title={c.title} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { maxWidth: PageWidths.wide, width: '100%', alignSelf: 'center', padding: 32 },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.intro}>{c.intro}</Text>

        {/* Top-level Segmented Tabs */}
        <View style={styles.tabBar}>
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={c.tabAudit}
            accessibilityState={{ selected: tab === 'audit' }}
            onPress={() => setTab('audit')}
            style={[styles.tabBtn, tab === 'audit' && styles.tabBtnActive]}
          >
            <Ionicons
              name="document-text-outline"
              size={17}
              color={tab === 'audit' ? Colors.white : Colors.primaryDeep}
            />
            <Text style={[styles.tabText, tab === 'audit' && styles.tabTextActive]}>{c.tabAudit}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={c.tabOffers}
            accessibilityState={{ selected: tab === 'offers' }}
            onPress={() => setTab('offers')}
            style={[styles.tabBtn, tab === 'offers' && styles.tabBtnActive]}
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={17}
              color={tab === 'offers' ? Colors.white : Colors.primaryDeep}
            />
            <Text style={[styles.tabText, tab === 'offers' && styles.tabTextActive]}>{c.tabOffers}</Text>
          </Pressable>
        </View>

        {/* Structured Query & Filter Panel */}
        <View style={[styles.filterCard, Shadow.card]}>
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={Colors.textMuted} />
            <TextInput
              accessibilityLabel={tab === 'audit' ? c.searchAuditPlaceholder : c.searchOffersPlaceholder}
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder={tab === 'audit' ? c.searchAuditPlaceholder : c.searchOffersPlaceholder}
              placeholderTextColor={Colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {searchInput ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={c.clearFilters}
                onPress={() => setSearchInput('')}
                style={styles.clearIconBtn}
              >
                <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>{tab === 'audit' ? c.groupLabel : c.statusLabel}</Text>
            <View style={styles.chipRow}>
              {tab === 'audit'
                ? AUDIT_CATEGORIES.map((item) => {
                    const active = category === item;
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={c.categories[item]}
                        onPress={() => setCategory(item)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {c.categories[item]}
                        </Text>
                      </Pressable>
                    );
                  })
                : OFFER_STATUSES.map((item) => {
                    const active = offerStatus === item;
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={c.offerStatuses[item]}
                        onPress={() => setOfferStatus(item)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {c.offerStatuses[item]}
                        </Text>
                      </Pressable>
                    );
                  })}
            </View>
          </View>

          <View style={styles.filterBottomRow}>
            <View style={styles.filterGroupInline}>
              <Text style={styles.filterLabel}>{c.timeLabel}</Text>
              <View style={styles.chipRow}>
                {DAYS_OPTIONS.map((d) => {
                  const active = days === d;
                  return (
                    <Pressable
                      key={d}
                      accessibilityRole="button"
                      accessibilityLabel={c.days[d]}
                      onPress={() => setDays(d)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.days[d]}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.summaryActions}>
              <Text style={styles.countText}>
                {tab === 'audit' ? entries.length : offers.length} {c.countSuffix}
              </Text>
              {hasActiveFilter ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={c.clearFilters}
                  onPress={handleResetFilters}
                  style={styles.resetBtn}
                >
                  <Ionicons name="refresh-outline" size={14} color={Colors.primaryDeep} />
                  <Text style={styles.resetText}>{c.clearFilters}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {/* Tab 1: System Audit Logs */}
        {tab === 'audit' ? (
          <>
            {auditQuery.isLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color={Colors.primary} />
              </View>
            ) : null}
            {auditQuery.isError ? <Text style={styles.error}>{c.error}</Text> : null}
            {!auditQuery.isLoading && !auditQuery.isError && entries.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="filter-outline" size={26} color={Colors.textMuted} />
                <Text style={styles.intro}>{c.emptyAudit}</Text>
              </View>
            ) : null}
            {entries.length > 0 ? (
              <DataTable
                columns={[
                  { title: english ? 'Group' : 'Nhóm', flex: 0.9 },
                  { title: english ? 'Action' : 'Thao tác', flex: 1.8 },
                  { title: english ? 'Actor' : 'Người thực hiện', flex: 1.1 },
                  { title: english ? 'Record' : 'Đối tượng', flex: 1.1 },
                  { title: english ? 'Time' : 'Thời gian', flex: 1.1 },
                ]}
                rows={entries.map((entry) => {
                  const cat = classifyAuditEntry(entry);
                  const tone = categoryTone(cat);
                  const entityLabel =
                    (c.types as Record<string, string>)[entry.entityType] ?? (english ? 'Record' : 'Bản ghi');
                  const jumpable = canJumpEntity(entry);
                  const isExpanded = expandedId === entry.id;
                  const formattedTime = new Date(entry.createdAt).toLocaleString(
                    english ? 'en-GB' : 'vi-VN',
                    { timeZone: 'Asia/Ho_Chi_Minh' },
                  );

                  return {
                    key: entry.id,
                    cells: [
                      <View key="cat" style={[styles.catBadge, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.catBadgeText, { color: tone.fg }]}>{c.categories[cat]}</Text>
                      </View>,
                      <View key="act" style={styles.cellStack}>
                        <Text style={styles.cellBold}>{auditLabel(entry.action, english)}</Text>
                        <Text style={styles.cellCode}>{entry.action}</Text>
                      </View>,
                      entry.actorDisplayName ?? c.system,
                      <View key="ent" style={styles.cellStack}>
                        <Text style={styles.cellBody}>{entityLabel}</Text>
                        {entry.entityId ? (
                          jumpable ? (
                            <Pressable
                              onPress={() => openEntityTarget(entry)}
                              accessibilityRole="button"
                              accessibilityLabel={
                                entry.entityType === 'rescue_request' ? c.openCase : c.openTicket
                              }
                            >
                              <Text style={styles.linkText}>
                                {entry.entityType === 'rescue_request' ? c.openCase : c.openTicket} ·{' '}
                                {entry.entityId.slice(0, 8)}…
                              </Text>
                            </Pressable>
                          ) : (
                            <Text selectable style={styles.cellCode}>
                              {entry.entityId.slice(0, 8)}…
                            </Text>
                          )
                        ) : null}
                      </View>,
                      formattedTime,
                    ],
                    mobile: (
                      <View key={entry.id} style={styles.card}>
                        <View style={styles.cardTopRow}>
                          <View style={[styles.catBadge, { backgroundColor: tone.bg }]}>
                            <Text style={[styles.catBadgeText, { color: tone.fg }]}>{c.categories[cat]}</Text>
                          </View>
                          <Text style={styles.time}>{formattedTime}</Text>
                        </View>
                        <Text style={styles.action}>{auditLabel(entry.action, english)}</Text>
                        <Text style={styles.meta}>
                          {c.actor}:{' '}
                          <Text style={styles.metaStrong}>{entry.actorDisplayName ?? c.system}</Text>
                        </Text>
                        <Text style={styles.meta}>
                          {c.entity}: {entityLabel}
                        </Text>
                        {entry.entityId ? (
                          <View style={styles.cardFootRow}>
                            <Text selectable style={styles.codeText}>
                              {c.code}: {isExpanded ? entry.entityId : `${entry.entityId.slice(0, 8)}…`}
                            </Text>
                            <View style={styles.cardFootActions}>
                              {entry.entityId.length > 8 ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={isExpanded ? c.collapseId : c.expandId}
                                  onPress={() => setExpandedId(isExpanded ? null : entry.id)}
                                >
                                  <Text style={styles.linkText}>
                                    {isExpanded ? c.collapseId : c.expandId}
                                  </Text>
                                </Pressable>
                              ) : null}
                              {jumpable ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={
                                    entry.entityType === 'rescue_request' ? c.openCase : c.openTicket
                                  }
                                  onPress={() => openEntityTarget(entry)}
                                >
                                  <Text style={styles.linkText}>
                                    {entry.entityType === 'rescue_request' ? c.openCase : c.openTicket} →
                                  </Text>
                                </Pressable>
                              ) : null}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ),
                  };
                })}
              />
            ) : null}
            {auditQuery.hasNextPage ? (
              <AppButton
                title={c.loadMore}
                variant="outline"
                loading={auditQuery.isFetchingNextPage}
                onPress={() => void auditQuery.fetchNextPage()}
              />
            ) : null}
          </>
        ) : (
          /* Tab 2: Dispatch Offer Transfer Log */
          <>
            {offersQuery.isLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color={Colors.primary} />
              </View>
            ) : null}
            {offersQuery.isError ? <Text style={styles.error}>{c.error}</Text> : null}
            {!offersQuery.isLoading && !offersQuery.isError && offers.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="swap-horizontal-outline" size={26} color={Colors.textMuted} />
                <Text style={styles.intro}>{c.emptyOffers}</Text>
              </View>
            ) : null}
            {offers.length > 0 ? (
              <DataTable
                columns={[
                  { title: english ? 'Provider & Shop' : 'Cứu hộ viên & Cửa hàng', flex: 1.5 },
                  { title: english ? 'Case & Pickup' : 'Dịch vụ & Điểm đón', flex: 1.5 },
                  { title: english ? 'OSRM Distance / ETA' : 'Quãng đường / ETA', flex: 1.0 },
                  { title: english ? 'Status' : 'Trạng thái', flex: 1.0 },
                  { title: english ? 'Offered / Responded' : 'Thời gian', flex: 1.2 },
                ]}
                rows={offers.map((offer) => {
                  const tone = offerTone(offer.offerStatus);
                  const offeredStr = new Date(offer.offeredAt).toLocaleString(english ? 'en-GB' : 'vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                  });
                  const respondedStr = offer.respondedAt
                    ? new Date(offer.respondedAt).toLocaleTimeString(english ? 'en-GB' : 'vi-VN', {
                        timeZone: 'Asia/Ho_Chi_Minh',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : null;
                  const distanceText = `${(offer.roadDistanceM / 1000).toFixed(1)} km · ${Math.max(1, Math.ceil(offer.etaSeconds / 60))} ${english ? 'min' : 'phút'}`;

                  return {
                    key: offer.offerId,
                    cells: [
                      <View key="prov" style={styles.cellStack}>
                        <Text style={styles.cellBold}>{offer.providerName}</Text>
                        <Text style={styles.cellCode}>{offer.teamName}</Text>
                      </View>,
                      <View key="req" style={styles.cellStack}>
                        <Text style={styles.cellBody}>{offer.serviceLabel}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${c.openCase} ${offer.pickupAreaLabel || offer.requestId}`}
                          onPress={() => router.push(`/rescue/${offer.requestId}` as Href)}
                        >
                          <Text style={styles.linkText} numberOfLines={1}>
                            {offer.pickupAreaLabel || offer.requestId.slice(0, 8)} →
                          </Text>
                        </Pressable>
                      </View>,
                      distanceText,
                      <View key="st" style={[styles.catBadge, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.catBadgeText, { color: tone.fg }]}>
                          {c.offerStatuses[offer.offerStatus]}
                        </Text>
                      </View>,
                      <View key="tm" style={styles.cellStack}>
                        <Text style={styles.cellBody}>{offeredStr}</Text>
                        {respondedStr ? (
                          <Text style={styles.cellCode}>
                            {c.respondedAt}: {respondedStr}
                          </Text>
                        ) : null}
                      </View>,
                    ],
                    mobile: (
                      <Pressable
                        key={offer.offerId}
                        accessibilityRole="button"
                        accessibilityLabel={`${offer.providerName} ${c.offerStatuses[offer.offerStatus]}`}
                        onPress={() => router.push(`/rescue/${offer.requestId}` as Href)}
                        style={styles.card}
                      >
                        <View style={styles.cardTopRow}>
                          <View style={[styles.catBadge, { backgroundColor: tone.bg }]}>
                            <Text style={[styles.catBadgeText, { color: tone.fg }]}>
                              {c.offerStatuses[offer.offerStatus]}
                            </Text>
                          </View>
                          <Text style={styles.time}>{offeredStr}</Text>
                        </View>
                        <Text style={styles.action}>
                          {offer.providerName} ({offer.teamName})
                        </Text>
                        <Text style={styles.meta}>
                          {offer.serviceLabel} · {offer.pickupAreaLabel || offer.requestId.slice(0, 8)}
                        </Text>
                        <View style={styles.cardFootRow}>
                          <Text style={styles.codeText}>
                            {distanceText}
                            {respondedStr ? ` · ${c.respondedAt} ${respondedStr}` : ''}
                          </Text>
                          <Text style={styles.linkText}>{c.openCase} →</Text>
                        </View>
                      </Pressable>
                    ),
                  };
                })}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function classifyAuditEntry(entry: AuditLogEntry): Exclude<AuditCategory, 'all'> {
  if (
    entry.entityType === 'dispatch_offer' ||
    entry.action.startsWith('dispatch.') ||
    entry.action.startsWith('offer.') ||
    entry.action === 'provider.available' ||
    entry.action === 'provider.unavailable' ||
    entry.action === 'request.provider_start_timeout'
  ) {
    return 'dispatch';
  }
  if (
    entry.entityType === 'rescue_request' ||
    entry.entityType === 'case_attention_flag' ||
    entry.entityType === 'review'
  ) {
    return 'rescue';
  }
  if (
    entry.entityType === 'rescue_team' ||
    entry.entityType === 'provider' ||
    entry.entityType === 'shop_application' ||
    entry.entityType === 'team_invitation' ||
    entry.entityType === 'service_type'
  ) {
    return 'partner';
  }
  if (
    entry.entityType === 'support_ticket' ||
    entry.entityType === 'incident_report' ||
    entry.entityType === 'announcement' ||
    entry.entityType === 'support_contact'
  ) {
    return 'support';
  }
  return 'account';
}

function categoryTone(category: Exclude<AuditCategory, 'all'>): { bg: string; fg: string } {
  switch (category) {
    case 'dispatch':
      return { bg: Colors.amberSoft, fg: Colors.amber };
    case 'rescue':
      return { bg: Colors.primarySoft, fg: Colors.primaryDeep };
    case 'partner':
      return { bg: Colors.tealSoft, fg: Colors.teal };
    case 'support':
      return { bg: Colors.indigoSoft, fg: Colors.indigo };
    case 'account':
      return { bg: Colors.surface, fg: Colors.textSecondary };
  }
}

function offerTone(status: LiveOfferWave['offerStatus']): { bg: string; fg: string } {
  switch (status) {
    case 'pending':
      return { bg: Colors.amberSoft, fg: Colors.amber };
    case 'accepted':
      return { bg: Colors.successSoft, fg: Colors.success };
    case 'declined':
      return { bg: Colors.errorSoft, fg: Colors.error };
    case 'expired':
      return { bg: Colors.warningSoft, fg: Colors.warning };
    case 'withdrawn':
      return { bg: Colors.surface, fg: Colors.textSecondary };
  }
}

function auditLabel(action: string, en: boolean): string {
  const labels: Record<string, [string, string]> = {
    // Dispatch & Offers
    'offer.accepted': ['Cứu hộ viên nhận đề nghị', 'Offer accepted'],
    'offer.declined': ['Cứu hộ viên từ chối đề nghị', 'Offer declined'],
    'dispatch.retry': ['Quản trị tìm lại cứu hộ viên', 'Admin dispatch retried'],
    'dispatch.reassign': ['Quản trị điều phối lại ca', 'Admin case reassigned'],
    'dispatch.customer_retry': ['Khách yêu cầu tìm lại thợ', 'Customer dispatch retried'],
    'provider.available': ['Cứu hộ viên bật sẵn sàng', 'Provider went online'],
    'provider.unavailable': ['Cứu hộ viên tắt sẵn sàng', 'Provider went offline'],
    'request.provider_start_timeout': ['Quá hạn bắt đầu di chuyển', 'Provider start timed out'],
    // Rescue cases & quotes
    'request.created': ['Tạo yêu cầu cứu hộ', 'Rescue request created'],
    'request.start_travel': ['Bắt đầu di chuyển tới khách', 'Started travel to customer'],
    'request.mark_arrived': ['Báo đã gặp khách', 'Arrived at customer'],
    'request.start_work': ['Bắt đầu xử lý sự cố', 'Started rescue work'],
    'request.complete': ['Hoàn tất ca cứu hộ', 'Rescue case completed'],
    'request.cancel': ['Hủy ca cứu hộ', 'Rescue case cancelled'],
    'request.cancelled_by_customer': ['Khách hàng hủy ca', 'Cancelled by customer'],
    'request.cancelled_by_admin': ['Quản trị viên hủy ca', 'Cancelled by admin'],
    'request.destination.updated': ['Cập nhật điểm giao xe', 'Destination updated'],
    'request.provider_withdrew.searching': ['Thợ trả ca (điều phối lại)', 'Provider withdrew (re-searching)'],
    'request.provider_withdrew.needs_dispatch': [
      'Thợ trả ca (cần điều phối)',
      'Provider withdrew (needs dispatch)',
    ],
    'quote.submitted': ['Gửi báo giá sửa chữa', 'Repair quote submitted'],
    'quote.approve': ['Khách duyệt báo giá', 'Quote approved'],
    'quote.reject': ['Khách từ chối báo giá', 'Quote rejected'],
    'attention.resolved': ['Xử lý cảnh báo ca', 'Case alert resolved'],
    'review.saved': ['Gửi / cập nhật đánh giá', 'Review saved'],
    'review.deleted': ['Xóa đánh giá', 'Review deleted'],
    'review.hidden': ['Ẩn đánh giá', 'Review hidden'],
    'review.restored': ['Hiện lại đánh giá', 'Review restored'],
    // Partners & Staff
    'team.created': ['Tạo cửa hàng đối tác', 'Partner shop created'],
    'team.details_updated': ['Cập nhật thông tin cửa hàng', 'Shop details updated'],
    'team.location.updated': ['Cập nhật vị trí cửa hàng', 'Shop location updated'],
    'team.verification.updated': ['Cập nhật hồ sơ xác minh', 'Verification updated'],
    'team.capabilities.updated': ['Cập nhật dịch vụ của đội', 'Team services updated'],
    'team.working_hours.updated': ['Cập nhật lịch trực 7 ngày', 'Working hours updated'],
    'team.representative.transferred': ['Chuyển quyền đại diện cửa hàng', 'Representative transferred'],
    'team.status.verified': ['Xác minh cửa hàng đối tác', 'Shop verified'],
    'team.status.suspended': ['Đình chỉ cửa hàng đối tác', 'Shop suspended'],
    'team.status.pending': ['Đưa cửa hàng về chờ duyệt', 'Shop set to pending'],
    'shop.application.created': ['Gửi hồ sơ đăng ký đối tác', 'Shop application submitted'],
    'shop.application.approved': ['Duyệt hồ sơ đăng ký đối tác', 'Shop application approved'],
    'shop.application.rejected': ['Từ chối hồ sơ đối tác', 'Shop application rejected'],
    'team.invitation.sent': ['Gửi lời mời nhân sự', 'Staff invitation sent'],
    'team.invitation.accepted': ['Nhân sự chấp nhận lời mời', 'Staff invitation accepted'],
    'team.invitation.declined': ['Nhân sự từ chối lời mời', 'Staff invitation declined'],
    'team.invitation.revoked': ['Thu hồi lời mời nhân sự', 'Staff invitation revoked'],
    'team.member.removed': ['Gỡ cứu hộ viên khỏi đội', 'Provider removed from team'],
    'provider.assigned': ['Thêm cứu hộ viên vào đội', 'Provider assigned to team'],
    'provider.details_updated': ['Sửa thông tin cứu hộ viên', 'Provider details updated'],
    'provider.review.active': ['Duyệt tài khoản cứu hộ viên', 'Provider approved'],
    'provider.review.rejected': ['Từ chối tài khoản cứu hộ viên', 'Provider rejected'],
    'provider.status.active': ['Kích hoạt cứu hộ viên', 'Provider activated'],
    'provider.status.suspended': ['Tạm khóa cứu hộ viên', 'Provider suspended'],
    'provider.status.left': ['Cứu hộ viên rời đội', 'Provider marked left'],
    'quality.warning.issued': ['Gửi cảnh báo chất lượng đội', 'Quality warning issued'],
    'quality.alert.resolved': ['Đóng cảnh báo chất lượng', 'Quality alert resolved'],
    'service_type.created': ['Thêm loại dịch vụ', 'Service type created'],
    'service_type.updated': ['Cập nhật loại dịch vụ', 'Service type updated'],
    // Support, Incidents & Announcements
    'support.created': ['Tạo phiếu hỗ trợ', 'Support ticket created'],
    'support.live_chat_opened': ['Mở phiên chat hỗ trợ', 'Live chat session opened'],
    'support.replied': ['Phản hồi hỗ trợ', 'Support replied'],
    'support.internal_note': ['Ghi chú nội bộ hỗ trợ', 'Internal support note'],
    'support.resolved': ['Đóng phiếu hỗ trợ (đã xử lý)', 'Support ticket resolved'],
    'support.dismissed': ['Đóng phiếu hỗ trợ (bác bỏ)', 'Support ticket dismissed'],
    'support.deleted': ['Xóa hội thoại / phiếu hỗ trợ', 'Support conversation deleted'],
    'support.requested': ['Yêu cầu hỗ trợ trong ca', 'In-case support requested'],
    'support_contact.updated': ['Cập nhật kênh liên hệ tổng đài', 'Support contact updated'],
    'incident.reported': ['Báo cáo khiếu nại sự cố', 'Complaint reported'],
    'incident.resolved': ['Giải quyết khiếu nại', 'Complaint resolved'],
    'incident.dismissed': ['Bác bỏ khiếu nại', 'Complaint dismissed'],
    'announcement.published': ['Phát thông báo chung', 'Announcement published'],
    'announcement.withdrawn': ['Thu hồi thông báo chung', 'Announcement withdrawn'],
    // Accounts
    'account.deletion_requested': ['Yêu cầu xóa tài khoản', 'Account deletion requested'],
    'account.deleted': ['Xóa tài khoản (giữ lịch sử ca)', 'Account deleted (history kept)'],
    'account.details_updated': ['Cập nhật thông tin tài khoản', 'Account details updated'],
    'account.lookup': ['Tra cứu tài khoản', 'Account lookup'],
    'profile.role.admin': ['Cấp quyền quản trị viên', 'Admin role granted'],
    'profile.role.customer': ['Thu hồi quyền quản trị viên', 'Admin role revoked'],
    'push_devices.revoked_all': ['Thu hồi thiết bị nhận thông báo', 'Notification devices revoked'],
  };
  if (labels[action]) return labels[action][en ? 1 : 0];
  if (action.startsWith('request.attention.')) {
    return en ? 'System case attention alert' : 'Hệ thống phát cảnh báo ca';
  }
  return en ? `Operational event (${action})` : `Sự kiện vận hành (${action})`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  intro: { ...Typography.body, color: Colors.textSecondary },
  error: { ...Typography.body, color: Colors.error },
  centerBox: { paddingVertical: Spacing.xl, alignItems: 'center' },
  emptyCard: {
    padding: Spacing.xl,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.cardBg,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
  },
  tabBtnActive: {
    backgroundColor: Colors.primaryDeep,
  },
  tabText: {
    ...Typography.label,
    color: Colors.primaryDeep,
  },
  tabTextActive: {
    color: Colors.white,
  },
  filterCard: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.sm,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: Spacing.sm,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
    paddingVertical: 6,
  },
  clearIconBtn: { padding: 4 },
  filterGroup: { gap: 6 },
  filterGroupInline: { gap: 6, flex: 1, minWidth: 220 },
  filterLabel: { ...Typography.caption, color: Colors.textMuted, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.primaryDeep,
    borderColor: Colors.primaryDeep,
  },
  chipText: { ...Typography.caption, color: Colors.textPrimary },
  chipTextActive: { color: Colors.white, fontWeight: '600' },
  filterBottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  summaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  countText: { ...Typography.caption, color: Colors.textMuted },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
  },
  resetText: { ...Typography.caption, color: Colors.primaryDeep, fontWeight: '600' },
  catBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  catBadgeText: { ...Typography.caption, fontWeight: '600' },
  cellStack: { gap: 2 },
  cellBold: { ...Typography.bodyBold, color: Colors.textPrimary, fontSize: 13 },
  cellBody: { ...Typography.body, color: Colors.textPrimary, fontSize: 13 },
  cellCode: { ...Typography.caption, color: Colors.textMuted },
  card: {
    padding: Spacing.md,
    gap: 6,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.cardBg,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  action: { ...Typography.bodyBold, color: Colors.textPrimary },
  meta: { ...Typography.caption, color: Colors.textSecondary },
  metaStrong: { color: Colors.textPrimary, fontWeight: '600' },
  time: { ...Typography.caption, color: Colors.textMuted },
  codeText: { ...Typography.caption, color: Colors.textMuted, flex: 1 },
  cardFootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  cardFootActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  linkText: { ...Typography.caption, color: Colors.primary, fontWeight: '600' },
});
