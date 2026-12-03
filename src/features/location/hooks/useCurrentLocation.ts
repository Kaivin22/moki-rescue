import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface UserCoordinate {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: 'gps' | 'manual' | 'geocoded';
}

type CoordinateSelection = Omit<UserCoordinate, 'source'> & { source?: UserCoordinate['source'] };

function addressLabel(address: Location.LocationGeocodedAddress) {
  return [address.streetNumber, address.street, address.district, address.city].filter(Boolean).join(', ');
}

const COARSE_ACCURACY_METERS = 50;
const TARGET_ACCURACY_METERS = 30;
const REFINE_WINDOW_MS = 3500;

function isBetterAccuracy(candidate: number | null | undefined, current: number | null | undefined): boolean {
  if (candidate == null || !Number.isFinite(candidate) || candidate < 0) return false;
  if (current == null || !Number.isFinite(current) || current < 0) return true;
  return candidate < current;
}

function getBrowserPosition(options: PositionOptions): Promise<Location.LocationObject> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          coords: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            altitude: pos.coords.altitude,
            accuracy: pos.coords.accuracy,
            altitudeAccuracy: pos.coords.altitudeAccuracy,
            heading: pos.coords.heading,
            speed: pos.coords.speed,
          },
          timestamp: pos.timestamp,
        }),
      reject,
      options,
    );
  });
}

async function refineNativeFix(
  initial: Location.LocationObject,
  accuracy: Location.LocationAccuracy,
  isStale: () => boolean,
): Promise<Location.LocationObject> {
  if (typeof Location.watchPositionAsync !== 'function') return initial;
  const initialAccuracy = initial.coords.accuracy;
  if (
    initialAccuracy != null &&
    Number.isFinite(initialAccuracy) &&
    initialAccuracy <= COARSE_ACCURACY_METERS
  ) {
    return initial;
  }
  return new Promise((resolve) => {
    let best = initial;
    let settled = false;
    let subscription: Location.LocationSubscription | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription?.remove();
      subscription = null;
      resolve(best);
    };
    const timer = setTimeout(finish, REFINE_WINDOW_MS);
    void Location.watchPositionAsync({ accuracy, timeInterval: 500, distanceInterval: 0 }, (update) => {
      if (isStale()) {
        finish();
        return;
      }
      if (isBetterAccuracy(update.coords.accuracy, best.coords.accuracy)) {
        best = update;
        if (update.coords.accuracy != null && update.coords.accuracy <= TARGET_ACCURACY_METERS) {
          finish();
        }
      }
    })
      .then((sub) => {
        if (settled || isStale()) {
          sub.remove();
          finish();
          return;
        }
        subscription = sub;
      })
      .catch(finish);
  });
}

export function useCurrentLocation() {
  const [coordinate, setCoordinate] = useState<UserCoordinate | null>(null);
  const [label, setLabel] = useState('');
  const selection = useRef(0);
  const labelRevision = useRef(0);
  useEffect(
    () => () => {
      selection.current += 1;
    },
    [],
  );
  const [status, setStatus] = useState<'idle' | 'loading' | 'granted' | 'denied' | 'error'>('idle');

  const commitCoordinate = useCallback(async (next: CoordinateSelection, revision: number) => {
    const currentLabelRevision = ++labelRevision.current;
    const selected: UserCoordinate = { ...next, source: next.source ?? 'manual' };
    setCoordinate(selected);
    setLabel('');
    setStatus('granted');
    // Expo's reverse geocoder is native-only; web users can edit the address label.
    if (Platform.OS === 'web') return selected;
    try {
      const addresses = await Location.reverseGeocodeAsync(selected);
      if (selection.current === revision && labelRevision.current === currentLabelRevision) {
        setLabel(addresses[0] ? addressLabel(addresses[0]) : '');
      }
    } catch {
      // Keep the current label: an older geocoder failure must not clear newer input.
    }
    return selected;
  }, []);

  const selectCoordinate = useCallback(
    (next: CoordinateSelection) => commitCoordinate(next, ++selection.current),
    [commitCoordinate],
  );

  const editLabel = useCallback((value: string) => {
    labelRevision.current += 1;
    setLabel(value);
  }, []);

  const requestLocation = useCallback(async () => {
    const revision = ++selection.current;
    setStatus('loading');
    if (Platform.OS === 'web') {
      if (
        typeof navigator === 'undefined' ||
        !navigator.geolocation ||
        (typeof window !== 'undefined' && !window.isSecureContext)
      ) {
        setStatus('error');
        return null;
      }
      try {
        let position: Location.LocationObject | null = null;
        try {
          position = await getBrowserPosition({ enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
        } catch (webError) {
          if (
            typeof webError === 'object' &&
            webError !== null &&
            'code' in webError &&
            (webError as { code?: number }).code === 1
          ) {
            if (revision === selection.current) setStatus('denied');
            return null;
          }
          try {
            position = await getBrowserPosition({ enableHighAccuracy: false, maximumAge: 0, timeout: 10000 });
          } catch {
            position = null;
          }
        }
        if (revision !== selection.current) return null;
        if (!position) {
          setStatus('error');
          return null;
        }
        return await commitCoordinate(
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
            source: 'gps' as const,
          },
          revision,
        );
      } catch {
        if (revision === selection.current) setStatus('error');
        return null;
      }
    }
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (revision !== selection.current) return null;
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setStatus('denied');
        return null;
      }
      const bestAccuracy = Location.Accuracy.BestForNavigation ?? Location.Accuracy.High;
      let position: Location.LocationObject | null = null;
      try {
        position = await Location.getCurrentPositionAsync({ accuracy: bestAccuracy });
      } catch {
        try {
          position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        } catch {
          try {
            position = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced ?? Location.Accuracy.High,
            });
          } catch {
            if (typeof Location.getLastKnownPositionAsync === 'function') {
              position = await Location.getLastKnownPositionAsync();
            }
          }
        }
      }
      if (!position) {
        if (revision === selection.current) setStatus('error');
        return null;
      }
      if (revision !== selection.current) return null;
      position = await refineNativeFix(position, bestAccuracy, () => revision !== selection.current);
      if (revision !== selection.current) return null;
      const next = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        source: 'gps' as const,
      };
      return await commitCoordinate(next, revision);
    } catch {
      if (revision === selection.current) setStatus('error');
      return null;
    }
  }, [commitCoordinate]);

  return { coordinate, label, status, requestLocation, selectCoordinate, setLabel: editLabel };
}
