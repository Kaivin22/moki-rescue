import { ContentDialog } from '@/src/components/atoms/ConfirmDialog';
import { RescueSectionScreen, type RescueSection } from '@/src/features/rescue/screens/RescueSectionScreen';
import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { NavigationCard } from '@/src/components/atoms/NavigationCard';
import { useI18n } from '@/src/i18n';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import {
  RescueJourney,
  JourneyTimeline,
  journeyStyles,
} from '@/src/features/rescue/components/details/RescueJourney';
import { ApiClientError, isRescueConnectionError } from '@/src/features/rescue/api/client';
import { DispatchSupportEntry, useOpenDispatchSupport } from '@/src/features/support/DispatchSupport';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import {
  CancellationSummary,
  OperationalCancellationPanel,
} from '@/src/features/rescue/components/details/CancellationPanels';
import { CustomerRescueActions } from '@/src/features/rescue/components/details/CustomerRescueActions';
import { ProviderRescueActions } from '@/src/features/rescue/components/details/ProviderRescueActions';
import { OperatorCompletionPanel } from '@/src/features/rescue/components/details/OperatorCompletionPanel';
import { RescueMapSection } from '@/src/features/rescue/components/details/RescueMapSection';
import { RescueOverview } from '@/src/features/rescue/components/details/RescueOverview';
import { useRescueDetailsCopy } from '@/src/features/rescue/components/details/rescueDetailsCopy';
import { rescueDetailsStyles as styles } from '@/src/features/rescue/components/details/rescueDetailsStyles';
import { useDispatchRetry, useSupportAction } from '@/src/features/rescue/hooks/useRescueActions';
import { useRescuePermissions } from '@/src/features/rescue/hooks/useRescuePermissions';
import { useRequest, useRoadRoute, useProviderTracking } from '@/src/features/rescue/hooks/useRescueQueries';
import { LiveTrackingStatus } from '@/src/features/rescue/components/LiveTrackingStatus';
import { rescueMapRegion } from '@/src/features/rescue/services/rescueDetailsPolicy';
import { isLiveStatus } from '@/src/features/rescue/status';
import { useAuthStore } from '@/src/stores/authStore';

