import fs from 'node:fs';
import { communicationApi as api, nextCursor } from '@/src/features/communications/api';
import { apiRequest } from '@/src/features/rescue/api/client';
import { customerCaseNotice, isCaseNoticeCandidate } from '@/src/features/rescue/services/customerCaseNotice';
import type { InboxItem } from '@/src/features/communications/api';
import { sectionForPath, functionNoticesApi } from '@/src/features/communications/functionNotices';

jest.mock('@/src/features/rescue/api/client', () => ({ apiRequest: jest.fn().mockResolvedValue({}) }));
const request = jest.mocked(apiRequest);
const read = (path: string) => fs.readFileSync(path, 'utf8');
beforeEach(() => request.mockClear());

describe('function notification routing', () => {
  it('acknowledges only a function actually opened, not the management menu or an unrelated route', () => {
    expect(sectionForPath('/operator/providers', 'admin')).toBe('accounts');
    expect(sectionForPath('/operator/account/abc', 'admin')).toBe('accounts');
    expect(sectionForPath('/operator/support', 'admin')).toBe('support');
    expect(sectionForPath('/operator', 'admin')).toBeNull();
    expect(sectionForPath('/management', 'admin')).toBeNull();
    expect(sectionForPath('/operator/support-contact', 'admin')).toBeNull();
    expect(sectionForPath('/activity', 'provider')).toBe('cases');
    expect(sectionForPath('/activity', 'admin')).toBe('dispatch');
  });
  it('sends the snapshot cutoff, leaving later arrivals and the inbox read state alone', async () => {
    await functionNoticesApi.acknowledge('support', '2026-12-01T01:00:00Z');
    expect(request).toHaveBeenCalledWith('/api/notifications/sections/support/read', {
      method: 'POST',
      body: JSON.stringify({ seenThrough: '2026-12-01T01:00:00Z' }),
    });
  });
});

describe('customer case interruption notices', () => {
  const now = Date.parse('2026-12-01T01:00:00Z');
  const item: InboxItem = {
    id: 'notice',
    kind: 'NO_PROVIDER',
    title: '',
    body: '',
    targetType: 'rescue',
    targetId: 'case',
    readAt: null,
    createdAt: new Date(now).toISOString(),
  };
  const current: Parameters<typeof customerCaseNotice>[1] = {
    id: 'case',
    status: 'no_provider',
    cancellationStage: null,
    cancellationReason: null,
    routingStatus: 'pending',
    events: [{ fromStatus: 'searching', toStatus: 'no_provider', createdAt: item.createdAt }],
  };
  it('explains an expired search without claiming that the case was cancelled', () => {
    expect(customerCaseNotice(item, current)?.type).toBe('search_ended');
    expect(customerCaseNotice(item, { ...current, routingStatus: 'unavailable' })?.routingUnavailable).toBe(
      true,
    );
  });
  it('only treats an operational cancellation as an administrator cancellation', () => {
    const cancelled = { ...item, kind: 'REQUEST_CANCELLED' };
    expect(
      customerCaseNotice(cancelled, {
        ...current,
        status: 'cancelled',
        cancellationStage: 'operational',
        events: [],
      })?.type,
    ).toBe('admin_cancelled');
    expect(
      customerCaseNotice(cancelled, {
        ...current,
        status: 'cancelled',
        cancellationStage: 'pre_dispatch',
        events: [],
      }),
    ).toBeNull();
  });
  it('does not show a stale timeout after a new search, assignment or completion', () => {
    for (const status of ['searching', 'assigned', 'completed'] as const) {
      expect(customerCaseNotice(item, { ...current, status })).toBeNull();
    }
    expect(
      customerCaseNotice(item, {
        ...current,
        events: [{ ...current.events[0], createdAt: new Date(now + 120000).toISOString() }],
      }),
    ).toBeNull();
  });
  it('includes the administrator explanation in a cancellation notice', () => {
    const cancelled = { ...item, kind: 'REQUEST_CANCELLED' };
    expect(
      customerCaseNotice(cancelled, {
        ...current,
        status: 'cancelled',
        cancellationStage: 'operational',
        cancellationReason: '  Shop is unable to attend; please request another team.  ',
        events: [],
      })?.reason,
    ).toBe('Shop is unable to attend; please request another team.');
    expect(customerCaseNotice(item, { ...current, cancellationReason: 'Old reason' })?.reason).toBeNull();
  });
  it('surfaces an en-route provider withdrawal reason for customer decision', () => {
    expect(
      customerCaseNotice(item, {
        ...current,
        status: 'needs_dispatch',
        version: 6,
        providerWithdrawalReason: '  Xe cứu hộ bị thủng lốp trên đường đến.  ',
        events: [{ fromStatus: 'en_route', toStatus: 'needs_dispatch', createdAt: item.createdAt }],
      }),
    ).toEqual({
      notificationId: 'notice',
      requestId: 'case',
      type: 'provider_withdrew',
      routingUnavailable: false,
      reason: 'Xe cứu hộ bị thủng lốp trên đường đến.',
      requestVersion: 6,
    });
  });
  it('ignores unrelated request identities and notification types', () => {
    expect(customerCaseNotice(item, { ...current, id: 'another-case' })).toBeNull();
    expect(isCaseNoticeCandidate({ ...item, kind: 'STATUS_CHANGED' }, [], now)).toBe(false);
    expect(isCaseNoticeCandidate({ ...item, targetType: 'announcement' }, [], now)).toBe(false);
  });
  it('does not repeat acknowledged or read notices, or replay old history', () => {
    expect(isCaseNoticeCandidate(item, [], now)).toBe(true);
    expect(isCaseNoticeCandidate(item, ['notice'], now)).toBe(false);
    expect(isCaseNoticeCandidate({ ...item, readAt: item.createdAt }, [], now)).toBe(false);
    expect(isCaseNoticeCandidate(item, [], now + 25 * 3600000)).toBe(false);
    expect(isCaseNoticeCandidate({ ...item, createdAt: 'invalid' }, [], now)).toBe(false);
  });
});

