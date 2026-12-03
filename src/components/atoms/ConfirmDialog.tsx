import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';
import { AppButton } from './AppButton';

export interface DialogAction {
  text: string;
  style?: 'cancel' | 'destructive' | 'default';
  onPress?: () => unknown;
}
export function ContentDialog({
  visible,
  title,
  children,
  onClose,
}: {
  visible: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const en = useI18n((s) => s.language === 'en');
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={[s.dialog, { maxWidth: 760 }]} accessibilityViewIsModal>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>
              {title}
            </Text>
            <AppButton title={en ? 'Close' : 'Đóng'} variant="outline" fullWidth={false} onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 16, paddingBottom: 16 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
export function ConfirmDialog({
  visible,
  title,
  message,
  actions,
  onClose,
}: {
  visible: boolean;
  title: string;
  message: string;
  actions?: DialogAction[];
  onClose: () => void;
}) {
  const en = useI18n((s) => s.language === 'en');
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');
  const buttons = actions?.length ? actions : [{ text: en ? 'OK' : 'Đã hiểu' }];
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (busy === null) onClose();
      }}
    >
      <View style={s.backdrop}>
        <View style={s.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={s.title}>
            {title}
          </Text>
          <ScrollView style={s.message}>
            <Text style={s.body}>{message}</Text>
          </ScrollView>
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <View style={s.actions}>
            {buttons.map((action, index) => (
              <AppButton
                key={index}
                title={action.text}
                variant={
                  action.style === 'cancel'
                    ? 'outline'
                    : action.style === 'destructive'
                      ? 'destructive'
                      : 'primary'
                }
                loading={busy === index}
                disabled={busy !== null}
                onPress={() => {
                  setBusy(index);
                  setError('');
                  void Promise.resolve()
                    .then(() => action.onPress?.())
                    .then(onClose)
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : en ? 'Please try again.' : 'Hãy thử lại.'),
                    )
                    .finally(() => setBusy(null));
                }}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
interface PendingDialog {
  id: number;
  title: string;
  message: string;
  actions?: DialogAction[];
}
let sequence = 0;
let current: PendingDialog | null = null;
const queue: PendingDialog[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
export const appDialog = {
  alert(title: string, message = '', actions?: DialogAction[]) {
    const next = { id: ++sequence, title, message, actions };
    if (current) queue.push(next);
    else current = next;
    emit();
  },
};
export function DialogHost() {
  const dialog = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
    () => null,
  );
  return dialog ? (
    <ConfirmDialog
      key={dialog.id}
      visible
      title={dialog.title}
      message={dialog.message}
      actions={dialog.actions}
      onClose={() => {
        current = queue.shift() ?? null;
        emit();
      }}
    />
  ) : null;
}
const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    borderRadius: 24,
    padding: 24,
    backgroundColor: Colors.cardBg,
    gap: 16,
  },
  title: { ...Typography.h3, color: Colors.textPrimary },
  body: { ...Typography.body, color: Colors.textSecondary },
  message: { flexGrow: 0 },
  error: { ...Typography.body, color: Colors.error },
  actions: { gap: 8 },
});
