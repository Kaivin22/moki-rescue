import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import Constants from 'expo-constants';
import { supabase } from '@/src/services/supabase';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import {
  LIVE_LOCATION_TASK,
  startLiveLocation,
  stopLiveLocation,
  useLiveLocation,
} from '@/src/features/rescue/services/liveLocation';
import type { LocationObject } from 'expo-location';
import type { Session } from '@supabase/supabase-js';

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStorage.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockStorage.delete(key);
  }),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'storeClient' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('expo-task-manager', () => ({ isTaskDefined: () => false, defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  requestBackgroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  startLocationUpdatesAsync: jest.fn(),
  stopLocationUpdatesAsync: jest.fn(),
  hasStartedLocationUpdatesAsync: jest.fn(),
  Accuracy: { High: 4 },
}));
jest.mock('@/src/services/supabase', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/src/features/rescue/api/rescueApi', () => ({
  rescueApi: { request: jest.fn(), shareLocation: jest.fn(), stopSharingLocation: jest.fn() },
}));
const task = jest.mocked(TaskManager.defineTask).mock.calls.find(([name]) => name === LIVE_LOCATION_TASK)![1];
const sample = (accuracy = 10): LocationObject => ({
  coords: {
    latitude: 16.061,
    longitude: 108.22,
    accuracy,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: Date.now(),
});
const deliver = async (point: LocationObject) =>
  task({
    data: { locations: [point] },
    error: null,
    executionInfo: { eventId: 'fix', taskName: LIVE_LOCATION_TASK },
  });

beforeEach(async () => {
  (Constants as { executionEnvironment: string }).executionEnvironment = 'storeClient';
  await stopLiveLocation();
  jest.clearAllMocks();
  mockStorage.clear();
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true } as Awaited<
      ReturnType<typeof Location.requestForegroundPermissionsAsync>
    >);
  jest.mocked(Location.watchPositionAsync).mockResolvedValue({ remove: jest.fn() });
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: { user: { id: 'provider' } } as Session },
    error: null,
  });
  jest
    .mocked(rescueApi.request)
    .mockResolvedValue({ status: 'en_route', assignedProviderId: 'provider' } as Awaited<
      ReturnType<typeof rescueApi.request>
    >);
  jest.mocked(rescueApi.shareLocation).mockResolvedValue(undefined);
});

it('supports foreground sharing in Expo Go without calling unsupported background APIs', async () => {
  await startLiveLocation('case', 'provider');
  await deliver(sample());
  expect(useLiveLocation.getState()).toMatchObject({ requestId: 'case', mode: 'foreground' });
  expect(rescueApi.shareLocation).toHaveBeenCalledWith('case', expect.objectContaining({ latitude: 16.061 }));
  expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
  expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
});

it('does not start sharing without location permission', async () => {
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ granted: false } as Awaited<
      ReturnType<typeof Location.requestForegroundPermissionsAsync>
    >);
  await startLiveLocation('case', 'provider');
  expect(useLiveLocation.getState()).toMatchObject({ mode: 'off', error: 'permission' });
  expect(Location.watchPositionAsync).not.toHaveBeenCalled();
});

it('keeps foreground sharing available when an installed build lacks background permission support', async () => {
  (Constants as { executionEnvironment: string }).executionEnvironment = 'bare';
  jest
    .mocked(Location.requestBackgroundPermissionsAsync)
    .mockRejectedValue(new Error('Native permission unavailable'));
  await startLiveLocation('case', 'provider');
  expect(useLiveLocation.getState()).toMatchObject({ requestId: 'case', mode: 'foreground', error: null });
  expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
});

it('starts a visible native service when background permission is granted', async () => {
  (Constants as { executionEnvironment: string }).executionEnvironment = 'bare';
  jest
    .mocked(Location.requestBackgroundPermissionsAsync)
    .mockResolvedValue({ granted: true } as Awaited<
      ReturnType<typeof Location.requestBackgroundPermissionsAsync>
    >);
  await startLiveLocation('case', 'provider');
  expect(useLiveLocation.getState().mode).toBe('background');
  expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
    LIVE_LOCATION_TASK,
    expect.objectContaining({
      timeInterval: 5_000,
      foregroundService: expect.objectContaining({ notificationTitle: 'Moki Rescue' }),
    }),
  );
});

it('drops inaccurate or expired fixes and never replays them later', async () => {
  await startLiveLocation('case', 'provider');
  await deliver(sample(151));
  await deliver({ ...sample(), timestamp: Date.now() - 31_000 });
  expect(rescueApi.shareLocation).not.toHaveBeenCalled();
  expect(useLiveLocation.getState().error).toBe('gps');
});

it('does not upload an old provider session under a different signed-in account', async () => {
  await startLiveLocation('case', 'provider');
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: { user: { id: 'other-provider' } } as Session },
    error: null,
  });
  await deliver(sample());
  expect(rescueApi.shareLocation).not.toHaveBeenCalled();
});

it('stops native watching and discards callbacks after sharing is turned off', async () => {
  await startLiveLocation('case', 'provider');
  const watch = await jest.mocked(Location.watchPositionAsync).mock.results[0].value;
  await stopLiveLocation();
  await deliver(sample());
  expect(watch.remove).toHaveBeenCalled();
  expect(rescueApi.stopSharingLocation).toHaveBeenCalledWith('case');
  expect(rescueApi.shareLocation).not.toHaveBeenCalled();
  expect(AsyncStorage.removeItem).toHaveBeenCalled();
});
