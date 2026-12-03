import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
export function Disclosure({
  title,
  children,
  initiallyOpen = false,
}: {
  title: string;
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.primary} />
        <Text style={{ ...Typography.bodyBold, color: Colors.primary }}>{title}</Text>
      </Pressable>
      {open && children}
    </View>
  );
}
