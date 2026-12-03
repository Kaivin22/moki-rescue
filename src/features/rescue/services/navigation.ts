import { validCoordinate } from '@/src/features/maps/mapDocument';
import type { RequestDetails } from '@/src/types/rescue';

export function navigationDestination(
  request: Pick<
    RequestDetails,
    | 'status'
    | 'activeWorkType'
    | 'pickupLatitude'
    | 'pickupLongitude'
    | 'destinationLatitude'
    | 'destinationLongitude'
  >,
) {
  const transporting =
    request.activeWorkType === 'transport' &&
    ['transporting', 'awaiting_completion'].includes(request.status);
  const point = transporting
    ? { latitude: request.destinationLatitude, longitude: request.destinationLongitude }
    : { latitude: request.pickupLatitude, longitude: request.pickupLongitude };
  if (!validCoordinate(point)) throw new Error('NAVIGATION_DESTINATION_INVALID');
  return point;
}

type LatLng = { latitude: number; longitude: number };

function formatPoint(point: LatLng): string {
  return `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
}

export function googleMapsNavigationUrl(point: LatLng, origin?: LatLng | null): string {
  if (!validCoordinate(point)) throw new Error('NAVIGATION_DESTINATION_INVALID');
  const destination = formatPoint(point);
  const originParam =
    origin && validCoordinate(origin) ? `&origin=${encodeURIComponent(formatPoint(origin))}` : '';
  // Omitting origin lets Google Maps start turn-by-turn from the provider's live device location.
  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler&dir_action=navigate`;
}

export function googleMapsUniversalUrl(point: LatLng, origin?: LatLng | null): string {
  if (!validCoordinate(point)) throw new Error('NAVIGATION_DESTINATION_INVALID');
  const destination = formatPoint(point);
  const originParam =
    origin && validCoordinate(origin) ? `&origin=${encodeURIComponent(formatPoint(origin))}` : '';
  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}
