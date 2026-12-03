import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { navigationDestination } from '@/src/features/rescue/services/navigation';
import { openGoogleMapsNavigation } from '@/src/features/rescue/services/openNavigation';
import { isLiveStatus } from '@/src/features/rescue/status';
import { NavigationTarget } from '../NavigationTarget';
import { ProviderTrackingControl } from '../ProviderTrackingControl';
import { startLiveLocation, stopLiveLocation } from '../../services/liveLocation';
import { AppButton } from '@/src/components/atoms/AppButton';
import { AppInput } from '@/src/components/atoms/AppInput';
import { Colors } from '@/src/constants/colors';
import { useI18n } from '@/src/i18n';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { useRequestMutation } from '@/src/features/rescue/hooks/useRescueQueries';
import type { CancellationReasonCode, RequestDetails } from '@/src/types/rescue';
import { useRescueDetailsCopy } from './rescueDetailsCopy';
import { rescueDetailsStyles as styles } from './rescueDetailsStyles';

const FAIL_REASONS: { code: CancellationReasonCode; vi: string; en: string }[] = [
  {
    code: 'provider_unavailable',
    vi: 'Không thể xử lý sự cố hiện tại',
    en: 'Unable to fix the current issue',
  },
  {
    code: 'customer_unreachable',
    vi: 'Không liên lạc được hoặc khách đã rời đi',
    en: 'Customer unreachable or left',
  },
  { code: 'safety_issue', vi: 'Vấn đề an toàn tại hiện trường', en: 'Safety issue at the location' },
  { code: 'other', vi: 'Lý do khác', en: 'Other reason' },
];

const POST_MEETING_STATUSES = [
  'arrived',
  'diagnosing',
  'awaiting_quote',
  'quote_approved',
  'repairing',
  'transporting',
  'awaiting_completion',
] as const;

