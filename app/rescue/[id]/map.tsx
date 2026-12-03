import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { MapView, Marker, Polyline, type MapViewHandle } from '@/src/components/MapWrapper';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { useRequest, useRoadRoute, useProviderTracking } from '@/src/features/rescue/hooks/useRescueQueries';
import { LiveTrackingStatus } from '@/src/features/rescue/components/LiveTrackingStatus';
import { RatingBadge } from '@/src/features/rescue/components/RatingBadge';
import { NavigationTarget } from '@/src/features/rescue/components/NavigationTarget';
import { navigationDestination } from '@/src/features/rescue/services/navigation';
import { openGoogleMapsNavigation } from '@/src/features/rescue/services/openNavigation';
import { isLiveStatus } from '@/src/features/rescue/status';
import { useCopy, useI18n } from '@/src/i18n';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useAuthStore } from '@/src/stores/authStore';

const COPY = {
  vi: {
    loading: 'Đang tải bản đồ ca…',
    errorTitle: 'Không thể mở bản đồ ca',
    errorBody: 'Ca không tồn tại hoặc tài khoản này không có quyền xem.',
    back: 'Quay lại',
    roadStatus: 'Tuyến đường bộ {distance} km • khoảng {minutes} phút',
    invalidRoute: 'Chưa lấy được tuyến đường giao thông hợp lệ',
    loadingRoute: 'Đang lấy tuyến đường giao thông…',
    retryRoute: 'Tải lại tuyến đường',
    closedRoute: 'Ca đã kết thúc — không còn hiển thị vị trí cứu hộ viên',
    waitingProvider: 'Chưa có vị trí cứu hộ viên tại thời điểm nhận ca',
    pickup: 'Điểm nhận cứu hộ',
    destination: 'Điểm giao xe',
    provider: 'Cứu hộ viên',
    backDetails: 'Quay lại chi tiết ca',
    title: 'Tuyến đường cứu hộ',
    noStraightLine:
      'Đường vẽ là tuyến từ điểm xuất phát đã lưu tới khách. Chấm cứu hộ viên cập nhật khi đang chia sẻ vị trí.',
    verifiedTeam: 'Đội cứu hộ đã xác minh',
    updated: 'Vị trí ghi nhận khi giao ca',
    call: 'Gọi',
    navigate: 'Dẫn đường bằng Google Maps',
    navigationHint: 'Mở Google Maps tới điểm cứu hộ. Tuyến bên ngoài có thể khác tuyến đang hiển thị.',
    destinationNavigationHint:
      'Mở Google Maps tới điểm giao xe. Tuyến bên ngoài có thể khác tuyến đang hiển thị.',
    navigationError: 'Không thể mở ứng dụng bản đồ. Hãy kiểm tra kết nối và thử lại.',
  },
  en: {
    loading: 'Loading request map…',
    errorTitle: 'Could not open request map',
    errorBody: 'The request does not exist or this account cannot view it.',
    back: 'Go back',
    roadStatus: 'Road route {distance} km • about {minutes} min',
    invalidRoute: 'No valid road route is available',
    loadingRoute: 'Loading road route…',
    retryRoute: 'Reload route',
    closedRoute: 'Case closed — provider location is no longer shown',
    waitingProvider: 'Provider assignment location is not available',
    pickup: 'Rescue pickup',
    destination: 'Motorcycle drop-off',
    provider: 'Rescue provider',
    backDetails: 'Back to request details',
    title: 'Rescue route',
    noStraightLine:
      'The line shows the route from the saved departure point. The provider marker updates while location sharing is active.',
    verifiedTeam: 'Verified rescue team',
    updated: 'Location recorded at assignment',
    call: 'Call',
    navigate: 'Navigate with Google Maps',
    navigationHint: 'Open Google Maps to the pickup. Its route may differ from the route shown here.',
    destinationNavigationHint:
      'Open Google Maps to the drop-off. Its route may differ from the route shown here.',
    navigationError: 'Could not open the map app. Check your connection and try again.',
  },
} as const;

