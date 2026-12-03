import { apiRequest } from '@/src/features/rescue/api/client';

export type AccountFilter = 'all' | 'pending' | 'active' | 'rejected';
export interface ManagedAccount {
  userId: string;
  displayName: string;
  email: string | null;
  contactPhone: string | null;
  role: 'customer' | 'provider' | 'admin';
  locale: 'vi' | 'en';
  accountActive: boolean;
  status: string;
  teamId: string | null;
  teamName: string | null;
  teamStatus: string | null;
  vehicleLabel: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  version: string;
}
export interface AccountEdit {
  displayName: string;
  email: string;
  contactPhone: string;
  locale: 'vi' | 'en';
  accountActive: boolean;
  vehicleLabel: string;
  version: string;
}
export const accountsKey = ['rescue', 'managed-accounts'] as const;
export function accountRole(role: ManagedAccount['role'], en: boolean): string {
  return {
    customer: en ? 'Customer' : 'Khách hàng',
    provider: en ? 'Rescue provider' : 'Cứu hộ viên',
    admin: en ? 'Administrator' : 'Quản trị viên',
  }[role];
}
export const accountsApi = {
  list: (
    filter: AccountFilter,
    search: string,
    offset: number,
    role: ManagedAccount['role'] | 'all' = 'all',
  ) =>
    apiRequest<{ items: ManagedAccount[]; hasMore: boolean; offset: number }>(
      `/api/operator/users?${new URLSearchParams({ filter, search, role, offset: String(offset) })}`,
    ),
  detail: (id: string) => apiRequest<ManagedAccount>(`/api/operator/users/${encodeURIComponent(id)}`),
  edit: (id: string, input: AccountEdit) =>
    apiRequest<void>(`/api/operator/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  delete: (id: string, version: string) =>
    apiRequest<void>(`/api/operator/users/${encodeURIComponent(id)}?${new URLSearchParams({ version })}`, {
      method: 'DELETE',
    }),
};
export function accountStatus(status: string, en: boolean): string {
  const labels: Record<string, [string, string]> = {
    active: ['Đã duyệt', 'Approved'],
    pending: ['Chờ duyệt', 'Pending'],
    rejected: ['Đã từ chối', 'Rejected'],
    suspended: ['Đình chỉ', 'Suspended'],
    left: ['Đã rời đội', 'Left shop'],
    unassigned: ['Chưa thuộc cửa hàng', 'No shop assigned'],
  };
  return labels[status]?.[en ? 1 : 0] ?? status;
}
