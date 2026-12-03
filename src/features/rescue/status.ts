import type { RescueStatus } from '@/src/types/rescue';
import { Colors } from '@/src/constants/colors';
import type { Language } from '@/src/i18n';

const STATUS_LABELS_BY_LANGUAGE: Record<Language, Record<RescueStatus, string>> = {
  vi: {
    searching: 'Đang tự động tìm đội cứu hộ',
    offered: 'Đang chờ cứu hộ viên phản hồi',
    assigned: 'Đã có cứu hộ viên',
    en_route: 'Cứu hộ viên đang đến',
    awaiting_arrival_confirmation: 'Chờ khách xác nhận đã đến',
    arrived: 'Đã gặp khách',
    diagnosing: 'Đã gặp khách · Đang cứu hộ',
    awaiting_quote: 'Chờ khách duyệt báo giá',
    quote_approved: 'Đã duyệt, chờ bắt đầu công việc',
    repairing: 'Đang sửa xe',
    transporting: 'Đang vận chuyển xe',
    awaiting_completion: 'Chờ khách xác nhận hoàn tất',
    needs_dispatch: 'Cần điều phối đội thay thế',
    completed: 'Đã hoàn tất',
    cancelled: 'Đã hủy',
    no_provider: 'Chưa tìm được đội phù hợp',
  },
  en: {
    searching: 'Automatically looking for a rescue team',
    offered: 'Waiting for a rescue provider to respond',
    assigned: 'Rescue provider assigned',
    en_route: 'Rescue provider is on the way',
    awaiting_arrival_confirmation: 'Waiting for customer arrival confirmation',
    arrived: 'Met customer',
    diagnosing: 'Met customer · Assisting',
    awaiting_quote: 'Waiting for customer quote approval',
    quote_approved: 'Approved, waiting for work to start',
    repairing: 'Repair in progress',
    transporting: 'Motorcycle transport in progress',
    awaiting_completion: 'Waiting for customer completion confirmation',
    needs_dispatch: 'Waiting for dispatch reassignment',
    completed: 'Completed',
    cancelled: 'Cancelled',
    no_provider: 'No suitable team found',
  },
};

// Vietnamese baseline retained for non-UI compatibility and domain tests.
export const STATUS_LABELS = STATUS_LABELS_BY_LANGUAGE.vi;

export function statusLabel(status: RescueStatus, language: Language) {
  return STATUS_LABELS_BY_LANGUAGE[language][status];
}

export function statusColor(status: RescueStatus) {
  if (status === 'completed') return Colors.success;
  if (status === 'cancelled' || status === 'no_provider') return Colors.error;
  if (status === 'needs_dispatch') return Colors.warning;
  if (status.startsWith('awaiting_')) return Colors.warning;
  return Colors.info;
}

export function statusSoftColor(status: RescueStatus) {
  if (status === 'completed') return Colors.successSoft;
  if (status === 'cancelled' || status === 'no_provider') return Colors.errorSoft;
  if (status === 'needs_dispatch' || status.startsWith('awaiting_')) return Colors.amberSoft;
  return Colors.primarySoft;
}

export function isLiveStatus(status: RescueStatus) {
  return !['completed', 'cancelled', 'no_provider', 'needs_dispatch'].includes(status);
}

export function canCustomerCancel(status: RescueStatus) {
  return [
    'searching',
    'offered',
    'assigned',
    'en_route',
    'awaiting_arrival_confirmation',
    'no_provider',
    'needs_dispatch',
  ].includes(status);
}
