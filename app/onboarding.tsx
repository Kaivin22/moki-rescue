import Ionicons from '@expo/vector-icons/Ionicons';
import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { BrandLogo } from '@/src/components/atoms/BrandLogo';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ListViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { markOnboardingCompleted } from '@/src/features/onboarding/onboardingStorage';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useCopy, useI18n } from '@/src/i18n';

const COPY = {
  vi: {
    skip: 'Bỏ qua',
    page: 'Trang',
    start: 'Bắt đầu',
    next: 'Tiếp tục',
    slides: [
      {
        title: 'Gửi đúng loại sự cố',
        body: 'Mô tả ngắn, vị trí hiện tại và loại xe giúp hệ thống tìm đội có năng lực phù hợp.',
      },
      {
        title: 'Ghép theo tuyến đường thật',
        body: 'Đội được xếp theo thời gian di chuyển trên đường dành cho xe máy, không phải khoảng cách đường chim bay.',
      },
      {
        title: 'Ít dữ liệu, nhiều kiểm soát',
        body: 'Không yêu cầu giấy tờ cá nhân. Vị trí chính xác chỉ dùng trong ca hoạt động khách theo dõi tiến độ và báo vấn đề khi cần.',
      },
    ],
  },
  en: {
    skip: 'Skip',
    page: 'Page',
    start: 'Get started',
    next: 'Continue',
    slides: [
      {
        title: 'Report the right issue',
        body: 'A short description, current location, and motorcycle type help find a team with the right capability.',
      },
      {
        title: 'Match by real road travel',
        body: 'Teams are ranked by motorcycle road travel time, never straight-line distance.',
      },
      {
        title: 'Less data, more control',
        body: 'No personal documents are required. Exact location is used only during an active request, with customer confirmation on arrival and completion.',
      },
    ],
  },
} as const;

const SLIDE_VISUALS = [
  { icon: 'construct-outline' as const, bg: Colors.primarySoft, fg: Colors.primaryDeep, badge: '1 / 3' },
  { icon: 'navigate-outline' as const, bg: Colors.tealSoft, fg: Colors.teal, badge: '2 / 3' },
  { icon: 'shield-checkmark-outline' as const, bg: Colors.accentSoft, fg: Colors.accentDark, badge: '3 / 3' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const list = useRef<FlatList>(null);
  const { width: windowWidth } = useWindowDimensions();
  const { desktop } = useResponsiveLayout();
  const width = desktop ? Math.min(windowWidth, 560) : windowWidth;
  const [index, setIndex] = useState(0);
  const c = useCopy(COPY);
  const { language, setLanguage } = useI18n();
  const reduceMotion = useReduceMotion();
  const [viewabilityConfig] = useState(() => ({ itemVisiblePercentThreshold: 60 }));
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    if (typeof viewableItems[0]?.index === 'number') setIndex(viewableItems[0].index);
  }, []);

  const finish = async () => {
    await markOnboardingCompleted();
    router.replace('/(auth)/login');
  };

  const next = () => {
    if (index === c.slides.length - 1) void finish();
    else list.current?.scrollToIndex({ index: index + 1, animated: !reduceMotion });
  };

  return (
    <View style={styles.background}>
      <SafeAreaView
        style={[styles.safe, desktop && { width, alignSelf: 'center' }]}
        edges={['top', 'bottom']}
      >
        <View style={styles.topRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BrandLogo size={40} />
            <Text style={styles.logo}>MOKI RESCUE</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={language === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
              style={styles.topAction}
            >
              <Text style={styles.language}>{language === 'vi' ? 'EN' : 'VI'}</Text>
            </Pressable>
            <Pressable
              onPress={() => void finish()}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={c.skip}
              style={styles.topAction}
            >
              <Text style={styles.skip}>{c.skip}</Text>
            </Pressable>
          </View>
        </View>
        <FlatList
          ref={list}
          data={c.slides}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.title}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          renderItem={({ item, index: slideIndex }) => {
            const visual = SLIDE_VISUALS[slideIndex % SLIDE_VISUALS.length];
            return (
              <View style={[styles.slide, { width }]}>
                <View style={[styles.visualCard, Shadow.elevated]}>
                  <View style={[styles.visualOrb, { backgroundColor: visual.bg }]}>
                    <Ionicons name={visual.icon} size={64} color={visual.fg} />
                  </View>
                  <View style={[styles.stepBadge, { backgroundColor: visual.bg }]}>
                    <Text style={[styles.stepBadgeText, { color: visual.fg }]}>{visual.badge}</Text>
                  </View>
                </View>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.body}>{item.body}</Text>
              </View>
            );
          }}
        />
        <View style={styles.footer}>
          {desktop && index > 0 && (
            <AppButton
              title={language === 'en' ? 'Previous' : 'Quay lại'}
              variant="outline"
              onPress={() => list.current?.scrollToIndex({ index: index - 1, animated: !reduceMotion })}
            />
          )}
          <View
            style={styles.dots}
            accessible
            accessibilityLabel={`${c.page} ${index + 1}/${c.slides.length}`}
          >
            {c.slides.map((slide, dotIndex) => (
              <View key={slide.title} style={[styles.dot, dotIndex === index && styles.dotActive]} />
            ))}
          </View>
          <AppButton title={index === c.slides.length - 1 ? c.start : c.next} onPress={next} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: Colors.background },
  safe: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
  },
  logo: { ...Typography.label, color: Colors.primary, letterSpacing: 1.6 },
  skip: { ...Typography.bodyBold, color: Colors.primary },
  language: { ...Typography.bodyBold, color: Colors.accentDark },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  topAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  slide: { paddingHorizontal: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  visualCard: {
    width: 210,
    height: 210,
    borderRadius: Radius.xxl,
    borderCurve: 'continuous',
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  visualOrb: {
    width: 132,
    height: 132,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadge: {
    position: 'absolute',
    bottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  stepBadgeText: { ...Typography.label },
  title: { ...Typography.h1, color: Colors.textPrimary, textAlign: 'center', marginTop: Spacing.xl },
  body: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.md,
    maxWidth: 330,
  },
  footer: { padding: Spacing.lg, gap: Spacing.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm },
  dot: { width: 8, height: 8, borderRadius: Radius.full, backgroundColor: Colors.borderStrong },
  dotActive: { width: 28, backgroundColor: Colors.primary },
});
