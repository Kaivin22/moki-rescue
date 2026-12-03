import { useState } from 'react';
import { TextInput, View, Text, StyleSheet, TextInputProps, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/src/constants/colors';
import { Spacing, Radius, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';

interface AppInputProps extends TextInputProps {
  label?: string;
  error?: string;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  isPassword?: boolean;
}

export function AppInput({ label, error, leftIcon, isPassword, style, ...props }: AppInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const language = useI18n((state) => state.language);

  return (
    <View style={[styles.container, style]}>
      {label && <Text style={[styles.label, Typography.label]}>{label}</Text>}

      <View style={[styles.inputContainer, isFocused && styles.inputFocused, !!error && styles.inputError]}>
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={20}
            color={error ? Colors.error : isFocused ? Colors.primary : Colors.secondary}
            style={styles.leftIcon}
          />
        )}

        <TextInput
          {...props}
          style={[styles.input, Typography.body, props.multiline && styles.multiline]}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityHint={error ?? props.accessibilityHint}
          aria-invalid={Boolean(error)}
          placeholderTextColor={props.placeholderTextColor ?? Colors.secondary}
          secureTextEntry={isPassword && !showPassword}
          onFocus={(e) => {
            setIsFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            props.onBlur?.(e);
          }}
        />

        {isPassword && (
          <TouchableOpacity
            onPress={() => setShowPassword(!showPassword)}
            style={styles.eyeIcon}
            accessibilityRole="button"
            accessibilityLabel={
              showPassword
                ? language === 'en'
                  ? 'Hide password'
                  : 'Ẩn mật khẩu'
                : language === 'en'
                  ? 'Show password'
                  : 'Hiện mật khẩu'
            }
          >
            <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={20} color={Colors.secondary} />
          </TouchableOpacity>
        )}
      </View>

      {error && (
        <Text accessibilityRole="alert" style={[styles.errorText, Typography.caption]}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.md,
    minWidth: 0,
    width: '100%',
  },
  label: {
    color: Colors.primaryDeep,
    marginBottom: Spacing.xs,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceMuted,
    borderCurve: 'continuous',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    minHeight: 52,
    paddingHorizontal: Spacing.md,
  },
  inputFocused: {
    backgroundColor: Colors.cardBg,
    borderColor: Colors.focus,
    borderWidth: 1.5,
  },
  inputError: {
    backgroundColor: Colors.errorSubtle,
    borderColor: Colors.error,
    borderWidth: 1.5,
  },
  leftIcon: {
    marginRight: Spacing.sm,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    minWidth: 0,
    minHeight: 52,
    paddingVertical: 12,
  },
  multiline: { minHeight: 112, textAlignVertical: 'top' },
  eyeIcon: {
    width: 44,
    height: 44,
    marginRight: -Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    color: Colors.error,
    marginTop: Spacing.xs,
  },
});
