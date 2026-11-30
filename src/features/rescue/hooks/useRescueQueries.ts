import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rescueApi } from '../api/rescueApi';
import { RescueTiming } from '../config/operational';
import type { CancelRescueInput, CaseResolutionInput, CreateRescueInput } from '@/src/types/rescue';

export const rescueKeys = {
  all: ['rescue'] as const,
  services: ['rescue', 'services'] as const,
  partnerShops: ['rescue', 'partner-shops'] as const,
  requests: (history: boolean) => ['rescue', 'requests', history] as const,
  requestHistory: ['rescue', 'request-history'] as const,
  request: (id: string) => ['rescue', 'request', id] as const,
  route: (id: string) => ['rescue', 'route', id] as const,
  providerStatus: ['rescue', 'provider-status'] as const,
  offers: ['rescue', 'offers'] as const,
  teams: ['rescue', 'teams'] as const,
  providers: (teamId: string) => ['rescue', 'providers', teamId] as const,
  teamVerification: (teamId: string) => ['rescue', 'team-verification', teamId] as const,
  qualityReviews: (teamId: string) => ['rescue', 'quality-reviews', teamId] as const,
  adminServices: ['rescue', 'admin-services'] as const,
  attention: (openOnly: boolean) => ['rescue', 'attention', openOnly] as const,
};

export function useServiceTypes() {
  return useQuery({
    queryKey: rescueKeys.services,
    queryFn: rescueApi.serviceTypes,
    // Also hide the retired service from a stale catalog during a backend rollout.
    select: (services) => services.filter((service) => service.code !== 'electric_battery'),
    staleTime: RescueTiming.serviceCatalogStaleMs,
  });
}

export function usePartnerShops() {
  return useQuery({
    queryKey: rescueKeys.partnerShops,
    queryFn: rescueApi.partnerShops,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

export function useRequests(history = false) {
  return useQuery({
    queryKey: rescueKeys.requests(history),
    queryFn: () => rescueApi.requests(history),
    refetchInterval: history ? false : RescueTiming.activeRequestRefetchMs,
  });
}

export function useRequestHistory() {
  const pageSize = 20;
  return useInfiniteQuery({
    queryKey: rescueKeys.requestHistory,
    initialPageParam: undefined as { before: string; beforeId: string } | undefined,
    queryFn: ({ pageParam }) => rescueApi.requests(true, pageParam, pageSize),
    getNextPageParam: (lastPage) =>
      lastPage.length < pageSize
        ? undefined
        : lastPage[lastPage.length - 1]
          ? {
              before: lastPage[lastPage.length - 1].requestedAt,
              beforeId: lastPage[lastPage.length - 1].id,
            }
          : undefined,
  });
}

export function useRequest(id: string) {
  return useQuery({
    queryKey: rescueKeys.request(id),
    queryFn: () => rescueApi.request(id),
    enabled: Boolean(id),
    refetchInterval: RescueTiming.requestDetailsRefetchMs,
  });
}

export function useProviderTracking(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['rescue', 'live-location', id],
    queryFn: () => rescueApi.liveLocation(id),
    enabled: Boolean(id) && enabled,
    refetchInterval: 5_000,
    staleTime: 0,
    retry: false,
  });
}

export function useRoadRoute(
  id: string,
  enabled: boolean,
  providerId?: string | null,
  assignmentAt?: string,
) {
  return useQuery({
    queryKey: [...rescueKeys.route(id), providerId, assignmentAt],
    queryFn: () => rescueApi.roadRoute(id),
    enabled,
    staleTime: Infinity,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useCreateRequest() {
  const client = useQueryClient();
  return useMutation({
    // Report an offline submission now so it cannot resume after the customer calls dispatch.
    networkMode: 'always',
    mutationFn: ({ input, idempotencyKey }: { input: CreateRescueInput; idempotencyKey: string }) =>
      rescueApi.create(input, idempotencyKey),
    onSuccess: (request) => {
      client.setQueryData(rescueKeys.request(request.id), request);
      void client.invalidateQueries({ queryKey: rescueKeys.requests(false) });
    },
  });
}

export function useRequestMutation(id: string) {
  const client = useQueryClient();
  const update = (request: unknown) => {
    client.setQueryData(rescueKeys.request(id), request);
    void client.invalidateQueries({ queryKey: rescueKeys.requests(false) });
    void client.invalidateQueries({ queryKey: rescueKeys.requests(true) });
    void client.invalidateQueries({ queryKey: rescueKeys.requestHistory });
    void client.invalidateQueries({ queryKey: rescueKeys.providerStatus });
    void client.invalidateQueries({ queryKey: ['rescue', 'attention'] });
    void client.invalidateQueries({ queryKey: ['rescue', 'operator-statistics'] });
  };
  return {
    resolveCase: useMutation({
      mutationFn: (input: CaseResolutionInput) => rescueApi.resolveCase(id, input),
      onSuccess: update,
    }),
    action: useMutation({
      mutationFn: (input: {
        action: string;
        version: number;
        workType?: 'repair' | 'transport';
        reasonCode?: string;
        note?: string;
        basePriceVnd?: number;
      }) =>
        rescueApi.action(
          id,
          input.action,
          input.version,
          input.workType,
          input.reasonCode,
          input.note,
          input.basePriceVnd,
        ),
      onSuccess: update,
    }),
    cancel: useMutation({
      mutationFn: (input: CancelRescueInput) => rescueApi.cancel(id, input),
      onSuccess: update,
    }),
    quote: useMutation({
      mutationFn: (input: {
        description: string;
        amountVnd: number;
        workType: 'repair' | 'transport';
        expectedRequestVersion: number;
      }) => rescueApi.submitQuote(id, input),
      onSuccess: update,
    }),
    decideQuote: useMutation({
      mutationFn: (input: { quoteId: string; decision: 'approve' | 'reject'; version: number }) =>
        rescueApi.decideQuote(id, input.quoteId, input.decision, input.version),
      onSuccess: update,
    }),
    destination: useMutation({
      mutationFn: (input: {
        areaLabel: string;
        note?: string;
        latitude: number;
        longitude: number;
        expectedRequestVersion: number;
      }) => rescueApi.updateDestination(id, input),
      onSuccess: update,
    }),
  };
}
