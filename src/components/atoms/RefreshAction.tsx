import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { useI18n } from '@/src/i18n';
export function RefreshAction({ onPress, busy = false }: { onPress: () => void; busy?: boolean }) {
  const en = useI18n((s) => s.language === 'en');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={en ? 'Refresh' : 'Tải lại'}
      disabled={busy}
      onPress={onPress}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      {busy ? (
        <ActivityIndicator color={Colors.primary} />
      ) : (
        <Ionicons name="refresh-outline" size={22} color={Colors.primary} />
      )}
    </Pressable>
  );
}
