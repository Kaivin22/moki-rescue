import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import type { ProviderStatus } from '@/src/types/rescue';
import { rescueApi } from '../api/rescueApi';
import { ApiClientError } from '../api/client';

type Mode = 'shop' | 'current';
type Props = {
  status?: ProviderStatus;
  teamLabel: string;
  canChange: boolean;
  lockReason?: string | null;
  english: boolean;
  save: typeof rescueApi.setAvailability;
};

export function ProviderAvailabilityCard({ status, teamLabel, canChange, lockReason, english, save }: Props) {
  const [draft, setDraft] = useState<Mode | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const available = status?.available ?? false;
  const expiry = status?.departureExpiresAt;
  const mode = (!available && draft) || (expiry ? 'current' : 'shop');
  const title = english ? 'Available for requests' : 'Sẵn sàng nhận ca';
  const labels = {
    shop: english ? 'Shop' : 'Cửa hàng',
    current: english ? 'Current location' : 'Vị trí hiện tại',
  };
  const disabled = !canChange || busy;
  const canEditDeparture = !busy && (!available || canChange);

  async function change(nextAvailable: boolean, nextMode: Mode) {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (nextAvailable && nextMode === 'current') {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!mounted.current) return;
        if (!permission.granted) {
          setMessage(
            english
              ? 'Allow location access or choose your shop.'
              : 'Hãy cho phép lấy vị trí hoặc chọn cửa hàng.',
          );
          return;
        }
        // Expo Web accepts browser position options and otherwise reuses a fix indefinitely.
        const options = { accuracy: Location.Accuracy.High, maximumAge: 0, timeout: 12000 };
        const balancedOptions = { accuracy: Location.Accuracy.Balanced, maximumAge: 15000, timeout: 10000 };
        let fix = null;
        try {
          fix = await Location.getCurrentPositionAsync(options);
        } catch {
          try {
            fix = await Location.getCurrentPositionAsync(balancedOptions);
          } catch {
            fix = await Location.getLastKnownPositionAsync({ maxAge: 120000 });
          }
        }
        if (!mounted.current) return;
        if (!fix || fix.coords.accuracy == null || !Number.isFinite(fix.timestamp)) {
          setMessage(
            english
              ? 'Could not get an accurate fix. Try again or choose your shop.'
              : 'Chưa lấy được vị trí GPS (có thể do đang ở trong nhà). Hãy thử lại hoặc chọn xuất phát từ Cửa hàng.',
          );
          return;
        }
        await save({
          available: true,
          departureMode: 'current',
          latitude: fix.coords.latitude,
          longitude: fix.coords.longitude,
          accuracyM: Math.min(Math.max(0, fix.coords.accuracy), 999),
          recordedAt: new Date(fix.timestamp).toISOString(),
        });
        if (mounted.current && fix.coords.accuracy > 150) {
          setMessage(
            english
              ? `Saved with coarse GPS (±${Math.round(fix.coords.accuracy)}m). If you are indoors or on a PC, switch departure to Shop for accurate routing.`
              : `Đã lưu vị trí nhưng sai số GPS khá lớn (±${Math.round(fix.coords.accuracy)} m). Nếu đang ở trong nhà hoặc dùng máy tính, hãy chọn xuất phát từ Cửa hàng để dẫn đường chuẩn hơn.`,
          );
        }
      } else {
        await save({ available: nextAvailable, departureMode: 'shop' });
      }
      if (mounted.current) {
        setDraft(null);
        setEditing(false);
      }
    } catch (error) {
      if (mounted.current)
        setMessage(
          error instanceof ApiClientError
            ? error.message
            : english
              ? 'Could not update readiness. Try again.'
              : 'Chưa cập nhật được trạng thái. Hãy thử lại.',
        );
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function choose(value: Mode) {
    if (available && value !== mode) {
      void change(true, value);
      return;
    }
    setDraft(value);
    setMessage('');
    setEditing(false);
  }

  return (
    <View style={[styles.card, Shadow.card, available && styles.cardActive]}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <View style={styles.statusRow}>
            <View style={[styles.statusBadge, available ? styles.badgeLive : styles.badgeIdle]}>
              <View style={[styles.statusDot, available ? styles.dotLive : styles.dotIdle]} />
              <Text style={[styles.statusText, available ? styles.statusTextLive : styles.statusTextIdle]}>
                {available
                  ? english
                    ? 'Online · Receiving offers'
                    : 'Đang trực · Nhận ca'
                  : english
                    ? 'Offline'
                    : 'Đang tắt nhận ca'}
              </Text>
            </View>
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.note}>{teamLabel}</Text>
        </View>
        <Switch
          accessibilityLabel={title}
          value={available}
          disabled={disabled}
          onValueChange={(value) => void change(value, mode)}
          trackColor={{ false: Colors.borderStrong, true: Colors.success }}
          thumbColor={Colors.white}
        />
      </View>
      {!canChange && !busy && lockReason ? (
        <View style={styles.lockBanner} accessibilityRole="alert">
          <Ionicons name="lock-closed-outline" size={16} color={Colors.warning} />
          <Text style={styles.lockBannerText}>{lockReason}</Text>
        </View>
      ) : null}
      {status && 'departureExpiresAt' in status && (
        <>
          <View style={styles.departureBox}>
            <Ionicons name="navigate-outline" size={16} color={Colors.primary} />
            <Text style={[styles.departureText, styles.flex]}>
              {english ? 'Depart from' : 'Xuất phát từ'}: {labels[mode]}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={english ? 'Change departure point' : 'Đổi điểm xuất phát'}
              accessibilityState={{ expanded: editing, disabled: !canEditDeparture }}
              disabled={!canEditDeparture}
              style={[styles.action, !canEditDeparture && styles.actionDisabled]}
              onPress={() => setEditing(!editing)}
            >
              <Text style={styles.link}>
                {editing ? (english ? 'Close' : 'Đóng') : english ? 'Change' : 'Đổi'}
              </Text>
            </Pressable>
          </View>
          {editing && (
            <View accessibilityRole="radiogroup" style={styles.optionGroup}>
              {(['shop', 'current'] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityLabel={labels[value]}
                  accessibilityState={{ checked: value === mode, disabled: !canEditDeparture }}
                  disabled={!canEditDeparture}
                  style={[styles.option, value === mode && styles.optionSelected]}
                  onPress={() => choose(value)}
                >
                  <Ionicons
                    name={value === mode ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={value === mode ? Colors.primaryDeep : Colors.textMuted}
                  />
                  <Text style={value === mode ? styles.link : styles.note}>{labels[value]}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {mode === 'current' && available && expiry && (
            <View style={styles.row}>
              <Text style={[styles.note, styles.flex]}>
                {english ? 'GPS valid until' : 'GPS có hiệu lực đến'}{' '}
                {new Date(expiry).toLocaleTimeString(english ? 'en-GB' : 'vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={english ? 'Refresh location' : 'Cập nhật vị trí'}
                disabled={disabled}
                style={styles.action}
                onPress={() => void change(true, 'current')}
              >
                <Text style={styles.link}>{english ? 'Refresh location' : 'Cập nhật vị trí'}</Text>
              </Pressable>
            </View>
          )}
          {mode === 'current' && !available && (
            <Text style={styles.note}>
              {expiry
                ? english
                  ? 'Readiness paused. Get a new location when you turn it back on.'
                  : 'Đã tạm dừng nhận ca. Bật sẵn sàng để lấy vị trí mới.'
                : english
                  ? 'When ready, share one GPS fix as your departure point.'
                  : 'Khi bật sẵn sàng, app lấy GPS một lần làm điểm xuất phát.'}
            </Text>
          )}
        </>
      )}
      {busy && (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {english ? 'Updating…' : 'Đang cập nhật…'}
        </Text>
      )}
      {message ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.cardBg,
  },
  cardActive: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.success,
  },
  statusRow: { flexDirection: 'row', marginBottom: 4 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  badgeLive: { backgroundColor: Colors.cardBg },
  badgeIdle: { backgroundColor: Colors.surfaceMuted },
  statusDot: { width: 8, height: 8, borderRadius: Radius.full },
  dotLive: { backgroundColor: Colors.success },
  dotIdle: { backgroundColor: Colors.textMuted },
  statusText: { ...Typography.label },
  statusTextLive: { color: Colors.success },
  statusTextIdle: { color: Colors.textSecondary },
  departureBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.md,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  departureText: { ...Typography.caption, color: Colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  title: { ...Typography.h3, color: Colors.textPrimary },
  note: { ...Typography.caption, color: Colors.textSecondary },
  error: { ...Typography.caption, color: Colors.error },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  actionDisabled: { opacity: 0.45 },
  optionGroup: { gap: 6 },
  option: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceMuted,
  },
  optionSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  lockBannerText: { ...Typography.caption, color: Colors.warning, flex: 1 },
  link: { ...Typography.bodyBold, color: Colors.primaryDeep },
});
