import { Colors } from '@/src/constants/colors';
import type { OperatorStatistics } from '@/src/types/rescue';

export function statusSlices(statistics: OperatorStatistics, english: boolean) {
  const groups = [
    {
      key: 'waiting',
      label: english ? 'Waiting / dispatch' : 'Chờ tiếp nhận / điều phối',
      color: Colors.warning,
      count: 0,
    },
    { key: 'handling', label: english ? 'In progress' : 'Đang xử lý', color: Colors.primary, count: 0 },
    { key: 'completed', label: english ? 'Completed' : 'Hoàn thành', color: Colors.success, count: 0 },
    { key: 'cancelled', label: english ? 'Cancelled' : 'Đã hủy', color: Colors.error, count: 0 },
  ];
  for (const item of statistics.statuses) {
    const index =
      item.status === 'completed'
        ? 2
        : item.status === 'cancelled'
          ? 3
          : ['searching', 'offered', 'no_provider', 'needs_dispatch'].includes(item.status)
            ? 0
            : 1;
    groups[index].count += item.count;
  }
  return groups;
}

export function statusSegments(slices: { key: string; count: number; color: string; label: string }[]) {
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  return slices
    .filter((slice) => slice.count > 0)
    .map((slice, index, visible) => {
      const start =
        -Math.PI / 2 +
        (visible.slice(0, index).reduce((sum, item) => sum + item.count, 0) / total) * Math.PI * 2;
      const angle = start + (slice.count / total) * Math.PI * 2;
      return {
        ...slice,
        percent: (slice.count / total) * 100,
        start,
        end: angle,
        path: `M100 100 L${100 + 80 * Math.cos(start)} ${100 + 80 * Math.sin(start)} A80 80 0 ${slice.count / total > 0.5 ? 1 : 0} 1 ${100 + 80 * Math.cos(angle)} ${100 + 80 * Math.sin(angle)} Z`,
      };
    });
}