describe('communications API client', () => {
  it('passes both pagination coordinates and the unread filter', async () => {
    await api.inbox(true, { before: '2026-10-08T01:00:00Z', beforeId: 'cursor-id' });
    const url = new URL(request.mock.calls[0][0], 'https://example.invalid');
    expect(url.pathname).toBe('/api/notifications');
    expect(url.searchParams.get('unread')).toBe('true');
    expect(url.searchParams.get('before')).toBe('2026-10-08T01:00:00Z');
    expect(url.searchParams.get('beforeId')).toBe('cursor-id');
  });
  it('marks an individual item read without accepting a caller-supplied owner', async () => {
    await api.read('notification-id');
    expect(request).toHaveBeenCalledWith('/api/notifications/notification-id/read', { method: 'POST' });
  });
  it('sends message identity, body and explicit private-note flag', async () => {
    const input = { id: 'message-id', body: 'A public reply', internal: false };
    await api.reply('ticket-id', input);
    expect(request).toHaveBeenCalledWith('/api/support/tickets/ticket-id/messages', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  });
  it('includes expected version when closing a ticket', async () => {
    await api.status('ticket-id', { version: 4, status: 'resolved', note: 'Checked and resolved' });
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
      version: 4,
      status: 'resolved',
      note: 'Checked and resolved',
    });
  });
  it('keeps admin broadcast audience and idempotency identity explicit', async () => {
    const input = {
      id: 'announcement-id',
      audience: 'provider' as const,
      title: 'Service notice',
      body: 'Providers only',
    };
    await api.publish(input);
    expect(request).toHaveBeenCalledWith('/api/operator/announcements', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  });
  it('reuses existing incident conversation instead of creating a second report', async () => {
    await api.incident('incident-id');
    expect(request).toHaveBeenCalledWith('/api/support/incidents/incident-id');
  });
  it('does not continue pagination unless the complete cursor exists', () => {
    expect(nextCursor({ items: [], nextBefore: 'time', nextBeforeId: null })).toBeUndefined();
    expect(nextCursor({ items: [], nextBefore: 'time', nextBeforeId: 'id' })).toEqual({
      before: 'time',
      beforeId: 'id',
    });
  });
});

describe('communications migration and UI wiring (static contracts)', () => {
  it('provides an additive one-time upgrade without resetting user data', () => {
    const v3 = read(
      'backend/src/main/resources/db/migration/V3__communications_working_hours_and_partners.sql',
    );
    const start = v3.indexOf('-- Section: V11__notification_inbox_and_support.sql');
    const end = v3.indexOf('-- Section: V12__shop_address.sql');
    const sql = v3.slice(start, end);
    expect(sql).not.toMatch(/DROP TABLE|DROP SCHEMA|\bTRUNCATE\s|DELETE FROM/);
    for (const name of ['user_notifications', 'support_tickets', 'support_messages', 'announcements']) {
      expect(sql).toContain(`ALTER TABLE public.${name} ENABLE ROW LEVEL SECURITY`);
    }
    expect(sql).toContain('FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('UNIQUE(user_id, event_key)');
    expect(sql).toContain('incident_id UUID UNIQUE');
  });
  it('links both existing complaint interfaces to the same conversation', () => {
    for (const path of [
      'src/features/operator/ModerationScreens.tsx',
      'src/features/rescue/components/details/IncidentPanel.tsx',
    ]) {
      expect(read(path)).toContain('<IncidentConversationLink');
    }
    expect(read('src/features/communications/AnnouncementScreens.tsx')).toContain('Xác nhận gửi thông báo');
    expect(read('src/features/communications/shared.tsx')).toContain("state === 'active'");
  });
});
