import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/src/components/atoms/AppButton';
import { Colors } from '@/src/constants/colors';
import { Radius, Spacing, Typography } from '@/src/constants/spacing';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useCopy } from '@/src/i18n';
import { useSupportContact } from './supportContact';

const COPY = {
  vi: {
    entry: 'Liên hệ quản trị viên',
    close: 'Đóng',
    title: 'Liên hệ quản trị viên',
    purpose: 'Hỗ trợ sự cố ứng dụng hoặc vấn đề trong ca cứu hộ.',
    connectionTitle: 'Chưa kết nối được',
    connectionBody: 'Nếu còn sóng điện thoại, bạn có thể gọi quản trị viên khi không có Internet.',
    hotline: 'Số điện thoại hỗ trợ',
    hours: 'Giờ trực (giờ Việt Nam)',
    unknownHours: 'Chưa công bố giờ trực.',
    unconfigured: 'Chưa thiết lập số điện thoại quản trị viên.',
    call: 'Gọi quản trị viên',
    callFailed: 'Không mở được ứng dụng Điện thoại. Hãy nhập số trên vào trình gọi điện.',
    prepare:
      'Khi gọi, cho biết tên đường hoặc mốc gần bạn và sự cố của xe. Nếu đã gửi yêu cầu, hãy báo người trực để họ kiểm tra trước khi tìm đội khác.',
    noAnswer: 'Nếu không liên hệ được',
    alternative:
      'Bạn có thể gọi tiệm sửa xe hoặc dịch vụ kéo xe qua số đã lưu. Chỉ chờ tại điểm hẹn khi có người xác nhận sẽ đến.',
  },
  en: {
    entry: 'Contact administrator',
    close: 'Close',
    title: 'Contact administrator',
    purpose: 'Help with app problems or issues during a rescue.',
    connectionTitle: 'Could not connect',
    connectionBody: 'If your phone has voice service, you can call an administrator without internet access.',
    hotline: 'Support phone number',
    hours: 'Hours (Vietnam time)',
    unknownHours: 'Dispatch hours have not been published.',
    unconfigured: 'No administrator phone number has been configured.',
    call: 'Call administrator',
    callFailed: 'Could not open the Phone app. Open your dialer and enter the number above.',
    prepare:
      'Share your street or a nearby landmark and what happened to the bike. If you already sent a request, tell dispatch so they can check before contacting another team.',
    noAnswer: 'If no one answers',
    alternative:
      'Use a saved number for a repair shop or towing service. Wait at the meeting point once someone confirms they are coming.',
  },
} as const;

type SupportMode = 'general' | 'connection';
const OpenDispatchSupport = createContext<((mode: SupportMode) => void) | null>(null);

export function useOpenDispatchSupport() {
  return useContext(OpenDispatchSupport);
}

export function DispatchSupportProvider({ children }: { children: ReactNode }) {
  useSupportContact();
  const { desktop } = useResponsiveLayout();
  const [mode, setMode] = useState<SupportMode | null>(null);
  const reduceMotion = useReduceMotion();
  const close = () => setMode(null);

  return (
    <OpenDispatchSupport.Provider value={setMode}>
      {children}
      <Modal
        visible={mode !== null}
        transparent={desktop}
        presentationStyle={desktop ? 'overFullScreen' : 'fullScreen'}
        animationType={reduceMotion ? 'none' : 'slide'}
        onRequestClose={close}
      >
        {mode ? (
          <View
            style={
              desktop
                ? {
                    flex: 1,
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: 24,
                    backgroundColor: Colors.overlay,
                  }
                : { flex: 1 }
            }
          >
            <View
              style={
                desktop
                  ? { width: '100%', maxWidth: 520, height: '85%', borderRadius: 24, overflow: 'hidden' }
                  : { flex: 1 }
              }
            >
              <SafeAreaProvider>
                <DispatchSupportView mode={mode} onClose={close} />
              </SafeAreaProvider>
            </View>
          </View>
        ) : null}
      </Modal>
    </OpenDispatchSupport.Provider>
  );
}

export function DispatchSupportEntry({
  connection = false,
  variant = 'outline',
}: {
  connection?: boolean;
  variant?: 'outline' | 'ghost';
}) {
  const c = useCopy(COPY);
  const openSupport = useContext(OpenDispatchSupport);
  return (
    <AppButton
      title={c.entry}
      variant={variant}
      onPress={() => openSupport?.(connection ? 'connection' : 'general')}
    />
  );
}

function DispatchSupportView({ mode, onClose }: { mode: SupportMode; onClose: () => void }) {
  const c = useCopy(COPY);
  const contact = useSupportContact();
  const phone = contact.data?.phone ?? '';
  const hours = contact.data?.hours ?? '';
  const [callFailed, setCallFailed] = useState(false);
  const call = async () => {
    setCallFailed(false);
    try {
      await Linking.openURL(`tel:${phone}`);
    } catch {
      setCallFailed(true);
    }
  };

  return (
    <SafeAreaView style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          {c.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={c.close}
          onPress={onClose}
          style={styles.close}
        >
          <Ionicons name="close" size={20} color={Colors.primary} />
          <Text style={styles.closeLabel}>{c.close}</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.body}>{c.purpose}</Text>
        {mode === 'connection' && (
          <View style={styles.connection}>
            <Text accessibilityRole="header" style={styles.section}>
              {c.connectionTitle}
            </Text>
            <Text style={styles.body}>{c.connectionBody}</Text>
          </View>
        )}
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.section}>
            {c.hotline}
          </Text>
          {phone ? (
            <>
              <Text selectable style={styles.phone}>
                {phone}
              </Text>
              <Text style={styles.body}>{hours ? `${c.hours}: ${hours}` : c.unknownHours}</Text>
              <AppButton title={c.call} onPress={() => void call()} />
              {callFailed && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {c.callFailed}
                </Text>
              )}
              <Text style={styles.body}>{c.prepare}</Text>
            </>
          ) : (
            <Text style={styles.body}>{c.unconfigured}</Text>
          )}
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.section}>
            {c.noAnswer}
          </Text>
          <Text style={styles.body}>{c.alternative}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flexShrink: 0,
    backgroundColor: Colors.cardBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  close: {
    minWidth: 88,
    minHeight: 48,
    flexDirection: 'row',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  closeLabel: { ...Typography.bodyBold, color: Colors.primary },
  headerTitle: { ...Typography.h3, flex: 1, color: Colors.textPrimary },
  scroll: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md },
  card: { padding: Spacing.md, gap: Spacing.sm, borderRadius: Radius.xl, backgroundColor: Colors.cardBg },
  connection: { padding: Spacing.md, gap: Spacing.sm, borderRadius: Radius.xl, backgroundColor: Colors.sky },
  section: { ...Typography.bodyBold, color: Colors.textPrimary },
  phone: { ...Typography.h2, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  body: { ...Typography.body, color: Colors.textSecondary },
  error: { ...Typography.caption, color: Colors.error },
});
