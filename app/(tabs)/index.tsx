import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BrandLogo } from '@/src/components/atoms/BrandLogo';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { RequestSummaryCard } from '@/src/features/rescue/components/RequestSummaryCard';
import { useRequests, useServiceTypes } from '@/src/features/rescue/hooks/useRescueQueries';
import { emergencyCallUri, MEDICAL_EMERGENCY_NUMBER } from '@/src/features/safety/emergencyContacts';
import { useAuthStore } from '@/src/stores/authStore';
import { roleLabel } from '@/src/features/auth/roles';
import { useCopy, useI18n } from '@/src/i18n';
import { OperationsWorkspace } from '@/src/features/rescue/screens/OperationsWorkspace';
import { AdminDashboard } from '@/src/features/operator/AdminDashboard';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';
import { NavigationCard } from '@/src/components/atoms/NavigationCard';

const COPY = {
  vi: {
    you: 'bạn',
    customerBody: 'Gửi yêu cầu, theo dõi cứu hộ và báo vấn đề khi cần.',
    providerBody: 'Chỉ bật sẵn sàng khi có thể nhận ca và giữ vị trí chính xác trong lúc đang phục vụ.',
    staffBody: 'Theo dõi ca chưa có đội, độ trễ nhận ca và tình trạng mạng lưới đối tác.',
    greeting: 'Chào',
    request: 'Gọi cứu hộ',
    operations: 'Mở màn hình vận hành',
    emergencyTitle: 'Có người bị thương hoặc nguy hiểm?',
    emergencyBody: 'Moki Rescue không thay thế cấp cứu. Nhấn để gọi',
    active: 'Ca đang hoạt động',
    all: 'Xem tất cả',
    loading: 'Đang tải trạng thái…',
    loadActiveError: 'Không tải được ca đang hoạt động.',
    retry: 'Thử tải lại',
    noActive: 'Hiện không có ca nào đang mở.',
    services: 'Dịch vụ đang vận hành',
    loadServicesError: 'Không tải được danh mục dịch vụ.',
    serviceHint: 'Phạm vi và quy trình',
    partners: 'Cửa hàng hợp tác',
    partnersHint: 'Xem vị trí và địa chỉ các cửa hàng trên bản đồ.',
  },
  en: {
    you: 'there',
    customerBody: 'Request rescue, follow progress and report a problem when needed.',
    providerBody:
      'Only go available when you can accept a request, and keep your location accurate while working.',
    staffBody: 'Monitor unmatched requests, acceptance delays, and partner network health.',
    greeting: 'Hello',
    request: 'Request rescue',
    operations: 'Open operations',
    emergencyTitle: 'Is anyone injured or in danger?',
    emergencyBody: 'Moki Rescue is not an emergency service. Tap to call',
    active: 'Active requests',
    all: 'View all',
    loading: 'Loading status…',
    loadActiveError: 'Could not load active requests.',
    retry: 'Try again',
    noActive: 'There are no active requests.',
    services: 'Available services',
    loadServicesError: 'Could not load the service catalog.',
    serviceHint: 'Coverage and process',
    partners: 'Partner shops',
    partnersHint: 'Explore shop locations and addresses on the map.',
  },
} as const;

export default function HomeScreen() {
  const role = useAuthStore((state) => state.profile?.role);
  if (role === 'provider') return <OperationsWorkspace />;
  if (role === 'admin') return <AdminDashboard />;
  return <CustomerHomeScreen />;
}

const SERVICE_TONES = [
  { bg: Colors.primarySoft, fg: Colors.primary },
  { bg: Colors.amberSoft, fg: Colors.amber },
  { bg: Colors.tealSoft, fg: Colors.teal },
  { bg: Colors.indigoSoft, fg: Colors.indigo },
  { bg: Colors.accentSoft, fg: Colors.accentDark },
] as const;

