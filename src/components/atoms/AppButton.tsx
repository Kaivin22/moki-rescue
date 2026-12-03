import { useEffect, useState } from 'react';
import {
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  StyleProp,
  Animated,
  Pressable,
  GestureResponderEvent,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/src/constants/colors';
import { Spacing, Radius, Typography as Typo } from '@/src/constants/spacing';
import { Duration, Spring, Scale } from '@/src/constants/motion';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';

type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'ghost' | 'outline' | 'destructive';

interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  size?: 'sm' | 'md';
  leftIcon?: keyof typeof Ionicons.glyphMap;
}

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  textStyle,
  fullWidth = true,
  accessibilityLabel,
  size = 'md',
  leftIcon,
}: AppButtonProps) {
  const reduceMotion = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  // Crossfade giữa text và spinner
  const [textOpacity] = useState(() => new Animated.Value(loading ? 0 : 1));
  const [spinnerOpacity] = useState(() => new Animated.Value(loading ? 1 : 0));
  // Fade opacity khi disabled
  const [containerOpacity] = useState(() => new Animated.Value(disabled ? 0.5 : 1));

  useEffect(() => {
    Animated.timing(textOpacity, {
      toValue: loading ? 0 : 1,
      duration: reduceMotion ? 0 : Duration.fast,
      useNativeDriver: true,
    }).start();
    Animated.timing(spinnerOpacity, {
      toValue: loading ? 1 : 0,
      duration: reduceMotion ? 0 : Duration.fast,
      useNativeDriver: true,
    }).start();
  }, [loading, reduceMotion, textOpacity, spinnerOpacity]);

  useEffect(() => {
    Animated.timing(containerOpacity, {
      toValue: disabled ? 0.5 : 1,
      duration: reduceMotion ? 0 : Duration.normal,
      useNativeDriver: true,
    }).start();
  }, [disabled, containerOpacity, reduceMotion]);

  const animateTo = (toValue: number) => {
    if (reduceMotion) return;
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      ...Spring.press,
    }).start();
  };

  const handlePressIn = (_e: GestureResponderEvent) => animateTo(Scale.press);
  const handlePressOut = (_e: GestureResponderEvent) => animateTo(1);

  // Flex, width và margin phải nằm trên Pressable vì đây là phần tử
  // tham gia layout của hàng/cột cha. Nếu để các thuộc tính này trên
  // Animated.View bên trong, các nhóm hai hoặc ba nút có thể bị cắt.
  const flattenedStyle = StyleSheet.flatten(style) ?? {};
  const {
    alignSelf,
    flex,
    flexBasis,
    flexGrow,
    flexShrink,
    width,
    minWidth,
    maxWidth,
    height,
    minHeight,
    maxHeight,
    margin,
    marginBottom,
    marginEnd,
    marginHorizontal,
    marginLeft,
    marginRight,
    marginStart,
    marginTop,
    marginVertical,
    ...buttonVisualStyle
  } = flattenedStyle;
  const wrapperStyle: ViewStyle = {
    alignSelf,
    flex,
    flexBasis,
    flexGrow,
    flexShrink,
    width,
    minWidth,
    maxWidth,
    height,
    minHeight,
    maxHeight,
    margin,
    marginBottom,
    marginEnd,
    marginHorizontal,
    marginLeft,
    marginRight,
    marginStart,
    marginTop,
    marginVertical,
  };
  const participatesInFlexRow = flex !== undefined || flexGrow !== undefined || flexBasis !== undefined;

  const getContainerStyle = (): ViewStyle => {
    switch (variant) {
      case 'primary':
        return {
          backgroundColor: Colors.accent,
          borderWidth: 1,
          borderColor: Colors.limeBorder,
        };
      case 'brand':
        return { backgroundColor: Colors.primaryDeep };
      case 'secondary':
        return {
          backgroundColor: Colors.cardBg,
          borderWidth: 1.5,
          borderColor: Colors.primaryBorder,
        };
      case 'outline':
        return {
          backgroundColor: Colors.primarySoft,
          borderWidth: 1.5,
          borderColor: Colors.primary,
        };
      case 'ghost':
        return { backgroundColor: 'transparent' };
      case 'destructive':
        return { backgroundColor: Colors.error };
      default:
        return { backgroundColor: Colors.accent };
    }
  };

  const getSpinnerColor = () => {
    if (variant === 'destructive' || variant === 'brand') return Colors.white;
    if (variant === 'primary') return Colors.textOnAccent;
    return Colors.primary;
  };

  const getTextStyle = (): TextStyle => {
    switch (variant) {
      case 'primary':
        return { color: Colors.textOnAccent };
      case 'brand':
      case 'destructive':
        return { color: Colors.white };
      case 'secondary':
      case 'outline':
      case 'ghost':
        return { color: Colors.primaryDeep };
      default:
        return { color: Colors.textOnAccent };
    }
  };

  const iconColor =
    variant === 'destructive' || variant === 'brand'
      ? Colors.white
      : variant === 'primary'
        ? Colors.textOnAccent
        : Colors.primaryDeep;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[styles.wrapper, fullWidth && !participatesInFlexRow && styles.fullWidth, wrapperStyle]}
    >
      <Animated.View
        style={[
          styles.button,
          size === 'sm' && { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
          getContainerStyle(),
          fullWidth && styles.fullWidth,
          { transform: [{ scale }], opacity: containerOpacity },
          buttonVisualStyle,
        ]}
      >
        {/* Spinner nằm chồng, chỉ mount khi đang loading để tránh role="progressbar" ẩn và tiết kiệm compositor */}
        {loading ? (
          <Animated.View style={[styles.spinnerLayer, { opacity: spinnerOpacity }]} pointerEvents="none">
            <ActivityIndicator color={getSpinnerColor()} accessibilityLabel={accessibilityLabel || title} />
          </Animated.View>
        ) : null}

        <Animated.View style={[styles.contentRow, { opacity: textOpacity }]}>
          {leftIcon ? <Ionicons name={leftIcon} size={size === 'sm' ? 18 : 20} color={iconColor} /> : null}
          <Animated.Text style={[styles.text, Typo.bodyBold, getTextStyle(), textStyle]}>
            {title}
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { minWidth: 0, maxWidth: '100%', flexShrink: 1 },
  button: {
    minHeight: 52,
    borderRadius: Radius.lg,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minWidth: 0,
    flexShrink: 1,
  },
  fullWidth: {
    width: '100%',
  },
  text: {
    textAlign: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  spinnerLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
