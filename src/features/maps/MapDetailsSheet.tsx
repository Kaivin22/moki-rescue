import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Keyboard, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useCopy } from '@/src/i18n';
import { clampSheetHeight, shouldExpandSheet } from './sheetGestures';

const COPY = {
  vi: {
    expand: 'Kéo lên hoặc chạm để mở hết thông tin',
    collapse: 'Kéo xuống hoặc chạm để thu gọn xem bản đồ',
    hint: 'Kéo lên hết để nhập chi tiết, kéo xuống lại để xem bản đồ.',
  },
  en: {
    expand: 'Drag up or tap to expand full details',
    collapse: 'Drag down or tap to collapse to map',
    hint: 'Drag all the way up for details, or drag back down to view the map.',
  },
};

// The responder owns gesture-local mutable values, not React render state.
function createSheetResponder(
  bodyHeight: Animated.Value,
  initialExpanded: boolean,
  maximum: number,
  onExpandedChange: (expanded: boolean) => void,
  reduceMotion: boolean,
) {
  let dragStart = initialExpanded ? maximum : 0;
  let dragHeight = dragStart;
  let didDrag = false;
  const finish = (velocityY: number) => {
    const next = shouldExpandSheet(dragHeight, maximum, velocityY);
    onExpandedChange(next);
    const target = next ? maximum : 0;
    dragStart = target;
    dragHeight = target;
    Animated.timing(bodyHeight, {
      toValue: target,
      duration: reduceMotion ? 0 : 200,
      useNativeDriver: false,
    }).start();
    setTimeout(() => {
      didDrag = false;
    }, 80);
  };
  const responder = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      Math.abs(gesture.dy) > 5 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      Keyboard.dismiss();
      didDrag = true;
      dragStart = initialExpanded ? maximum : 0;
      dragHeight = dragStart;
      bodyHeight.stopAnimation((height) => {
        dragStart = height;
        dragHeight = height;
      });
    },
    onPanResponderMove: (_, gesture) => {
      dragHeight = clampSheetHeight(dragStart - gesture.dy, maximum);
      bodyHeight.setValue(dragHeight);
    },
    onPanResponderRelease: (_, gesture) => finish(gesture.vy),
    onPanResponderTerminate: () => finish(0),
    onPanResponderTerminationRequest: () => false,
  });
  return {
    panHandlers: responder.panHandlers,
    wasDragging: () => didDrag,
  };
}

/** Only the header owns the drag gesture; form scrolling and map gestures stay independent. */
export function MapDetailsSheet({
  title,
  availableHeight,
  expanded,
  onExpandedChange,
  children,
  footer,
}: {
  title: string;
  availableHeight: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { desktop } = useResponsiveLayout();
  const c = useCopy(COPY);
  const reduceMotion = useReduceMotion();
  const [headerHeight, setHeaderHeight] = useState(80);
  const [footerHeight, setFooterHeight] = useState(80);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [bodyHeight] = useState(() => new Animated.Value(0));
  // Allow dragging almost all the way up (~full available height) so the form is effortless to fill.
  const maximum = Math.max(
    0,
    (keyboardVisible ? availableHeight : Math.max(availableHeight - 12, 0)) - headerHeight - footerHeight,
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    const animation = Animated.timing(bodyHeight, {
      toValue: expanded ? maximum : 0,
      duration: reduceMotion ? 0 : 200,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [bodyHeight, expanded, maximum, reduceMotion]);

  const drag = useMemo(
    () => createSheetResponder(bodyHeight, expanded, maximum, onExpandedChange, reduceMotion),
    [bodyHeight, expanded, maximum, onExpandedChange, reduceMotion],
  );

  if (desktop)
    return (
      <View
        style={{
          width: 420,
          maxWidth: '45%',
          backgroundColor: Colors.cardBg,
          borderLeftWidth: 1,
          borderLeftColor: Colors.border,
        }}
      >
        <View style={{ padding: 24 }}>
          <Text style={styles.title}>{title}</Text>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
        {footer}
      </View>
    );

  return (
    <View style={[styles.sheet, Shadow.floating]}>
      <View {...drag.panHandlers} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
        <Pressable
          style={styles.header}
          accessibilityRole="button"
          accessibilityLabel={expanded ? c.collapse : c.expand}
          accessibilityHint={c.hint}
          accessibilityState={{ expanded }}
          onPress={() => {
            if (drag.wasDragging()) return;
            Keyboard.dismiss();
            onExpandedChange(!expanded);
          }}
        >
          <View style={styles.handle} />
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.chevronPill}>
              <Ionicons
                name={expanded ? 'chevron-down' : 'chevron-up'}
                size={18}
                color={Colors.primaryDeep}
              />
            </View>
          </View>
          <Text style={styles.hint}>{expanded ? c.collapse : c.expand}</Text>
        </Pressable>
      </View>
      <Animated.View
        style={{ height: bodyHeight, overflow: 'hidden' }}
        pointerEvents={expanded ? 'auto' : 'none'}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      >
        {children}
      </Animated.View>
      <View onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}>{footer}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: Colors.cardBg,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    borderTopWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  header: { minHeight: 80, paddingHorizontal: Spacing.lg, paddingVertical: 10, gap: 4 },
  handle: {
    alignSelf: 'center',
    width: 56,
    height: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.borderStrong,
    marginBottom: 6,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title: { ...Typography.h3, color: Colors.textPrimary, flex: 1 },
  chevronPill: {
    width: 34,
    height: 34,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { ...Typography.caption, color: Colors.primary },
});
