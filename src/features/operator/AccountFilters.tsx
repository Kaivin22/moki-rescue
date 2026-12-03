import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
import type { AccountFilter } from './accountsApi';
const values: AccountFilter[] = ['all', 'pending', 'active', 'rejected'];
export function AccountFilters({
  value,
  onChange,
  en,
}: {
  value: AccountFilter;
  onChange: (value: AccountFilter) => void;
  en: boolean;
}) {
  const labels = en
    ? ['All', 'Pending', 'Approved', 'Rejected']
    : ['Tất cả', 'Chờ duyệt', 'Đã duyệt', 'Đã từ chối'];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.track}>
      {values.map((item, i) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityLabel={labels[i]}
          accessibilityState={{ selected: value === item }}
          onPress={() => onChange(item)}
          style={[s.option, value === item && s.active]}
        >
          <Text style={[s.label, value === item && s.selected]}>{labels[i]}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  track: { flexGrow: 1, gap: 4, padding: 4, backgroundColor: Colors.surface, borderRadius: 12 },
  option: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  active: { backgroundColor: Colors.cardBg },
  label: { ...Typography.caption, color: Colors.textSecondary },
  selected: { color: Colors.primary, ...Typography.bodyBold },
});
