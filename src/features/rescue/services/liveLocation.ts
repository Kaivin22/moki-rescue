import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { supabase } from '@/src/services/supabase';
import { rescueApi } from '../api/rescueApi';
import { ApiClientError } from '../api/client';
import { isExpoGoRuntime } from './backgroundLocation';

export const LIVE_LOCATION_TASK = 'motorescue-live-location-v2';
const SESSION_KEY = 'motorescue:live-location:v2';
type Session = { requestId: string; userId: string };
type SharingState = {
  requestId: string | null;
  mode: 'off' | 'foreground' | 'background';
  error: 'permission' | 'gps' | 'connection' | null;
};
export const useLiveLocation = create<SharingState>(() => ({ requestId: null, mode: 'off', error: null }));
let subscription: Location.LocationSubscription | null = null;
let transition: Promise<unknown> = Promise.resolve();
let upload: Promise<void> | null = null;
let lastUploadAt = 0;
let generation = 0;
let synchronizing = false;

async function session(): Promise<Session | null> {
  const saved = await AsyncStorage.getItem(SESSION_KEY);
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as Session;
    return typeof value.requestId === 'string' && typeof value.userId === 'string' ? value : null;
  } catch {
    return null;
  }
}

async function stopLocal() {
  generation++;
  subscription?.remove();
  subscription = null;
  await AsyncStorage.removeItem(SESSION_KEY);
  useLiveLocation.setState({ requestId: null, mode: 'off', error: null });
  if (
    Platform.OS !== 'web' &&
    !isExpoGoRuntime() &&
    (await Location.hasStartedLocationUpdatesAsync(LIVE_LOCATION_TASK))
  ) {
    await Location.stopLocationUpdatesAsync(LIVE_LOCATION_TASK);
  }
}

async function sendPosition(value: Location.LocationObject) {
  if (upload || Date.now() - lastUploadAt < 4_500) return;
  const accuracy = value.coords.accuracy;
  if (
    accuracy == null ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > 150 ||
    value.timestamp < Date.now() - 30_000 ||
    value.timestamp > Date.now() + 5_000
  ) {
    useLiveLocation.setState({ error: 'gps' });
    return;
  }
  const currentGeneration = generation;
  upload = (async () => {
    const saved = await session();
    const { data } = await supabase.auth.getSession();
    if (!saved || currentGeneration !== generation) return;
    if (saved.userId !== data.session?.user.id) {
      await stopLocal();
      return;
    }
    lastUploadAt = Date.now();
    try {
      await rescueApi.shareLocation(saved.requestId, {
        latitude: value.coords.latitude,
        longitude: value.coords.longitude,
        accuracyM: accuracy,
        recordedAt: new Date(value.timestamp).toISOString(),
      });
      useLiveLocation.setState({ error: null });
    } catch (error) {
      if (error instanceof ApiClientError && [401, 403, 409].includes(error.status ?? 0)) {
        await stopLocal();
      } else {
        useLiveLocation.setState({ error: 'connection' });
      }
    }
  })()
    .catch(() => {
      useLiveLocation.setState({ error: 'connection' });
    })
    .finally(() => {
      upload = null;
    });
  await upload;
}

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(LIVE_LOCATION_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
    LIVE_LOCATION_TASK,
    async ({ data, error }) => {
      if (error) {
        useLiveLocation.setState({ error: 'gps' });
        return;
      }
      const latest = data?.locations[data.locations.length - 1];
      if (latest) await sendPosition(latest);
    },
  );
}

async function watchForeground() {
  const currentGeneration = generation;
  const watch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: 5_000, distanceInterval: 0 },
    (point) => void sendPosition(point),
    () => useLiveLocation.setState({ error: 'gps' }),
  );
  if (currentGeneration !== generation) watch.remove();
  else subscription = watch;
}

export function stopLiveLocation(): Promise<void> {
  const next = transition
    .catch(() => undefined)
    .then(async () => {
      const saved = await session();
      await stopLocal();
      // Wait for the last write before removing the point from the server.
      await upload;
      if (saved) {
        try {
          await rescueApi.stopSharingLocation(saved.requestId);
        } catch {
          // The server marks disconnected points stale after 30 seconds and clears them on state changes.
        }
      }
    });
  transition = next;
  return next;
}

export function startLiveLocation(requestId: string, userId: string): Promise<void> {
  const next = transition
    .catch(() => undefined)
    .then(async () => {
      await stopLocal();
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        useLiveLocation.setState({ error: 'permission' });
        return;
      }
      const request = await rescueApi.request(requestId);
      if (request.status !== 'en_route' || request.assignedProviderId !== userId) return;
      const auth = await supabase.auth.getSession();
      if (auth.data.session?.user.id !== userId) return;
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ requestId, userId }));
      lastUploadAt = 0;
      useLiveLocation.setState({ requestId, mode: 'foreground', error: null });
      try {
        await watchForeground();
        if (Platform.OS !== 'web' && !isExpoGoRuntime()) {
          try {
            const background = await Location.requestBackgroundPermissionsAsync();
            if (background.granted) {
              await Location.startLocationUpdatesAsync(LIVE_LOCATION_TASK, {
                accuracy: Location.Accuracy.High,
                timeInterval: 5_000,
                distanceInterval: 0,
                deferredUpdatesInterval: 5_000,
                pausesUpdatesAutomatically: false,
                showsBackgroundLocationIndicator: true,
                foregroundService: {
                  notificationTitle: 'Moki Rescue',
                  notificationBody: 'Đang chia sẻ vị trí với khách của ca cứu hộ.',
                  killServiceOnDestroy: true,
                },
              });
              useLiveLocation.setState({ mode: 'background' });
            }
          } catch {
            // Foreground sharing remains available in builds without native background permissions.
          }
        }
      } catch {
        await stopLocal();
        useLiveLocation.setState({ error: 'gps' });
      }
    });
  transition = next;
  return next;
}

export async function synchronizeLiveLocation(userId: string | null) {
  if (synchronizing) return;
  synchronizing = true;
  const currentGeneration = generation;
  try {
    const saved = await session();
    if (!saved || currentGeneration !== generation) return;
    if (saved.userId !== userId) {
      await stopLiveLocation();
      return;
    }
    const request = await rescueApi.request(saved.requestId);
    if (currentGeneration !== generation) return;
    if (request.status !== 'en_route' || request.assignedProviderId !== userId) {
      await stopLiveLocation();
      return;
    }
    if (!subscription) {
      const permission = await Location.getForegroundPermissionsAsync();
      if (currentGeneration !== generation) return;
      if (!permission.granted) {
        await stopLiveLocation();
        return;
      }
      useLiveLocation.setState({ requestId: saved.requestId, mode: 'foreground' });
      await watchForeground();
      if (
        Platform.OS !== 'web' &&
        !isExpoGoRuntime() &&
        (await Location.hasStartedLocationUpdatesAsync(LIVE_LOCATION_TASK))
      ) {
        useLiveLocation.setState({ mode: 'background' });
      }
    }
  } catch {
    useLiveLocation.setState({ error: 'connection' });
  } finally {
    synchronizing = false;
  }
}
