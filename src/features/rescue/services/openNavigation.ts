import { Linking, Platform } from 'react-native';
import { googleMapsNavigationUrl, googleMapsUniversalUrl } from './navigation';

type Coordinate = { latitude: number; longitude: number };

/**
 * Opens Google Maps directions reliably across Web, Android, and iOS.
 * - Web passes the provider's saved origin when available so desktop IP location does not skew the route.
 * - Android uses the official Maps URLs v1 two-wheeler navigation link (exact lat,lng without POI re-geocoding),
 *   falling back to the native intent scheme and universal HTTPS URL.
 * - iOS opens the Google Maps app when installed and falls back to the universal HTTPS URL.
 */
export async function openGoogleMapsNavigation(point: Coordinate, origin?: Coordinate | null): Promise<void> {
  const universalUrl = googleMapsUniversalUrl(point, origin);
  const destination = `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const opened = window.open(universalUrl, '_blank', 'noopener,noreferrer');
      if (opened) return;
    }
    await Linking.openURL(universalUrl);
    return;
  }

  if (Platform.OS === 'android') {
    try {
      await Linking.openURL(googleMapsNavigationUrl(point));
      return;
    } catch {
      try {
        await Linking.openURL(`google.navigation:q=${destination}&mode=l`);
        return;
      } catch {
        await Linking.openURL(universalUrl);
        return;
      }
    }
  }

  if (Platform.OS === 'ios') {
    const iosGoogleMaps = `comgooglemaps://?daddr=${destination}&directionsmode=driving`;
    try {
      if (await Linking.canOpenURL(iosGoogleMaps)) {
        await Linking.openURL(iosGoogleMaps);
        return;
      }
    } catch {
      // Fall back to universal HTTPS Google Maps URL.
    }
  }

  await Linking.openURL(universalUrl);
}
