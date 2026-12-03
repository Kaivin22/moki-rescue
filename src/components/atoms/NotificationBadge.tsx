import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';

export function NotificationBadge({ count = 0 }: { count?: number }) {
  if (count <= 0) return null;
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 22,
    minHeight: 22,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: Colors.notificationBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { ...Typography.caption, fontWeight: '700', color: Colors.notificationBadgeText },
});
