import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Radius, Typography } from '@/src/constants/spacing';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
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
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(0));
  const track = useRef<ComponentRef<typeof View>>(null);
  const [trackX, setTrackX] = useState(0);
  const reduceMotion = useReduceMotion();
  const selected = values.indexOf(value);
  const cell = Math.max(0, width - 8) / 4;
  useEffect(() => {
    const animation = Animated.timing(position, {
      toValue: selected * cell,
      duration: reduceMotion ? 0 : 180,
      useNativeDriver: process.env.EXPO_OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [cell, position, reduceMotion, selected]);
  const gesture = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => position.stopAnimation(),
        onPanResponderMove: (_, g) =>
          position.setValue(Math.max(0, Math.min(cell * 3, g.moveX - trackX - 4 - cell / 2))),
        onPanResponderRelease: (_, g) => {
          const index = cell ? Math.max(0, Math.min(3, Math.floor((g.moveX - trackX - 4) / cell))) : selected;
          onChange(values[index]);
          Animated.timing(position, {
            toValue: index * cell,
            duration: reduceMotion ? 0 : 180,
            useNativeDriver: process.env.EXPO_OS !== 'web',
          }).start();
        },
        onPanResponderTerminate: () => position.setValue(selected * cell),
        onPanResponderTerminationRequest: () => false,
      }),
    [cell, onChange, position, reduceMotion, selected, trackX],
  );
  const labels = en
    ? ['All', 'Pending', 'Approved', 'Rejected']
    : ['Tất cả', 'Chờ duyệt', 'Đã duyệt', 'Đã từ chối'];
  return (
    <View
      ref={track}
      accessibilityRole="radiogroup"
      accessibilityLabel={en ? 'Account filter' : 'Lọc tài khoản'}
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
        track.current?.measureInWindow(setTrackX);
      }}
      style={process.env.EXPO_OS === 'web' ? webTrackStyle : styles.track}
      {...gesture.panHandlers}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.thumb, { width: cell, transform: [{ translateX: position }] }]}
      />
      {values.map((item, index) => (
        <Pressable
          key={item}
          accessibilityRole="radio"
          accessibilityLabel={labels[index]}
          accessibilityState={{ checked: value === item }}
          aria-checked={value === item}
          onPress={() => onChange(item)}
          style={styles.option}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={[styles.label, value === item && styles.selected]}
          >
            {labels[index]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: 4,
    minHeight: 48,
  },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: Radius.md - 4,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  option: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  label: { ...Typography.caption, fontSize: 12, color: Colors.textSecondary },
  selected: { fontFamily: Typography.bodyBold.fontFamily, color: Colors.primary },
});
// Let the surrounding page scroll vertically while the control owns horizontal dragging.
const webTrackStyle = { ...styles.track, touchAction: 'pan-y' };
