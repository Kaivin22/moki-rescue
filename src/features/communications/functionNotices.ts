import { apiRequest } from '@/src/features/rescue/api/client';
import type { ProfileRole } from '@/src/types/profile';

export type NoticeSection =
  | 'accounts'
  | 'applications'
  | 'teams'
  | 'support'
  | 'incidents'
  | 'reviews'
  | 'quality'
  | 'dispatch'
  | 'attention'
  | 'announcements'
  | 'cases'
  | 'shop'
  | 'inbox';
export interface FunctionNotices {
  counts: Partial<Record<NoticeSection, number>>;
  seenThrough: string;
}
export const managementSections: NoticeSection[] = [
  'accounts',
  'applications',
  'teams',
  'support',
  'incidents',
  'reviews',
  'quality',
  'attention',
  'announcements',
];
export const functionNoticesApi = {
  counts: () => apiRequest<FunctionNotices>('/api/notifications/sections'),
  acknowledge: (section: NoticeSection, seenThrough: string) =>
    apiRequest<void>(`/api/notifications/sections/${section}/read`, {
      method: 'POST',
      body: JSON.stringify({ seenThrough }),
    }),
};
export function sectionForPath(path: string, role?: ProfileRole): NoticeSection | null {
  if (path.startsWith('/operator/providers') || path.startsWith('/operator/account/')) return 'accounts';
  if (path.startsWith('/partnership/applications')) return 'applications';
  if (path.startsWith('/operator/teams') || path.startsWith('/operator/team/')) return 'teams';
  if (
    path === '/operator/support' ||
    path === '/support' ||
    /^\/support\/(?!incidents(?:\/|$))[^/]+$/.test(path)
  )
    return 'support';
  if (path.startsWith('/operator/incidents') || path.startsWith('/support/incidents')) return 'incidents';
  if (path.startsWith('/operator/reviews') || path === '/reviews') return 'reviews';
  if (path.startsWith('/operator/quality-alerts')) return 'quality';
  if (path.startsWith('/operator/attention')) return 'attention';
  if (path.startsWith('/operator/announcements')) return 'announcements';
  if (path === '/operations') return 'dispatch';
  if (path === '/activity') return role === 'admin' ? 'dispatch' : 'cases';
  if (path.startsWith('/partnership') || path.startsWith('/profile/team')) return 'shop';
  return null;
}
