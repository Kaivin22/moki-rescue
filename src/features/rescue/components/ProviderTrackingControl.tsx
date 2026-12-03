import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useI18n } from '@/src/i18n';
import { Colors } from '@/src/constants/colors';
import { Spacing, Typography } from '@/src/constants/spacing';
import { useAuthStore } from '@/src/stores/authStore';
import { startLiveLocation, stopLiveLocation, useLiveLocation } from '../services/liveLocation';

export function ProviderTrackingControl({ requestId }: { requestId: string }) {
  const en = useI18n((s) => s.language === 'en');
  const userId = useAuthStore((s) => s.user?.id);
  const sharing = useLiveLocation();
  const enabled = sharing.requestId === requestId && sharing.mode !== 'off';
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    if (!userId) return;
    setBusy(true);
    setFailed(false);
    try {
      if (enabled) await stopLiveLocation();
      else await startLiveLocation(requestId, userId);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const error = failed || sharing.error;
  return (
    <View style={{ gap: Spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
        <Text style={{ ...Typography.bodyBold, color: Colors.textPrimary, flex: 1 }}>
          {en ? 'Share location with customer' : 'Chia sẻ vị trí cho khách'}
        </Text>
        <Switch
          accessibilityLabel={en ? 'Share location with customer' : 'Chia sẻ vị trí cho khách'}
          value={enabled}
          disabled={busy}
          onValueChange={() => void toggle()}
        />
      </View>
      <Text
        accessibilityRole={error ? 'alert' : undefined}
        style={{ ...Typography.caption, color: error ? Colors.error : Colors.textSecondary }}
      >
        {error
          ? sharing.error === 'permission'
            ? en
              ? 'Location permission is blocked. Enable it in device settings and try again.'
              : 'Ứng dụng chưa có quyền vị trí. Hãy bật quyền vị trí trong cài đặt thiết bị.'
            : sharing.error === 'gps'
              ? en
                ? 'GPS signal is weak or inaccurate (>150m, common indoors). Move to an open area to update.'
                : 'Tín hiệu GPS đang yếu hoặc sai số lớn (>150m, thường gặp khi ở trong nhà). Hãy ra nơi thoáng hơn để tự cập nhật.'
              : en
                ? 'Could not send location to server. Check your internet connection and try again.'
                : 'Chưa gửi được vị trí lên máy chủ. Kiểm tra kết nối mạng rồi thử lại.'
          : enabled && sharing.mode === 'foreground'
            ? en
              ? 'Keep this app open to update your location.'
              : 'Giữ app mở để cập nhật vị trí.'
            : en
              ? 'Sharing stops when you meet the customer or the case ends.'
              : 'Tự dừng khi đã gặp khách hoặc ca kết thúc.'}
      </Text>
    </View>
  );
}
