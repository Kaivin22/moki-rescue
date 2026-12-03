import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { Redirect, useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { MapView, Marker } from '@/src/components/MapWrapper';
import { MapDetailsSheet } from '@/src/features/maps/MapDetailsSheet';
import { Colors } from '@/src/constants/colors';
import { Fonts, Radius, Spacing, Typography } from '@/src/constants/spacing';
import { ApiClientError, isRescueConnectionError } from '@/src/features/rescue/api/client';
import { DispatchSupportEntry } from '@/src/features/support/DispatchSupport';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { useCreateRequest, useServiceTypes } from '@/src/features/rescue/hooks/useRescueQueries';
import { useCurrentLocation } from '@/src/features/location/hooks/useCurrentLocation';
import { openLocationSettings } from '@/src/features/location/locationSettings';
import { useCopy, useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import {
  clearRequestSubmission,
  getRequestSubmissionKey,
} from '@/src/features/rescue/services/requestSubmission';

type Step = 0 | 1;

const configuredCenterLatitude = String(Constants.expoConfig?.extra?.serviceCenterLatitude ?? '').trim();
const configuredCenterLongitude = String(Constants.expoConfig?.extra?.serviceCenterLongitude ?? '').trim();
const configuredCenter = {
  latitude: Number(configuredCenterLatitude),
  longitude: Number(configuredCenterLongitude),
};
const DEFAULT_MAP_CENTER =
  configuredCenterLatitude &&
  configuredCenterLongitude &&
  Number.isFinite(configuredCenter.latitude) &&
  Number.isFinite(configuredCenter.longitude)
    ? configuredCenter
    : null;

const COPY = {
  vi: {
    serviceRequired: 'Hãy chọn loại sự cố.',
    locationRequired: 'Hãy lấy hoặc chọn vị trí trên bản đồ.',
    labelRequired: 'Hãy nhập điểm nhận biết gần vị trí của bạn.',
    destinationRequired: 'Hãy chọn và nhập điểm giao xe.',
    safeRequired: 'Hãy xác nhận bạn và xe đang ở vị trí an toàn.',
    createError: 'Không thể tạo yêu cầu.',
    checkRequest: 'Kiểm tra yêu cầu đã gửi',
    title: 'Gọi cứu hộ',
    progress: ['Sự cố', 'Vị trí'],
    issueTitle: 'Xe của bạn gặp vấn đề gì?',
    issueBody: 'Chọn sự cố của xe máy xăng để hệ thống tìm đội có năng lực phù hợp.',
    scope: 'Xe máy điện chưa nằm trong phạm vi phục vụ, kể cả vận chuyển. Chỉ nhận xe máy xăng.',
    loadServicesError: 'Không tải được danh mục dịch vụ.',
    retry: 'Thử lại',
    vehicle: 'Mô tả xe (không bắt buộc)',
    vehiclePlaceholder: 'Ví dụ: Wave RSX màu đen',
    locationTitle: 'Xác nhận điểm cứu hộ',
    loadingLocation: 'Đang lấy vị trí…',
    updateLocation: 'Cập nhật GPS',
    useLocation: 'Dùng vị trí hiện tại',
    denied: 'Quyền vị trí bị từ chối. Hãy bật quyền trong cài đặt hệ thống.',
    openSettings: 'Mở cài đặt hệ thống',
    locationError: 'Không thể lấy vị trí. Kiểm tra GPS và thử lại.',
    mapEmpty: 'Chưa cấu hình tâm vùng phục vụ. Hãy dùng GPS để mở bản đồ.',
    manualPin: 'Ghim đã được điều chỉnh thủ công',
    gpsAccuracy: 'Sai số GPS khoảng',
    markerTitle: 'Điểm cứu hộ',
    markerDescription: 'Kéo ghim hoặc chạm bản đồ để điều chỉnh',
    destinationMarker: 'Điểm giao xe',
    pickupTab: 'Điểm đón',
    destinationTab: 'Điểm giao',
    destinationHint: 'Chạm bản đồ để đặt điểm giao xe. Điểm này phải cách điểm đón ít nhất 50 m.',
    destinationNearby: 'Tên điểm giao xe',
    destinationPlaceholder: 'Cửa hàng sửa xe hoặc địa chỉ giao xe',
    destinationNote: 'Ghi chú tại điểm giao',
    mapHint:
      'Chạm bản đồ hoặc kéo ghim để chọn tọa độ. Nhập tên địa chỉ bên dưới chỉ là ghi chú, không di chuyển ghim. Kiểm tra đúng vị trí trước khi gửi.',
    nearby: 'Điểm nhận biết gần bạn',
    nearbyPlaceholder: 'Tên đường, cửa hàng hoặc cổng gần nhất',
    note: 'Tình trạng xe / sự cố đang gặp',
    notePlaceholder: 'Vị trí đỗ xe, dấu hiệu sự cố…',
    safe: 'Tôi đã đưa bản thân và xe ra khỏi làn xe chạy hoặc vị trí nguy hiểm.',
    next: 'Tiếp theo',
    submit: 'Tìm đội cứu hộ',
  },
  en: {
    serviceRequired: 'Select an issue type.',
    locationRequired: 'Get or select a location on the map.',
    labelRequired: 'Enter a nearby landmark.',
    destinationRequired: 'Select and name the motorcycle drop-off point.',
    safeRequired: 'Confirm that you and the motorcycle are in a safe position.',
    createError: 'Could not create the request.',
    checkRequest: 'Check submitted requests',
    title: 'Request rescue',
    progress: ['Issue', 'Location'],
    issueTitle: 'What is wrong with the motorcycle?',
    issueBody: 'Select the gasoline motorcycle issue so the system can find a capable team.',
    scope:
      'Currently for gasoline motorcycles only. Electric motorcycles are outside the service scope, including transport.',
    loadServicesError: 'Could not load the service catalog.',
    retry: 'Try again',
    vehicle: 'Motorcycle description (optional)',
    vehiclePlaceholder: 'Example: black Wave RSX',
    locationTitle: 'Confirm rescue location',
    loadingLocation: 'Getting location…',
    updateLocation: 'Update GPS',
    useLocation: 'Use current location',
    denied: 'Location permission was denied. Enable it in system settings.',
    openSettings: 'Open system settings',
    locationError: 'Could not get your location. Check GPS and try again.',
    mapEmpty: 'The service-area map center is not configured. Use GPS to open the map.',
    manualPin: 'Pin adjusted manually',
    gpsAccuracy: 'GPS accuracy about',
    markerTitle: 'Rescue pickup',
    markerDescription: 'Drag the pin or tap the map to adjust',
    destinationMarker: 'Motorcycle drop-off',
    pickupTab: 'Pickup',
    destinationTab: 'Drop-off',
    destinationHint: 'Tap the map to set the drop-off point. It must be at least 50 m from pickup.',
    destinationNearby: 'Drop-off name',
    destinationPlaceholder: 'Repair shop or delivery address',
    destinationNote: 'Drop-off note',
    mapHint:
      'Tap the map or drag a pin to select coordinates. Typing an address below only changes its label, not the pin. Check the location before sending.',
    nearby: 'Nearby landmark',
    nearbyPlaceholder: 'Nearest street, shop, or gate',
    note: 'Vehicle problem / symptoms',
    notePlaceholder: 'Parking position, visible symptoms…',
    safe: 'I moved myself and the motorcycle out of the traffic lane or dangerous position.',
    next: 'Continue',
    submit: 'Find rescue team',
  },
} as const;

export default function CreateRequestScreen() {
  const role = useAuthStore((state) => state.profile?.role);
  if (role !== 'customer') return <Redirect href="/(tabs)" />;
  return <CustomerRequestForm />;
}

function CustomerRequestForm() {
  const language = useI18n((state) => state.language);
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ service?: string }>();
  const services = useServiceTypes();
  const create = useCreateRequest();
  const location = useCurrentLocation();
  const destination = useCurrentLocation();
  const [step, setStep] = useState<Step>(0);
  const [serviceCode, setServiceCode] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [note, setNote] = useState('');
  const [safe, setSafe] = useState(false);
  const [mapTarget, setMapTarget] = useState<'pickup' | 'destination'>('pickup');
  const [destinationNote, setDestinationNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const [locationHeight, setLocationHeight] = useState(0);
  const [locationExpanded, setLocationExpanded] = useState(false);
  const c = useCopy(COPY);
  const selectedService = services.data?.find((service) => service.code === serviceCode);
  const needsDestination = Boolean(selectedService?.requiresDestination);

  const [serviceSource, setServiceSource] = useState<{
    code?: string;
    data?: typeof services.data;
  }>({});
  // Apply changed route/catalog input before rendering the form, not in a second effect pass.
  if (serviceSource.code !== params.service || serviceSource.data !== services.data) {
    setServiceSource({ code: params.service, data: services.data });
    if (params.service && services.data?.some((service) => service.code === params.service)) {
      setServiceCode(params.service);
    }
  }

  const goBack = () => {
    setError(null);
    if (step > 0) setStep((step - 1) as Step);
    else router.replace(Platform.OS === 'web' ? '/' : '/(tabs)');
  };
  const nextFromIssue = () => {
    if (!serviceCode) return setError(c.serviceRequired);
    setError(null);
    setStep(1);
  };
  const selectPickup = (latitude: number, longitude: number) => {
    setLocationExpanded(true);
    const target = mapTarget === 'destination' && needsDestination ? destination : location;
    void target.selectCoordinate({ latitude, longitude, accuracy: null });
  };
  const submit = async () => {
    if (!location.coordinate) return setError(c.locationRequired);
    if (!location.label.trim()) return setError(c.labelRequired);
    if (needsDestination && (!destination.coordinate || !destination.label.trim())) {
      return setError(c.destinationRequired);
    }
    if (!safe) return setError(c.safeRequired);
    setError(null);
    setOutcomeUnknown(false);
    const input = {
      serviceCode,
      vehiclePowerType: 'gasoline' as const,
      vehicleDescription: vehicle.trim() || undefined,
      pickupAreaLabel: location.label.trim(),
      pickupNote: note.trim() || undefined,
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      pickupSource: location.coordinate.source,
      pickupAccuracyM:
        location.coordinate.accuracy != null
          ? Math.min(Math.max(0, Math.round(location.coordinate.accuracy)), 999)
          : undefined,
      destinationAreaLabel: needsDestination ? destination.label.trim() : undefined,
      destinationNote: needsDestination ? destinationNote.trim() || undefined : undefined,
      destinationLatitude: needsDestination ? destination.coordinate?.latitude : undefined,
      destinationLongitude: needsDestination ? destination.coordinate?.longitude : undefined,
      hasInjury: false,
      hasImmediateHazard: false,
      safetyAcknowledged: true,
    };
    try {
      const idempotencyKey = await getRequestSubmissionKey(input);
      const request = await create.mutateAsync({
        idempotencyKey,
        input,
      });
      // Server success is authoritative; a local cleanup error must not present
      // an already-created rescue request as a failed submission.
      await clearRequestSubmission().catch(() => undefined);
      router.replace(`/rescue/${request.id}`);
    } catch (submitError) {
      if (submitError instanceof ApiClientError && submitError.code === 'ACTIVE_REQUEST_EXISTS') {
        await clearRequestSubmission().catch(() => undefined);
        try {
          const requests = await rescueApi.requests(false);
          if (requests[0]) {
            router.replace(`/rescue/${requests[0].id}`);
            return;
          }
        } catch {
          // Keep the original server error when the active request cannot be fetched.
        }
      }
      setOutcomeUnknown(submitError instanceof ApiClientError && submitError.outcomeUnknown);
      setError(submitError instanceof ApiClientError ? submitError.message : c.createError);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader title={c.title} onBack={goBack} />
        <Progress step={step} labels={c.progress} />
        {step === 0 ? (
          <ScrollView
            contentContainerStyle={[styles.content, desktop && { maxWidth: PageWidths.narrow, padding: 32 }]}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>{c.issueTitle}</Text>
            <Text style={styles.subtitle}>{c.issueBody}</Text>
            <Text style={styles.subtitle}>{c.scope}</Text>
            {services.isError || services.fetchStatus === 'paused' ? (
              <View style={styles.errorCard}>
                <Text style={styles.error}>
                  {services.error instanceof ApiClientError ? services.error.message : c.loadServicesError}
                </Text>
                <AppButton title={c.retry} variant="outline" onPress={() => void services.refetch()} />
                <DispatchSupportEntry connection />
              </View>
            ) : null}
            <View style={styles.serviceList} accessibilityRole="radiogroup">
              {(services.data ?? []).map((service) => {
                const selected = service.code === serviceCode;
                return (
                  <Pressable
                    key={service.code}
                    onPress={() => setServiceCode(service.code)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${service.label}. ${service.description}`}
                    accessibilityState={{ checked: selected }}
                    style={[styles.service, selected && styles.selected]}
                  >
                    <View style={[styles.serviceIcon, selected && styles.serviceIconSelected]}>
                      <Ionicons
                        name={service.iconName as keyof typeof Ionicons.glyphMap}
                        size={24}
                        color={selected ? Colors.textOnAccent : Colors.primary}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.serviceTitle}>{service.label}</Text>
                      <Text style={styles.serviceBody}>{service.description}</Text>
                    </View>
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={22}
                      color={selected ? Colors.primary : Colors.textMuted}
                    />
                  </Pressable>
                );
              })}
            </View>
            <AppInput
              label={c.vehicle}
              value={vehicle}
              onChangeText={setVehicle}
              maxLength={160}
              placeholder={c.vehiclePlaceholder}
            />
            <InlineError value={error} />
            <AppButton title={c.next} onPress={nextFromIssue} disabled={services.isLoading} />
          </ScrollView>
        ) : null}

        {step === 1 ? (
          <View
            style={[styles.locationLayout, desktop && { flexDirection: 'row' }]}
            onLayout={(event) => setLocationHeight(event.nativeEvent.layout.height)}
          >
            <View style={[styles.mapArea, desktop && { minWidth: 0 }]}>
              {location.coordinate || DEFAULT_MAP_CENTER ? (
                <MapView
                  scrollWheelZoom
                  style={StyleSheet.absoluteFill}
                  region={{
                    latitude:
                      mapTarget === 'destination' && destination.coordinate
                        ? destination.coordinate.latitude
                        : (location.coordinate ?? DEFAULT_MAP_CENTER!).latitude,
                    longitude:
                      mapTarget === 'destination' && destination.coordinate
                        ? destination.coordinate.longitude
                        : (location.coordinate ?? DEFAULT_MAP_CENTER!).longitude,
                    latitudeDelta: 0.012,
                    longitudeDelta: 0.012,
                  }}
                  mapPadding={{ top: Spacing.md, right: Spacing.md, bottom: Spacing.md, left: Spacing.md }}
                  toolbarEnabled={false}
                  showsMyLocationButton={false}
                  onPress={(event) =>
                    selectPickup(
                      event.nativeEvent.coordinate.latitude,
                      event.nativeEvent.coordinate.longitude,
                    )
                  }
                >
                  {location.coordinate ? (
                    <Marker
                      coordinate={location.coordinate}
                      title={c.markerTitle}
                      description={c.markerDescription}
                      draggable
                      onDragEnd={(event) =>
                        void location.selectCoordinate({
                          ...event.nativeEvent.coordinate,
                          accuracy: null,
                        })
                      }
                    />
                  ) : null}
                  {needsDestination && destination.coordinate ? (
                    <Marker
                      coordinate={destination.coordinate}
                      title={c.destinationMarker}
                      description={destination.label || c.markerDescription}
                      pinColor={Colors.primary}
                      draggable
                      onDragEnd={(event) =>
                        void destination.selectCoordinate({
                          latitude: event.nativeEvent.coordinate.latitude,
                          longitude: event.nativeEvent.coordinate.longitude,
                          accuracy: null,
                        })
                      }
                    />
                  ) : null}
                </MapView>
              ) : (
                <View style={styles.mapEmpty}>
                  <View style={styles.mapEmptyIcon}>
                    <Ionicons name="location-outline" size={34} color={Colors.primary} />
                  </View>
                  <Text style={styles.mapEmptyText}>{c.mapEmpty}</Text>
                </View>
              )}
            </View>
            <MapDetailsSheet
              title={c.locationTitle}
              availableHeight={locationHeight}
              expanded={locationExpanded}
              onExpandedChange={setLocationExpanded}
              footer={
                <View style={styles.sheetAction}>
                  <AppButton
                    title={c.submit}
                    onPress={() => {
                      setLocationExpanded(true);
                      void submit();
                    }}
                    loading={create.isPending}
                  />
                </View>
              }
            >
              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {needsDestination && location.coordinate ? (
                  <View style={styles.segmentRow} accessibilityRole="radiogroup">
                    {(
                      [
                        ['pickup', c.pickupTab],
                        ['destination', c.destinationTab],
                      ] as const
                    ).map(([value, label]) => (
                      <Pressable
                        key={value}
                        accessibilityRole="radio"
                        accessibilityLabel={label}
                        accessibilityState={{ checked: mapTarget === value }}
                        onPress={() => setMapTarget(value)}
                        style={[styles.segment, mapTarget === value && styles.segmentActive]}
                      >
                        <Text style={[styles.segmentText, mapTarget === value && styles.segmentTextActive]}>
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {mapTarget === 'pickup' ? (
                  <>
                    <AppButton
                      title={
                        location.status === 'loading'
                          ? c.loadingLocation
                          : location.coordinate
                            ? c.updateLocation
                            : c.useLocation
                      }
                      variant="outline"
                      loading={location.status === 'loading'}
                      onPress={() => void location.requestLocation()}
                    />
                    {location.coordinate ? (
                      <Text style={styles.coordinate}>
                        {`${location.coordinate.latitude.toFixed(5)}, ${location.coordinate.longitude.toFixed(5)} · `}
                        {location.coordinate.source === 'gps' && location.coordinate.accuracy != null
                          ? `${c.gpsAccuracy} ±${Math.round(location.coordinate.accuracy)} m`
                          : c.manualPin}
                      </Text>
                    ) : null}
                    <Text style={styles.mapHint}>{c.mapHint}</Text>
                    {location.coordinate?.source === 'gps' &&
                    (Platform.OS === 'web' ||
                      location.coordinate.accuracy == null ||
                      location.coordinate.accuracy > 80) ? (
                      <View style={styles.gpsWarningBanner} accessibilityRole="alert">
                        <Ionicons name="warning-outline" size={16} color={Colors.warning} />
                        <Text style={styles.gpsWarningText}>
                          {Platform.OS === 'web'
                            ? language === 'en'
                              ? `Desktop browsers estimate location via Wi-Fi/IP${location.coordinate.accuracy != null ? ` (±${Math.round(location.coordinate.accuracy)}m)` : ''} and can be far off. Drag the pin or tap your exact street on the map before submitting.`
                              : `Trình duyệt máy tính định vị bằng Wi-Fi/IP${location.coordinate.accuracy != null ? ` (±${Math.round(location.coordinate.accuracy)} m)` : ''} nên dễ lệch vị trí. Hãy kéo ghim hoặc chạm đúng vị trí trên bản đồ trước khi gửi.`
                            : language === 'en'
                              ? `Current GPS accuracy is ±${Math.round(location.coordinate.accuracy ?? 0)}m (common indoors). Drag the pin or tap the map to mark your exact spot.`
                              : `Sai số GPS hiện tại là ±${Math.round(location.coordinate.accuracy ?? 0)} m (thường gặp trong nhà hoặc sóng yếu). Hãy kéo ghim hoặc chạm trực tiếp lên bản đồ để chọn đúng điểm đứng.`}
                        </Text>
                      </View>
                    ) : null}
                    {location.status === 'denied' || location.status === 'error' ? (
                      <View style={styles.permissionError}>
                        <Text style={styles.error}>
                          {Platform.OS === 'web'
                            ? language === 'en'
                              ? 'Location is unavailable or blocked. Allow location or select a point on the map.'
                              : 'Chưa lấy được vị trí hoặc quyền đang bị chặn. Hãy cấp quyền hoặc chọn điểm trên bản đồ.'
                            : location.status === 'denied'
                              ? c.denied
                              : c.locationError}
                        </Text>
                        <AppButton
                          title={
                            Platform.OS === 'web'
                              ? language === 'en'
                                ? 'How to allow location'
                                : 'Hướng dẫn bật vị trí'
                              : c.openSettings
                          }
                          variant="outline"
                          onPress={() => void openLocationSettings(language === 'en')}
                        />
                      </View>
                    ) : null}
                  </>
                ) : null}
                {mapTarget === 'destination' && needsDestination ? (
                  <>
                    <AppInput
                      label={c.destinationNearby}
                      value={destination.label}
                      onChangeText={destination.setLabel}
                      maxLength={160}
                      placeholder={c.destinationPlaceholder}
                    />
                    <AppInput
                      label={c.destinationNote}
                      value={destinationNote}
                      onChangeText={setDestinationNote}
                      maxLength={500}
                      multiline
                      numberOfLines={3}
                    />
                  </>
                ) : (
                  <>
                    <AppInput
                      label={c.nearby}
                      value={location.label}
                      onChangeText={location.setLabel}
                      maxLength={160}
                      placeholder={c.nearbyPlaceholder}
                    />
                    <AppInput
                      label={c.note}
                      value={note}
                      onChangeText={setNote}
                      maxLength={500}
                      multiline
                      numberOfLines={3}
                      placeholder={c.notePlaceholder}
                    />
                  </>
                )}
                <Pressable
                  onPress={() => setSafe((value) => !value)}
                  style={[styles.safety, safe && styles.safetyChecked]}
                  accessibilityRole="checkbox"
                  accessibilityLabel={c.safe}
                  accessibilityState={{ checked: safe }}
                >
                  <Ionicons
                    name={safe ? 'checkbox' : 'square-outline'}
                    size={26}
                    color={safe ? Colors.success : Colors.textMuted}
                  />
                  <Text style={styles.safetyText}>{c.safe}</Text>
                </Pressable>
                <InlineError value={error} />
                {error && outcomeUnknown ? (
                  <AppButton
                    title={c.checkRequest}
                    variant="outline"
                    onPress={() => router.push('/(tabs)/activity')}
                  />
                ) : null}
                {error && (isRescueConnectionError(create.error) || outcomeUnknown) ? (
                  <DispatchSupportEntry connection />
                ) : null}
              </ScrollView>
            </MapDetailsSheet>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Progress({ step, labels }: { step: Step; labels: readonly string[] }) {
  return (
    <View
      style={styles.progress}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: labels.length, now: step + 1 }}
    >
      {labels.map((label, index) => (
        <View key={label} style={styles.progressItem}>
          <View style={[styles.progressDot, index <= step && styles.progressDotActive]}>
            {index < step ? (
              <Ionicons name="checkmark" size={14} color={Colors.textOnAccent} />
            ) : (
              <Text style={[styles.progressNumber, index <= step && styles.progressNumberActive]}>
                {index + 1}
              </Text>
            )}
          </View>
          <Text style={[styles.progressLabel, index === step && styles.progressLabelActive]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function InlineError({ value }: { value: string | null }) {
  return value ? (
    <Text style={styles.error} accessibilityRole="alert">
      {value}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  title: { ...Typography.h1, color: Colors.textPrimary },
  subtitle: { ...Typography.body, color: Colors.textSecondary },
  label: { ...Typography.h3, color: Colors.textPrimary, marginTop: Spacing.sm },
  progress: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.cardBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  progressItem: { flex: 1, alignItems: 'center', gap: Spacing.xs },
  progressDot: {
    width: 26,
    height: 26,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  progressDotActive: { backgroundColor: Colors.primaryDeep, borderColor: Colors.primaryDeep },
  progressNumber: { ...Typography.caption, color: Colors.textMuted },
  progressNumberActive: { color: Colors.white, fontFamily: Fonts.bodySemi },
  progressLabel: { ...Typography.caption, color: Colors.textMuted, textAlign: 'center' },
  progressLabelActive: { color: Colors.primaryDeep, fontFamily: Fonts.bodySemi },
  serviceList: { gap: Spacing.sm },
  service: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderCurve: 'continuous',
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  selected: { borderWidth: 1.5, borderColor: Colors.primaryDeep, backgroundColor: Colors.primarySoft },
  serviceIcon: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primarySoft,
  },
  serviceIconSelected: { backgroundColor: Colors.accent },
  serviceTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  serviceBody: { ...Typography.caption, color: Colors.textSecondary },
  segmentRow: { flexDirection: 'row', gap: Spacing.sm },
  segment: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  segmentActive: { backgroundColor: Colors.primary },
  segmentText: { ...Typography.caption, color: Colors.textSecondary },
  segmentTextActive: { color: Colors.white, fontFamily: Fonts.bodySemi },
  locationLayout: { flex: 1, backgroundColor: Colors.surface },
  mapArea: { flex: 1, minHeight: 0 },
  mapEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  mapEmptyIcon: {
    width: 64,
    height: 64,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.cardBg,
  },
  mapEmptyText: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
  sheetContent: { padding: Spacing.lg, paddingTop: Spacing.md, gap: Spacing.sm },
  sheetScroll: { flex: 1 },
  sheetAction: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.cardBg,
  },
  coordinate: { ...Typography.caption, color: Colors.success },
  mapHint: { ...Typography.caption, color: Colors.textSecondary },
  gpsWarningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warning,
  },
  gpsWarningText: { ...Typography.caption, color: Colors.textPrimary, flex: 1 },
  safety: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  safetyChecked: { borderColor: Colors.success, backgroundColor: Colors.successSoft },
  safetyText: { ...Typography.body, color: Colors.textPrimary, flex: 1 },
  error: { ...Typography.caption, color: Colors.error },
  errorCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: Colors.errorSoft,
  },
  permissionError: { gap: Spacing.sm },
});