function template(value: string, params: Record<string, string | number>) {
  return value.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

function displayPhone(phone: string) {
  return phone.startsWith('+84') ? `0${phone.slice(3)}` : phone;
}

export default function RescueMapScreen() {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const requestQuery = useRequest(id);
  const request = requestQuery.data;
  const providerLocation = request?.providerLocation ?? null;
  const tracking = useProviderTracking(id, request?.status === 'en_route');
  const currentLocation = request?.status === 'en_route' ? tracking.data?.location : null;
  const route = useRoadRoute(
    id,
    Boolean(request?.assignedProviderId && providerLocation && request && isLiveStatus(request.status)),
    request?.assignedProviderId,
    providerLocation?.recordedAt,
  );
  const mapRef = useRef<MapViewHandle>(null);
  const [mapReady, setMapReady] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(300);
  const c = useCopy(COPY);
  const language = useI18n((state) => state.language);
  const reduceMotion = useReduceMotion();
  const profile = useAuthStore((state) => state.profile);
  const [navigationError, setNavigationError] = useState(false);
  const pickupLatitude = request?.pickupLatitude;
  const pickupLongitude = request?.pickupLongitude;
  const destinationLatitude = request?.destinationLatitude;
  const destinationLongitude = request?.destinationLongitude;
  const transporting =
    request?.activeWorkType === 'transport' &&
    (request.status === 'transporting' || request.status === 'awaiting_completion');
  const routeTarget = useMemo(() => {
    if (transporting && destinationLatitude != null && destinationLongitude != null) {
      return { latitude: destinationLatitude, longitude: destinationLongitude };
    }
    return pickupLatitude != null && pickupLongitude != null
      ? { latitude: pickupLatitude, longitude: pickupLongitude }
      : null;
  }, [transporting, destinationLatitude, destinationLongitude, pickupLatitude, pickupLongitude]);

  const region = useMemo(() => {
    if (!request) return undefined;
    if (!providerLocation || !routeTarget) {
      return {
        latitude: routeTarget?.latitude ?? request.pickupLatitude,
        longitude: routeTarget?.longitude ?? request.pickupLongitude,
        latitudeDelta: 0.018,
        longitudeDelta: 0.018,
      };
    }
    return {
      latitude: (routeTarget.latitude + providerLocation.latitude) / 2,
      longitude: (routeTarget.longitude + providerLocation.longitude) / 2,
      latitudeDelta: Math.max(0.018, Math.abs(routeTarget.latitude - providerLocation.latitude) * 1.8),
      longitudeDelta: Math.max(0.018, Math.abs(routeTarget.longitude - providerLocation.longitude) * 1.8),
    };
  }, [providerLocation, request, routeTarget]);

  useEffect(() => {
    if (!mapReady || !routeTarget) return;
    const baseCoordinates = route.data?.coordinates.length
      ? route.data.coordinates
      : providerLocation && routeTarget
        ? [providerLocation, routeTarget]
        : [routeTarget];
    const coordinates = currentLocation ? [...baseCoordinates, currentLocation] : baseCoordinates;
    mapRef.current?.fitToCoordinates(coordinates, {
      animated: !reduceMotion,
      edgePadding: { top: insets.top + 82, right: 36, bottom: desktop ? 24 : sheetHeight + 16, left: 36 },
    });
  }, [
    sheetHeight,
    desktop,
    insets.top,
    mapReady,
    providerLocation,
    currentLocation,
    reduceMotion,
    route.data?.coordinates,
    routeTarget,
  ]);

  if (requestQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.muted}>{c.loading}</Text>
      </View>
    );
  }
  if (requestQuery.isError || !request) {
    return (
      <View style={styles.center}>
        <Ionicons name="map-outline" size={38} color={Colors.error} />
        <Text style={styles.errorTitle}>{c.errorTitle}</Text>
        <Text style={styles.muted}>{c.errorBody}</Text>
        <AppButton
          title={c.back}
          variant="outline"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'))}
          style={styles.retry}
        />
      </View>
    );
  }

  const hasRoadRoute = Boolean(route.data?.coordinates.length);
  const routingUnavailable = request.routingStatus === 'unavailable' || route.isError;
  const mapStatus = !isLiveStatus(request.status)
    ? c.closedRoute
    : hasRoadRoute
      ? template(c.roadStatus, {
          distance: (route.data!.distanceMeters / 1000).toFixed(1),
          minutes: Math.max(1, Math.round(route.data!.durationSeconds / 60)),
        })
      : routingUnavailable
        ? c.invalidRoute
        : providerLocation
          ? c.loadingRoute
          : c.waitingProvider;
  const canNavigate =
    profile?.role === 'provider' && profile.id === request.assignedProviderId && isLiveStatus(request.status);

  const openNavigation = async () => {
    setNavigationError(false);
    try {
      await openGoogleMapsNavigation(navigationDestination(request), providerLocation);
    } catch {
      setNavigationError(true);
    }
  };

  return (
    <View style={styles.screen}>
      <MapView
        ref={mapRef}
        style={[StyleSheet.absoluteFill, desktop && { right: 400 }]}
        initialRegion={region}
        mapPadding={{ top: insets.top + 72, right: 28, bottom: desktop ? 24 : sheetHeight + 8, left: 28 }}
        toolbarEnabled={false}
        scrollWheelZoom
        showsMyLocationButton={false}
        loadingEnabled
        onMapReady={() => setMapReady((count) => count + 1)}
      >
        <Marker
          coordinate={{ latitude: request.pickupLatitude, longitude: request.pickupLongitude }}
          title={c.pickup}
          description={request.pickupAreaLabel}
          pinColor={Colors.error}
        />
        {request.destinationLatitude != null && request.destinationLongitude != null ? (
          <Marker
            coordinate={{
              latitude: request.destinationLatitude,
              longitude: request.destinationLongitude,
            }}
            title={c.destination}
            description={request.destinationAreaLabel ?? undefined}
            pinColor={Colors.success}
          />
        ) : null}
        {providerLocation ? (
          <Marker
            coordinate={providerLocation}
            title={request.providerName ?? c.provider}
            description={request.providerTeamName ?? undefined}
            pinColor={Colors.primary}
          />
        ) : null}
        {currentLocation ? (
          <Marker
            coordinate={currentLocation}
            title={c.provider}
            description={new Date(currentLocation.recordedAt).toLocaleTimeString()}
            pinColor={tracking.data?.status === 'live' && !tracking.isError ? Colors.success : Colors.warning}
          />
        ) : null}
        {hasRoadRoute ? (
          <Polyline coordinates={route.data!.coordinates} strokeColor={Colors.primary} strokeWidth={6} />
        ) : null}
      </MapView>

      <View pointerEvents="none" style={[styles.statusScrim, { height: insets.top }]} />
      <Pressable
        style={[styles.back, { top: insets.top + Spacing.sm }]}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(`/rescue/${id}`))}
        accessibilityRole="button"
        accessibilityLabel={c.backDetails}
      >
        <Ionicons name="arrow-back" size={24} color={Colors.textPrimary} />
      </Pressable>
      <View
        style={[
          styles.titleChip,
          { top: insets.top + Spacing.sm, right: desktop ? 400 + Spacing.md : Spacing.md },
        ]}
        pointerEvents="none"
      >
        <Text style={styles.title}>{c.title}</Text>
      </View>

      <View
        onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
        style={[
          styles.sheet,
          { paddingBottom: insets.bottom + Spacing.md, maxHeight: desktop ? '100%' : '55%' },
          desktop && {
            top: 0,
            bottom: 0,
            left: 'auto',
            right: 0,
            width: 400,
            borderRadius: 0,
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
          },
        ]}
      >
        <ScrollView contentContainerStyle={{ gap: 16 }} showsVerticalScrollIndicator={false}>
          {!desktop && <View style={styles.handle} />}
          {request.status === 'en_route' && (
            <LiveTrackingStatus data={tracking.data} failed={tracking.isError} />
          )}
          <View style={styles.statusRow}>
            <Ionicons
              name={
                hasRoadRoute ? 'navigate-circle' : routingUnavailable ? 'warning-outline' : 'locate-outline'
              }
              size={26}
              color={hasRoadRoute ? Colors.success : routingUnavailable ? Colors.error : Colors.warning}
            />
            <View style={styles.flex}>
              <Text style={styles.statusText}>{mapStatus}</Text>
              <Text style={styles.caption}>{c.noStraightLine}</Text>
            </View>
          </View>
          {route.isError && providerLocation && isLiveStatus(request.status) ? (
            <AppButton
              title={c.retryRoute}
              variant="outline"
              loading={route.isFetching}
              onPress={() => void route.refetch()}
            />
          ) : null}
          {request.providerName ? (
            <View style={styles.providerRow}>
              <View style={styles.providerIcon}>
                <Ionicons name="person" size={22} color={Colors.white} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.providerName}>{request.providerName}</Text>
                <RatingBadge rating={request.providerRating} label={c.provider} compact />
                {providerLocation ? (
                  <Text style={styles.updated}>
                    {c.updated}{' '}
                    {new Date(providerLocation.recordedAt).toLocaleTimeString(
                      language === 'en' ? 'en-US' : 'vi-VN',
                    )}
                  </Text>
                ) : null}
              </View>
              {request.providerContactPhone ? (
                <Pressable
                  style={styles.call}
                  onPress={() => void Linking.openURL(`tel:${request.providerContactPhone}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.call} ${displayPhone(request.providerContactPhone)}`}
                >
                  <Ionicons name="call" size={21} color={Colors.primaryDark} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {canNavigate ? (
            <View style={styles.navigation}>
              <NavigationTarget request={request} />
              {navigationError ? (
                <Text accessibilityRole="alert" style={styles.navigationError}>
                  {c.navigationError}
                </Text>
              ) : null}
              <AppButton title={c.navigate} variant="outline" onPress={() => void openNavigation()} />
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.surface },
  statusScrim: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: Colors.overlayLight },
  back: {
    position: 'absolute',
    left: Spacing.md,
    width: 46,
    height: 46,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.glass,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  titleChip: {
    position: 'absolute',
    left: 76,
    right: Spacing.md,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.glass,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  title: { ...Typography.bodyBold, color: Colors.textPrimary },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    backgroundColor: Colors.cardBg,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.mist,
  },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  statusText: { ...Typography.bodyBold, color: Colors.textPrimary },
  caption: { ...Typography.caption, color: Colors.textMuted },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  providerIcon: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  providerName: { ...Typography.bodyBold, color: Colors.textPrimary },
  updated: { ...Typography.caption, color: Colors.success },
  call: {
    width: 46,
    height: 46,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accent,
  },
  navigation: { gap: Spacing.sm },
  navigationError: { ...Typography.caption, color: Colors.error },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.background,
  },
  errorTitle: { ...Typography.h2, color: Colors.textPrimary, textAlign: 'center' },
  muted: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
  retry: { minWidth: 180 },
  flex: { flex: 1 },
});