export function ProviderRescueActions({
  request,
  compact = false,
}: {
  request: RequestDetails;
  compact?: boolean;
}) {
  const actions = useRequestMutation(request.id);
  const c = useRescueDetailsCopy();
  const english = useI18n((state) => state.language === 'en');
  const [basePrice, setBasePrice] = useState('');
  const [failOpen, setFailOpen] = useState(false);
  const [failReason, setFailReason] = useState<CancellationReasonCode>('provider_unavailable');
  const [failNote, setFailNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const hasMetCustomer = (POST_MEETING_STATUSES as readonly string[]).includes(request.status);

  const runAction = async (action: string, nextWork?: 'repair' | 'transport') => {
    setMessage(null);
    try {
      const initialPrice = action === 'start_trip' ? Number(basePrice) : undefined;
      if (
        action === 'start_trip' &&
        (!basePrice.trim() ||
          !Number.isSafeInteger(initialPrice) ||
          initialPrice! < 0 ||
          initialPrice! > 100_000_000)
      ) {
        setMessage(
          english
            ? 'Enter a base price from 0 to 100,000,000 VND.'
            : 'Nhập giá cơ bản từ 0 đến 100.000.000 đồng.',
        );
        return;
      }
      await actions.action.mutateAsync({
        action,
        version: request.version,
        workType: nextWork,
        basePriceVnd: initialPrice,
      });
      if (action === 'start_trip' && request.assignedProviderId) {
        void startLiveLocation(request.id, request.assignedProviderId).catch(() =>
          setMessage(
            english ? 'Enable location sharing when ready.' : 'Bạn có thể bật chia sẻ vị trí khi sẵn sàng.',
          ),
        );
      }
      if (action === 'request_arrival' || action === 'request_completion') await stopLiveLocation();
    } catch (error) {
      setMessage(error instanceof ApiClientError ? error.message : c.stateError);
    }
  };

  const completeCase = async () => {
    setMessage(null);
    try {
      if (request.status === 'arrived') {
        const updated = await actions.action.mutateAsync({
          action: 'start_diagnosis',
          version: request.version,
        });
        await actions.action.mutateAsync({
          action: 'request_completion',
          version: updated.version,
        });
      } else {
        await actions.action.mutateAsync({
          action: 'request_completion',
          version: request.version,
        });
      }
      await stopLiveLocation();
    } catch (error) {
      setMessage(error instanceof ApiClientError ? error.message : c.stateError);
    }
  };

  const submitNotCompleted = async () => {
    if (failNote.trim().length < 5) {
      setMessage(
        english
          ? 'Please enter a short reason (at least 5 characters) for the customer.'
          : 'Hãy nhập lý do ngắn (ít nhất 5 ký tự) để thông báo rõ cho khách.',
      );
      return;
    }
    setMessage(null);
    try {
      await actions.cancel.mutateAsync({
        reasonCode: failReason,
        note: failNote.trim(),
        expectedVersion: request.version,
      });
      await stopLiveLocation();
      setFailOpen(false);
      setFailNote('');
    } catch (error) {
      setMessage(error instanceof ApiClientError ? error.message : c.cancelError);
    }
  };

  return (
    <View style={styles.actions}>
      {request.status === 'en_route' && <ProviderTrackingControl requestId={request.id} />}
      {isLiveStatus(request.status) && !compact && <NavigationTarget request={request} />}
      {isLiveStatus(request.status) && (
        <AppButton
          title={c.navigate}
          leftIcon="navigate-outline"
          variant="outline"
          onPress={() => {
            setMessage(null);
            try {
              void openGoogleMapsNavigation(navigationDestination(request), request.providerLocation).catch(
                () => setMessage(c.navigationError),
              );
            } catch {
              setMessage(c.navigationError);
            }
          }}
        />
      )}
      {request.status === 'assigned' ? (
        <View style={styles.quoteForm}>
          <AppInput
            label={english ? 'Base price (VND)' : 'Giá cơ bản (đồng)'}
            value={basePrice}
            keyboardType="number-pad"
            maxLength={9}
            onChangeText={(value) => setBasePrice(value.replace(/\D/g, ''))}
          />
          <Text style={styles.infoLabel}>
            {english
              ? 'Initial estimate shown to the customer before you depart.'
              : 'Giá cơ bản hiển thị cho khách trước khi bạn di chuyển.'}
          </Text>
          <Text style={styles.infoLabel}>
            {english
              ? 'Your location is shared with this customer while travelling, with your permission.'
              : 'Khi bạn cho phép, vị trí được chia sẻ cho khách trong lúc di chuyển.'}
          </Text>
          <AppButton
            title={c.startTrip}
            leftIcon="bicycle-outline"
            loading={actions.action.isPending}
            onPress={() => void runAction('start_trip')}
          />
        </View>
      ) : null}
      {request.status === 'en_route' || request.status === 'awaiting_arrival_confirmation' ? (
        <AppButton
          title={english ? 'Confirm met customer' : 'Xác nhận đã gặp khách'}
          leftIcon="person-add-outline"
          loading={actions.action.isPending}
          onPress={() => void runAction('request_arrival')}
        />
      ) : null}
      {hasMetCustomer ? (
        <>
          <AppButton
            title={english ? 'Confirm case completed' : 'Xác nhận hoàn thành ca'}
            leftIcon="checkmark-circle-outline"
            loading={actions.action.isPending}
            disabled={actions.cancel.isPending}
            onPress={() => void completeCase()}
          />
          {!failOpen ? (
            <AppButton
              title={english ? 'Could not complete case' : 'Không hoàn thành ca'}
              leftIcon="close-circle-outline"
              variant="outline"
              disabled={actions.action.isPending || actions.cancel.isPending}
              onPress={() => {
                setMessage(null);
                setFailOpen(true);
              }}
            />
          ) : (
            <View style={styles.cancelPanel}>
              <Text style={styles.section}>
                {english ? 'Mark case as not completed' : 'Xác nhận không hoàn thành ca'}
              </Text>
              <Text style={styles.infoLabel}>
                {english
                  ? 'The case will close immediately and the customer will receive a notification with your reason.'
                  : 'Ca cứu hộ sẽ kết thúc ngay và khách hàng sẽ nhận được khung thông báo kèm lý do này.'}
              </Text>
              <View accessibilityRole="radiogroup" style={styles.reasonList}>
                {FAIL_REASONS.map((item) => {
                  const selected = failReason === item.code;
                  const label = english ? item.en : item.vi;
                  return (
                    <Pressable
                      key={item.code}
                      onPress={() => setFailReason(item.code)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={label}
                      style={[styles.reasonOption, selected && styles.reasonOptionSelected]}
                    >
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={selected ? Colors.primary : Colors.textMuted}
                      />
                      <Text style={styles.reasonOptionText}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <AppInput
                label={english ? 'Details for customer (required)' : 'Lý do chi tiết gửi khách (bắt buộc)'}
                value={failNote}
                onChangeText={setFailNote}
                placeholder={
                  english
                    ? 'E.g. Engine damage requires workshop tow / customer declined...'
                    : 'VD: Xe hư nặng cần đưa về hãng / khách chọn phương án khác...'
                }
                maxLength={300}
                multiline
              />
              <AppButton
                title={english ? 'Confirm not completed' : 'Xác nhận không hoàn thành'}
                variant="destructive"
                loading={actions.cancel.isPending}
                onPress={() => void submitNotCompleted()}
              />
              <AppButton
                title={c.keep}
                variant="ghost"
                onPress={() => {
                  setFailOpen(false);
                  setMessage(null);
                }}
              />
            </View>
          )}
        </>
      ) : null}
      {message ? <Text style={styles.error}>{message}</Text> : null}
    </View>
  );
}
