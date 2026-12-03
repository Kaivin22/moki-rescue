import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { useRouter, type Href } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { RefreshAction } from '@/src/components/atoms/RefreshAction';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { Colors } from '@/src/constants/colors';
import { Spacing } from '@/src/constants/spacing';

export function OperatorPage({
  title,
  children,
  fallback = '/operator',
  hideBack = false,
  width = 'standard',
  onRefresh,
  refreshing = false,
}: {
  title: string;
  children: React.ReactNode;
  fallback?: Href;
  hideBack?: boolean;
  width?: keyof typeof PageWidths;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const { desktop } = useResponsiveLayout();
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScreenHeader
        title={title}
        hideBack={hideBack}
        rightAction={
          desktop && onRefresh ? <RefreshAction onPress={onRefresh} busy={refreshing} /> : undefined
        }
        onBack={hideBack ? undefined : () => (router.canGoBack() ? router.back() : router.replace(fallback))}
      />
      <ScrollView
        contentContainerStyle={[styles.content, desktop && { maxWidth: PageWidths[width], padding: 32 }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
        }
      >
        <View style={{ gap: 16, width: '100%', maxWidth: desktop ? PageWidths[width] : undefined }}>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: Spacing.md,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
});