export default function RescueDetailsScreen() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const {
    panel: routePanel,
    reportId: routeReport,
    id = '',
  } = useLocalSearchParams<{ id: string; panel?: string; reportId?: string }>();
  const insets = useSafeAreaInsets();
  const profile = useAuthStore((state) => state.profile);
  const [panel, setPanel] = useState<RescueSection | null>(
    ['quote', 'timeline', 'incidents', 'incident-new', 'incident'].includes(routePanel ?? '')
      ? (routePanel as RescueSection)
      : null,
  );
  const [reportId, setReportId] = useState<string | undefined>(routeReport);
  const openPanel = (section: RescueSection, report?: string) => {
    setPanel(section);
    setReportId(report);
  };
  const requestQuery = useRequest(id);
  const request = requestQuery.data;
  const role = profile?.role ?? 'customer';
  const permissions = useRescuePermissions(role, profile?.id, request);
  const providerLocation = request?.providerLocation ?? null;
  const tracking = useProviderTracking(id, request?.status === 'en_route');
  const route = useRoadRoute(
    id,
    Boolean(request?.assignedProviderId && providerLocation && request && isLiveStatus(request.status)),
    request?.assignedProviderId,
    providerLocation?.recordedAt,
  );
  const dispatchRetry = useDispatchRetry(id, role, request?.status, requestQuery.refetch);
  const support = useSupportAction(id);
  const openSupport = useOpenDispatchSupport();
  const [screenMessage, setScreenMessage] = useState<string | null>(null);
  const [outcomePopup, setOutcomePopup] = useState<'completed' | 'cancelled' | null>(null);
  const [withdrawalDismissedVersion, setWithdrawalDismissedVersion] = useState<number | null>(null);
  const [cancellingWithdrawal, setCancellingWithdrawal] = useState(false);
  const prevStatusRef = useRef<string | undefined>(undefined);
  const c = useRescueDetailsCopy();
  const en = useI18n((s) => s.language === 'en');
  const region = useMemo(() => rescueMapRegion(request, providerLocation), [providerLocation, request]);

  useEffect(() => {
    const status = request?.status;
    if (!status) return;
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (
      role === 'customer' &&
      prev &&
      prev !== status &&
      (status === 'completed' || status === 'cancelled')
    ) {
      setOutcomePopup(status);
    }
  }, [request?.status, role]);

  const retryDispatch = async () => {
    setScreenMessage(null);
    try {
      await dispatchRetry.mutateAsync();
    } catch (error) {
      setScreenMessage(error instanceof ApiClientError ? error.message : c.retryError);
    }
  };

  const requestDispatchSupport = async () => {
    setScreenMessage(null);
    try {
      await support.mutateAsync('no_provider');
      setScreenMessage(c.supportRequested);
    } catch (error) {
      setScreenMessage(error instanceof ApiClientError ? error.message : c.supportError);
    }
  };

  const callHotlineForWithdrawal = async () => {
    setScreenMessage(null);
    if (request) setWithdrawalDismissedVersion(request.version);
    await support.mutateAsync('no_provider').catch(() => undefined);
    openSupport?.('general');
  };

  const cancelAfterWithdrawal = async () => {
    if (!request || cancellingWithdrawal) return;
    setCancellingWithdrawal(true);
    setScreenMessage(null);
    try {
      await rescueApi.cancel(id, {
        reasonCode: 'provider_unavailable',
        note: en
          ? 'Customer cancelled after en-route provider withdrew.'
          : 'Khách chọn hủy ca sau khi cứu hộ viên hủy chuyến đang di chuyển.',
        expectedVersion: request.version,
      });
      await requestQuery.refetch();
    } catch (error) {
      setScreenMessage(error instanceof ApiClientError ? error.message : c.cancelError);
    } finally {
      setCancellingWithdrawal(false);
    }
  };

  if (requestQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }
  if (requestQuery.isError || !request) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{c.loadError}</Text>
        {role === 'customer' &&
          (requestQuery.fetchStatus === 'paused' || isRescueConnectionError(requestQuery.error)) && (
            <DispatchSupportEntry connection />
          )}
        <AppButton
          title={c.back}
          variant="outline"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'))}
          style={styles.smallButton}
        />
      </View>
    );
  }

  const closed = ['completed', 'cancelled', 'no_provider'].includes(request.status);
  const caseActions =
    (permissions.showCustomerActions && !['completed', 'cancelled'].includes(request.status)) ||
    (permissions.showProviderActions && !closed) ? (
      <View style={journeyStyles.card}>
        <Text style={journeyStyles.section}>{en ? 'Case actions' : 'Xử lý ca'}</Text>
        {permissions.showCustomerActions && request.status === 'awaiting_quote' && request.currentQuote ? (
          <>
            <Text style={journeyStyles.body}>{request.currentQuote.description}</Text>
            <Text style={journeyStyles.metricValue}>
              {request.currentQuote.amountVnd.toLocaleString(en ? 'en-US' : 'vi-VN')} đ
            </Text>
          </>
        ) : null}
        {permissions.showCustomerActions ? (
          <CustomerRescueActions
            request={request}
            onReportIncident={request.assignedProviderId ? () => openPanel('incidents') : undefined}
          />
        ) : null}
        {permissions.showProviderActions ? <ProviderRescueActions request={request} compact /> : null}
      </View>
    ) : null;

  const hasProviderWithdrawal =
    role === 'customer' &&
    request.status === 'needs_dispatch' &&
    Boolean(request.providerWithdrawalReason?.trim());
  const showWithdrawalPopup = hasProviderWithdrawal && withdrawalDismissedVersion !== request.version;

  const isOperationalFailure = request.status === 'cancelled' && request.cancellationStage === 'operational';
  const resultBanner =
    request.status === 'completed' || request.status === 'cancelled' ? (
      <View
        accessibilityRole="alert"
        style={[
          trackingStyles.resultCard,
          Shadow.elevated,
          request.status === 'completed' ? trackingStyles.resultSuccess : trackingStyles.resultFailure,
        ]}
      >
        <View style={trackingStyles.resultHeader}>
          <View
            style={[
              trackingStyles.resultIcon,
              {
                backgroundColor: request.status === 'completed' ? Colors.success : Colors.error,
              },
            ]}
          >
            <Ionicons
              name={request.status === 'completed' ? 'checkmark-circle' : 'close-circle'}
              size={28}
              color={Colors.white}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text
              style={[
                trackingStyles.resultTitle,
                { color: request.status === 'completed' ? Colors.success : Colors.error },
              ]}
            >
              {request.status === 'completed'
                ? en
                  ? 'Rescue completed'
                  : 'Ca cứu hộ đã hoàn thành'
                : isOperationalFailure
                  ? en
                    ? 'Rescue not completed'
                    : 'Ca cứu hộ không hoàn thành'
                  : en
                    ? 'Rescue cancelled'
                    : 'Ca cứu hộ đã hủy'}
            </Text>
            <Text style={trackingStyles.resultBody}>
              {request.status === 'completed'
                ? role === 'customer'
                  ? en
                    ? 'Your rescue provider confirmed this case is completed. You can rate the provider or send a complaint to the administrator if needed.'
                    : 'Cứu hộ viên đã xác nhận hoàn thành ca cứu hộ. Bạn có thể đánh giá cứu hộ viên hoặc gửi khiếu nại cho quản trị viên nếu có vấn đề.'
                  : en
                    ? 'This rescue case is closed as completed.'
                    : 'Ca cứu hộ đã được đóng ở trạng thái hoàn thành.'
                : isOperationalFailure
                  ? role === 'customer'
                    ? en
                      ? 'The rescue provider confirmed this case could not be completed. See the reason below, report an issue to the admin, or create a new request.'
                      : 'Cứu hộ viên đã xác nhận không thể hoàn thành ca. Xem lý do bên dưới, gửi khiếu nại cho quản trị viên hoặc tạo yêu cầu cứu hộ mới.'
                    : en
                      ? 'This case was closed as not completed.'
                      : 'Ca cứu hộ đã được kết thúc ở trạng thái không hoàn thành.'
                  : en
                    ? 'This rescue request has been cancelled.'
                    : 'Yêu cầu cứu hộ này đã được hủy.'}
            </Text>
          </View>
        </View>
        {request.status === 'cancelled' && request.cancellationReason?.trim() ? (
          <View style={trackingStyles.resultReasonBox}>
            <Text style={trackingStyles.resultReasonLabel}>
              {en ? 'Recorded reason' : 'Lý do được ghi nhận'}
            </Text>
            <Text selectable style={trackingStyles.resultReasonText}>
              {request.cancellationReason}
            </Text>
          </View>
        ) : null}
        {role === 'customer' ? (
          <View style={trackingStyles.resultActions}>
            {request.status === 'completed' ? (
              <AppButton
                title={request.review ? c.editReview : en ? 'Rate provider' : 'Đánh giá cứu hộ viên'}
                leftIcon="star-outline"
                onPress={() => router.push(`/rescue/${id}/review` as Href)}
              />
            ) : (
              <AppButton
                title={en ? 'Request a new rescue' : 'Tạo yêu cầu cứu hộ mới'}
                leftIcon="shield-checkmark-outline"
                onPress={() => router.replace('/(tabs)/request')}
              />
            )}
            {request.assignedProviderId ? (
              <AppButton
                title={en ? 'Send complaint to admin' : 'Gửi khiếu nại cho quản trị viên'}
                leftIcon="flag-outline"
                variant="outline"
                onPress={() => openPanel('incidents')}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    ) : null;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[trackingStyles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          style={trackingStyles.back}
          accessibilityRole="button"
          accessibilityLabel={c.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'))}
        >
          <Ionicons name="chevron-back" size={23} color={Colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={trackingStyles.headerTitle}>
          {en ? 'Rescue progress' : 'Theo dõi cứu hộ'}
        </Text>
        <View style={trackingStyles.backSpace} />
      </View>
      <ScrollView
        contentContainerStyle={[
          trackingStyles.content,
          desktop && { width: '100%', maxWidth: PageWidths.wide, alignSelf: 'center', paddingHorizontal: 32 },
          { paddingBottom: insets.bottom + Spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: desktop ? 'row' : 'column', gap: 24, alignItems: 'stretch' }}>
          <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
            {hasProviderWithdrawal ? (
              <View
                accessibilityRole="alert"
                style={[trackingStyles.resultCard, Shadow.elevated, trackingStyles.resultFailure]}
              >
                <View style={trackingStyles.resultHeader}>
                  <View style={[trackingStyles.resultIcon, { backgroundColor: Colors.error }]}>
                    <Ionicons name="alert-circle" size={28} color={Colors.white} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text style={[trackingStyles.resultTitle, { color: Colors.error }]}>
                      {en ? 'Your rescue provider cancelled the trip' : 'Cứu hộ viên đã hủy chuyến'}
                    </Text>
                    <Text style={trackingStyles.resultBody}>
                      {en
                        ? 'The en-route provider cannot continue. Choose how you would like to proceed.'
                        : 'Cứu hộ viên đang di chuyển đã hủy ca. Hãy xem lý do bên dưới và chọn phương án xử lý.'}
                    </Text>
                  </View>
                </View>
                <View style={trackingStyles.resultReasonBox}>
                  <Text style={trackingStyles.resultReasonLabel}>
                    {en ? 'Reason from rescue provider' : 'Lý do cứu hộ viên hủy'}
                  </Text>
                  <Text selectable style={trackingStyles.resultReasonText}>
                    {request.providerWithdrawalReason}
                  </Text>
                </View>
                <View style={trackingStyles.resultActions}>
                  <AppButton
                    title={en ? 'Find another rescue provider' : 'Gọi lại cứu hộ viên khác'}
                    leftIcon="refresh-outline"
                    loading={dispatchRetry.isPending}
                    onPress={() => void retryDispatch()}
                  />
                  <AppButton
                    title={en ? 'Call support hotline' : 'Gọi tổng đài hỗ trợ'}
                    leftIcon="call-outline"
                    variant="outline"
                    loading={support.isPending}
                    onPress={() => void callHotlineForWithdrawal()}
                  />
                  <AppButton
                    title={en ? 'Cancel rescue request' : 'Hủy ca cứu hộ'}
                    leftIcon="close-circle-outline"
                    variant="destructive"
                    loading={cancellingWithdrawal}
                    onPress={() => void cancelAfterWithdrawal()}
                  />
                </View>
              </View>
            ) : null}
            {resultBanner}
            <RescueJourney request={request} role={role} />
            {request.status === 'en_route' && role === 'customer' && (
              <LiveTrackingStatus data={tracking.data} failed={tracking.isError} />
            )}
            {caseActions}
            {screenMessage ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {screenMessage}
              </Text>
            ) : null}
            <RescueOverview
              request={request}
              role={role}
              showAttention={permissions.showAttention}
              retryingDispatch={dispatchRetry.isPending}
              requestingSupport={support.isPending}
              onRetryDispatch={() => void retryDispatch()}
              onRequestSupport={() => void requestDispatchSupport()}
              compact
            />
            {request.currentQuote ? (
              <NavigationCard
                title={en ? 'View quote' : 'Xem chi tiết báo giá'}
                description={`${request.currentQuote.amountVnd.toLocaleString(en ? 'en-US' : 'vi-VN')} VND`}
                icon="receipt-outline"
                onPress={() => openPanel('quote')}
              />
            ) : null}
            {request.status === 'cancelled' ? <CancellationSummary request={request} role={role} /> : null}
            {request.status === 'completed' && request.review && role !== 'customer' ? (
              <View style={journeyStyles.card}>
                <Text style={journeyStyles.section}>{en ? 'Customer feedback' : 'Đánh giá của khách'}</Text>
                <Text style={journeyStyles.metricValue}>{request.review.rating}/5</Text>
                <Text selectable style={journeyStyles.body}>
                  {request.review.comment?.trim() ||
                    (en ? 'No written comment.' : 'Khách không để lại nhận xét.')}
                </Text>
              </View>
            ) : null}
            {permissions.showReview ? (
              <NavigationCard
                title={request.review ? c.editReview : c.review}
                description={en ? 'Optional — you may skip this.' : 'Không bắt buộc — bạn có thể bỏ qua.'}
                icon="star-outline"
                onPress={() => router.push(`/rescue/${id}/review` as Href)}
              />
            ) : null}
            {permissions.showIncident ? (
              <NavigationCard
                title={c.incidentTitle}
                icon="flag-outline"
                onPress={() => openPanel('incidents')}
              />
            ) : null}
            <JourneyTimeline request={request} onOpen={() => openPanel('timeline')} />
          </View>
          <View style={desktop ? { width: '48%', gap: 16 } : { gap: 16 }}>
            <View style={journeyStyles.card}>
              <View style={journeyStyles.metaRow}>
                <Text style={journeyStyles.section}>{en ? 'Meeting point' : 'Điểm cứu hộ'}</Text>
                <Pressable
                  style={journeyStyles.more}
                  accessibilityRole="button"
                  accessibilityLabel={en ? 'Full map' : 'Mở bản đồ'}
                  onPress={() => router.push(`/rescue/${id}/map`)}
                >
                  <Text style={journeyStyles.moreText}>{en ? 'Full map' : 'Mở bản đồ'}</Text>
                </Pressable>
              </View>
              <Text style={journeyStyles.body}>{request.pickupAreaLabel}</Text>
              <RescueMapSection
                request={request}
                providerLocation={providerLocation}
                route={route.data}
                region={region}
                insetTop={0}
                embedded
              />
            </View>
            {permissions.isAssignedProvider &&
            (request.status === 'assigned' || request.status === 'en_route') ? (
              <OperationalCancellationPanel
                request={request}
                actorLabel={c.provider}
                reasonCode="provider_unavailable"
                providerWithdrawal
              />
            ) : null}
            {permissions.isStaff ? <OperatorCompletionPanel request={request} /> : null}
            {permissions.isStaff ? (
              <OperationalCancellationPanel request={request} actorLabel={c.admin} reasonCode="other" />
            ) : null}
            {permissions.showStaffRetry ? (
              <AppButton
                title={c.retry}
                loading={dispatchRetry.isPending}
                onPress={() => void retryDispatch()}
              />
            ) : null}
          </View>
        </View>
      </ScrollView>
      {showWithdrawalPopup ? (
        <ContentDialog
          visible
          title={en ? 'Your rescue provider cancelled the trip' : 'Cứu hộ viên đã hủy chuyến'}
          onClose={() => setWithdrawalDismissedVersion(request.version)}
        >
          <View style={{ gap: 16 }}>
            <View style={trackingStyles.resultHeader}>
              <View style={[trackingStyles.resultIcon, { backgroundColor: Colors.error }]}>
                <Ionicons name="alert-circle" size={28} color={Colors.white} />
              </View>
              <Text style={[trackingStyles.resultBody, { flex: 1 }]}>
                {en
                  ? 'The provider who was on the way could not continue your rescue. Please review the reason below and choose your next step.'
                  : 'Cứu hộ viên đang di chuyển đến bạn đã hủy chuyến. Hãy xem lý do bên dưới và chọn phương án xử lý.'}
              </Text>
            </View>
            <View style={trackingStyles.resultReasonBox}>
              <Text style={trackingStyles.resultReasonLabel}>
                {en ? 'Reason from rescue provider' : 'Lý do cứu hộ viên hủy'}
              </Text>
              <Text selectable style={trackingStyles.resultReasonText}>
                {request.providerWithdrawalReason}
              </Text>
            </View>
            {screenMessage ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {screenMessage}
              </Text>
            ) : null}
            <AppButton
              title={en ? 'Find another rescue provider' : 'Gọi lại cứu hộ viên khác'}
              leftIcon="refresh-outline"
              loading={dispatchRetry.isPending}
              onPress={() => void retryDispatch()}
            />
            <AppButton
              title={en ? 'Call support hotline' : 'Gọi tổng đài hỗ trợ'}
              leftIcon="call-outline"
              variant="outline"
              loading={support.isPending}
              onPress={() => void callHotlineForWithdrawal()}
            />
            <AppButton
              title={en ? 'Cancel rescue request' : 'Hủy ca cứu hộ'}
              leftIcon="close-circle-outline"
              variant="destructive"
              loading={cancellingWithdrawal}
              onPress={() => void cancelAfterWithdrawal()}
            />
          </View>
        </ContentDialog>
      ) : null}
      {outcomePopup && (
        <ContentDialog
          visible
          title={
            outcomePopup === 'completed'
              ? en
                ? 'Rescue completed'
                : 'Ca cứu hộ đã hoàn thành'
              : en
                ? 'Rescue not completed'
                : 'Ca cứu hộ không hoàn thành'
          }
          onClose={() => setOutcomePopup(null)}
        >
          <View style={{ gap: 16 }}>
            <View style={trackingStyles.resultHeader}>
              <View
                style={[
                  trackingStyles.resultIcon,
                  { backgroundColor: outcomePopup === 'completed' ? Colors.success : Colors.error },
                ]}
              >
                <Ionicons
                  name={outcomePopup === 'completed' ? 'checkmark-circle' : 'close-circle'}
                  size={28}
                  color={Colors.white}
                />
              </View>
              <Text style={[trackingStyles.resultBody, { flex: 1 }]}>
                {outcomePopup === 'completed'
                  ? en
                    ? 'The rescue provider has confirmed completion. Please rate the service or report an issue to the administrator.'
                    : 'Cứu hộ viên vừa xác nhận hoàn thành ca cứu hộ. Bạn có thể đánh giá cứu hộ viên hoặc gửi khiếu nại cho quản trị viên.'
                  : request.cancellationReason?.trim()
                    ? `${en ? 'Reason: ' : 'Lý do: '}${request.cancellationReason}`
                    : en
                      ? 'The rescue provider marked this case as not completed. You can report an issue or create a new rescue request.'
                      : 'Cứu hộ viên xác nhận không thể hoàn thành ca cứu hộ này. Bạn có thể gửi khiếu nại cho quản trị viên hoặc gọi cứu hộ mới.'}
              </Text>
            </View>
            {outcomePopup === 'completed' ? (
              <AppButton
                title={en ? 'Rate provider now' : 'Đánh giá cứu hộ viên ngay'}
                leftIcon="star-outline"
                onPress={() => {
                  setOutcomePopup(null);
                  router.push(`/rescue/${id}/review` as Href);
                }}
              />
            ) : (
              <AppButton
                title={en ? 'Request a new rescue' : 'Gọi cứu hộ mới'}
                leftIcon="shield-checkmark-outline"
                onPress={() => {
                  setOutcomePopup(null);
                  router.replace('/(tabs)/request');
                }}
              />
            )}
            {request.assignedProviderId ? (
              <AppButton
                title={en ? 'Send complaint to admin' : 'Gửi khiếu nại cho quản trị viên'}
                leftIcon="flag-outline"
                variant="outline"
                onPress={() => {
                  setOutcomePopup(null);
                  openPanel('incidents');
                }}
              />
            ) : null}
            <AppButton title={en ? 'Close' : 'Đóng'} variant="ghost" onPress={() => setOutcomePopup(null)} />
          </View>
        </ContentDialog>
      )}
      {panel && (
        <ContentDialog
          visible
          title={en ? 'Case details' : 'Chi tiết ca'}
          onClose={() => {
            setPanel(null);
            router.setParams({ panel: undefined, reportId: undefined });
          }}
        >
          <RescueSectionScreen section={panel} embedded reportId={reportId} onSectionChange={openPanel} />
        </ContentDialog>
      )}
    </KeyboardAvoidingView>
  );
}

const trackingStyles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backSpace: { width: 44 },
  headerTitle: { ...Typography.h3, color: Colors.textPrimary, flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.cardBg,
    gap: 4,
  },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  resultCard: {
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    padding: 20,
    gap: 14,
    borderWidth: 1.5,
  },
  resultSuccess: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.success,
  },
  resultFailure: {
    backgroundColor: Colors.errorSoft,
    borderColor: Colors.errorBorder,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  resultIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  resultTitle: { ...Typography.h2 },
  resultBody: { ...Typography.body, color: Colors.textPrimary },
  resultReasonBox: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 4,
  },
  resultReasonLabel: { ...Typography.label, color: Colors.textSecondary },
  resultReasonText: { ...Typography.bodyBold, color: Colors.textPrimary },
  resultActions: { gap: 10 },
});