function CustomerHomeScreen() {
  const { desktop, navigation } = useResponsiveLayout();
  const router = useRouter();
  const profile = useAuthStore((state) => state.profile);
  const role = profile?.role ?? 'customer';
  const requests = useRequests(false);
  const services = useServiceTypes();
  const active = requests.data ?? [];
  const language = useI18n((state) => state.language);
  const c = useCopy(COPY);

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.hero} edges={['top']}>
        <View style={[styles.heroContent, desktop && { maxWidth: PageWidths.wide, paddingHorizontal: 32 }]}>
          <View style={styles.heroText}>
            <View style={styles.rolePill}>
              <View style={styles.roleDot} />
              <Text style={styles.eyebrow}>{roleLabel(role, language)}</Text>
            </View>
            <Text style={styles.greeting}>
              {c.greeting} {profile?.display_name ?? c.you}
            </Text>
          </View>
          {!navigation && <NotificationEntry compact />}
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={[styles.content, desktop && { maxWidth: PageWidths.wide, padding: 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: desktop ? 'row' : 'column', gap: 20 }}>
          <View
            style={[
              styles.rescueIntro,
              Shadow.elevated,
              desktop && { width: '52%', justifyContent: 'space-between', minHeight: 280 },
            ]}
          >
            <View style={styles.introTopRow}>
              <View style={styles.introIcon}>
                <BrandLogo size={52} />
              </View>
              <View style={styles.scopeBadge}>
                <Ionicons name="location-outline" size={14} color={Colors.accent} />
                <Text style={styles.scopeBadgeText}>
                  {language === 'en' ? 'Da Nang · Gasoline bikes' : 'Đà Nẵng · Xe máy xăng'}
                </Text>
              </View>
            </View>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>
                {language === 'en' ? 'Get back on the road safely' : 'An tâm trên mọi hành trình'}
              </Text>
              <Text style={styles.introSub}>
                {language === 'en'
                  ? 'Pick your issue and pin your spot. We dispatch the right nearby team by real road ETA.'
                  : 'Chọn sự cố và ghim vị trí. Hệ thống điều phối đội phù hợp theo tuyến đường thực tế.'}
              </Text>
            </View>
            {role === 'customer' ? (
              <AppButton
                title={c.request}
                leftIcon="shield-checkmark-outline"
                onPress={() => router.push('/(tabs)/request')}
              />
            ) : (
              <AppButton
                title={c.operations}
                leftIcon="radio-outline"
                onPress={() => router.push('/(tabs)/operations')}
              />
            )}
          </View>
          <View style={{ flex: 1, gap: 14, justifyContent: 'space-between' }}>
            <Pressable
              style={({ pressed }) => [styles.emergency, Shadow.card, pressed && styles.pressed]}
              onPress={() => void Linking.openURL(emergencyCallUri(MEDICAL_EMERGENCY_NUMBER))}
              accessibilityRole="button"
              accessibilityLabel={`${c.emergencyTitle} ${c.emergencyBody} ${MEDICAL_EMERGENCY_NUMBER}`}
            >
              <View style={styles.emergencyIconWrap}>
                <Ionicons name="medical" size={22} color={Colors.error} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.emergencyTitle}>{c.emergencyTitle}</Text>
                <Text style={styles.emergencyBody}>
                  {c.emergencyBody} {MEDICAL_EMERGENCY_NUMBER}.
                </Text>
              </View>
              <View style={styles.emergencyCallPill}>
                <Ionicons name="call" size={16} color={Colors.white} />
                <Text style={styles.emergencyCallText}>{MEDICAL_EMERGENCY_NUMBER}</Text>
              </View>
            </Pressable>

            <NavigationCard
              title={c.partners}
              description={c.partnersHint}
              icon="storefront-outline"
              tone="teal"
              onPress={() => router.push('/partner-shops')}
            />

            <View style={[styles.highlightStrip, Shadow.card]}>
              <View style={styles.highlightItem}>
                <Ionicons name="navigate-circle-outline" size={20} color={Colors.primary} />
                <Text style={styles.highlightText}>
                  {language === 'en' ? 'Real road routing' : 'Tuyến đường thật'}
                </Text>
              </View>
              <View style={styles.highlightDivider} />
              <View style={styles.highlightItem}>
                <Ionicons name="pricetag-outline" size={20} color={Colors.teal} />
                <Text style={styles.highlightText}>
                  {language === 'en' ? 'Transparent pricing' : 'Giá cơ bản rõ ràng'}
                </Text>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleGroup}>
            <Text style={styles.sectionTitle}>{c.active}</Text>
            {active.length > 0 ? (
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{active.length}</Text>
              </View>
            ) : null}
          </View>
          {active.length > 0 ? (
            <Pressable
              onPress={() => router.push('/(tabs)/activity')}
              accessibilityRole="button"
              accessibilityLabel={`${c.all}: ${c.active}`}
              style={styles.linkButton}
            >
              <Text style={styles.link}>{c.all}</Text>
            </Pressable>
          ) : null}
        </View>
        {requests.isLoading ? <Text style={styles.muted}>{c.loading}</Text> : null}
        {requests.isError ? (
          <View style={styles.errorPanel}>
            <Text accessibilityRole="alert" style={styles.error}>
              {requests.error instanceof ApiClientError ? requests.error.message : c.loadActiveError}
            </Text>
            <AppButton title={c.retry} variant="outline" onPress={() => void requests.refetch()} />
          </View>
        ) : null}
        {active.length === 0 && !requests.isLoading && !requests.isError ? (
          <View style={[styles.empty, Shadow.card]}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="checkmark-circle-outline" size={26} color={Colors.success} />
            </View>
            <Text style={styles.emptyText}>{c.noActive}</Text>
          </View>
        ) : (
          active
            .slice(0, 3)
            .map((request) => (
              <RequestSummaryCard
                key={request.id}
                request={request}
                onPress={() => router.push(`/rescue/${request.id}`)}
              />
            ))
        )}

        {role === 'customer' ? (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{c.services}</Text>
              <Pressable
                onPress={() => router.push('/service')}
                accessibilityRole="button"
                accessibilityLabel={`${c.all}: ${c.services}`}
                style={styles.linkButton}
              >
                <Text style={styles.link}>{c.all}</Text>
              </Pressable>
            </View>
            {services.isError ? (
              <View style={styles.errorPanel}>
                <Text accessibilityRole="alert" style={styles.error}>
                  {services.error instanceof ApiClientError ? services.error.message : c.loadServicesError}
                </Text>
                <AppButton title={c.retry} variant="outline" onPress={() => void services.refetch()} />
              </View>
            ) : null}
            <View style={styles.services}>
              {(services.data ?? []).map((service, idx) => {
                const tone = SERVICE_TONES[idx % SERVICE_TONES.length];
                return (
                  <Pressable
                    key={service.code}
                    style={({ pressed }) => [styles.service, Shadow.card, pressed && styles.pressed]}
                    onPress={() =>
                      router.push({ pathname: '/(tabs)/request', params: { service: service.code } })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${service.label}. ${c.serviceHint}`}
                  >
                    <View style={[styles.serviceIconWell, { backgroundColor: tone.bg }]}>
                      <Ionicons
                        name={service.iconName as keyof typeof Ionicons.glyphMap}
                        size={24}
                        color={tone.fg}
                      />
                    </View>
                    <Text style={styles.serviceLabel}>{service.label}</Text>
                    <View style={styles.serviceActionRow}>
                      <Text style={styles.serviceHint}>{language === 'en' ? 'Request' : 'Chọn ngay'}</Text>
                      <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minWidth: 0, backgroundColor: Colors.background },
  hero: {
    alignSelf: 'stretch',
    minWidth: 0,
    backgroundColor: Colors.cardBg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  heroContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  heroText: { flex: 1, minWidth: 0 },
  rolePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
  },
  roleDot: { width: 7, height: 7, borderRadius: Radius.full, backgroundColor: Colors.primary },
  eyebrow: { ...Typography.label, color: Colors.primaryDeep },
  greeting: { ...Typography.h1, color: Colors.textPrimary, marginTop: 6 },
  shield: {
    flexShrink: 0,
    width: 50,
    height: 50,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogo: { width: 46, height: 46 },
  heroBody: {
    ...Typography.body,
    color: Colors.textPrimary,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.md,
  },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  rescueIntro: {
    padding: Spacing.lg,
    gap: Spacing.md,
    backgroundColor: Colors.primaryDeep,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
  },
  introTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  introIcon: {
    padding: 8,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
  },
  scopeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.heroGlass,
    borderWidth: 1,
    borderColor: Colors.heroBorder,
  },
  scopeBadgeText: { ...Typography.label, color: Colors.white },
  introCopy: { gap: 6 },
  introTitle: { ...Typography.h2, color: Colors.white },
  introSub: { ...Typography.body, color: Colors.heroSubtext },
  emergency: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    padding: Spacing.md,
    backgroundColor: Colors.errorSoft,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
  },
  emergencyIconWrap: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    backgroundColor: Colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  emergencyTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  emergencyBody: { ...Typography.caption, color: Colors.textSecondary },
  emergencyCallPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.error,
    flexShrink: 0,
  },
  emergencyCallText: { ...Typography.label, color: Colors.white },
  highlightStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  highlightItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  highlightText: { ...Typography.caption, color: Colors.textSecondary },
  highlightDivider: { width: 1, height: 20, backgroundColor: Colors.border },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  sectionTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  sectionTitle: { ...Typography.h3, color: Colors.textPrimary },
  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
  },
  countPillText: { ...Typography.label, color: Colors.primaryDeep },
  link: { ...Typography.bodyBold, color: Colors.primary },
  linkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.sm, flexShrink: 0 },
  muted: { ...Typography.body, color: Colors.textMuted },
  error: { ...Typography.body, color: Colors.error },
  errorPanel: { gap: Spacing.sm },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { ...Typography.body, color: Colors.textSecondary, flex: 1 },
  services: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  service: {
    flexBasis: 152,
    flexGrow: 1,
    minWidth: 0,
    minHeight: 118,
    padding: Spacing.md,
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'space-between',
  },
  serviceIconWell: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceLabel: { ...Typography.bodyBold, color: Colors.textPrimary },
  serviceActionRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  serviceHint: { ...Typography.label, color: Colors.primary },
  pressed: { opacity: 0.85 },
  flex: { flex: 1 },
});
