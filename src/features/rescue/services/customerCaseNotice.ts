import type { InboxItem } from '@/src/features/communications/api';
import type { RequestDetails } from '@/src/types/rescue';

export interface CustomerCaseNotice {
  notificationId: string;
  requestId: string;
  type: 'admin_cancelled' | 'search_ended';
  routingUnavailable: boolean;
}
export function isCaseNoticeCandidate(item: InboxItem, acknowledged: readonly string[], now: number) {
  const age = now - Date.parse(item.createdAt);
  return (
    item.targetType === 'rescue' &&
    !item.readAt &&
    !acknowledged.includes(item.id) &&
    ['NO_PROVIDER', 'REQUEST_CANCELLED'].includes(item.kind) &&
    Number.isFinite(age) &&
    age >= -60_000 &&
    age <= 24 * 60 * 60_000
  );
}
export function customerCaseNotice(
  item: InboxItem,
  request: Pick<RequestDetails, 'id' | 'status' | 'cancellationStage' | 'routingStatus' | 'events'>,
): CustomerCaseNotice | null {
  if (request.id !== item.targetId) return null;
  const adminCancelled =
    item.kind === 'REQUEST_CANCELLED' &&
    request.status === 'cancelled' &&
    request.cancellationStage === 'operational';
  const searchEnded = item.kind === 'NO_PROVIDER' && request.status === 'no_provider';
  if (!adminCancelled && !searchEnded) return null;
  // An older search notification must not describe a later retry as if it just failed.
  const eventTime = Math.max(
    ...request.events.filter((e) => e.toStatus === request.status).map((e) => Date.parse(e.createdAt)),
  );
  if (Number.isFinite(eventTime) && Date.parse(item.createdAt) < eventTime) return null;
  return {
    notificationId: item.id,
    requestId: request.id,
    type: adminCancelled ? 'admin_cancelled' : 'search_ended',
    routingUnavailable: request.routingStatus === 'unavailable',
  };
}
