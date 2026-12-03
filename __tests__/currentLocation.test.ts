import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { useCurrentLocation } from '../src/features/location/hooks/useCurrentLocation';

// Small hook harness: exercise asynchronous selection ordering without a native GPS.
const mockSlots: unknown[] = [];
let mockCursor = 0;
jest.mock('react', () => ({
  useState: (initial: unknown) => {
    const index = mockCursor++;
    if (!(index in mockSlots)) mockSlots[index] = initial;
    return [
      mockSlots[index],
      (value: unknown) => {
        mockSlots[index] = value;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = mockCursor++;
    if (!(index in mockSlots)) mockSlots[index] = { current: initial };
    return mockSlots[index];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: () => undefined,
}));
jest.mock('expo-location', () => ({
  reverseGeocodeAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  PermissionStatus: { GRANTED: 'granted' },
  Accuracy: { High: 4 },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

function render() {
  mockCursor = 0;
  // Hooks above are replaced with the deterministic state/ref harness in this test.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useCurrentLocation();
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const first = { latitude: 16.05, longitude: 108.2, accuracy: null };
const second = { latitude: 16.07, longitude: 108.22, accuracy: null };
beforeEach(() => {
  mockSlots.length = 0;
  jest.resetAllMocks();
  jest.replaceProperty(Platform, 'OS', 'ios');
});

it('web pin selection does not call the unsupported native reverse geocoder', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await render().selectCoordinate(first);
  expect(render().coordinate).toMatchObject({ ...first, source: 'manual' });
  expect(render().status).toBe('granted');
  expect(Location.reverseGeocodeAsync).not.toHaveBeenCalled();
});

it('web without geolocation returns an error while still allowing manual pin selection', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  try {
    expect(await render().requestLocation()).toBeNull();
    expect(render().status).toBe('error');
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    await render().selectCoordinate(second);
    expect(render().coordinate).toMatchObject(second);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});

it('an older geocoder response cannot replace the latest pin label', async () => {
  const old = deferred<Location.LocationGeocodedAddress[]>();
  jest
    .mocked(Location.reverseGeocodeAsync)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce([{ street: 'New pin' } as Location.LocationGeocodedAddress]);
  const selection = render();
  const pending = selection.selectCoordinate(first);
  await selection.selectCoordinate(second);
  old.resolve([{ street: 'Old pin' } as Location.LocationGeocodedAddress]);
  await pending;
  expect(render().coordinate).toMatchObject(second);
  expect(render().label).toBe('New pin');
});

it.each([false, true])(
  'preserves a manually typed label when reverse lookup settles, rejection=%s',
  async (failure) => {
    const lookup = deferred<Location.LocationGeocodedAddress[]>();
    jest.mocked(Location.reverseGeocodeAsync).mockReturnValue(lookup.promise);
    const selection = render();
    const pending = selection.selectCoordinate(first);
    selection.setLabel('Customer entrance');
    if (failure) lookup.reject(new Error('Offline'));
    else lookup.resolve([{ street: 'Lookup label' } as Location.LocationGeocodedAddress]);
    await pending;
    expect(render().label).toBe('Customer entrance');
  },
);

it('web requests a fresh high-accuracy geolocation fix with maximumAge 0', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const getCurrentPosition = jest.fn((success: PositionCallback) => {
    success({
      coords: {
        latitude: 16.0544,
        longitude: 108.2022,
        accuracy: 35,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        toJSON: () => ({}),
      },
      timestamp: Date.now(),
      toJSON: () => ({}),
    });
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { geolocation: { getCurrentPosition } },
  });
  try {
    const selected = await render().requestLocation();
    expect(selected).toMatchObject({ latitude: 16.0544, longitude: 108.2022, accuracy: 35, source: 'gps' });
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true, maximumAge: 0 }),
    );
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});

it('a late GPS fix cannot move a pin selected manually while GPS was pending', async () => {
  const gps = deferred<Location.LocationObject>();
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ status: 'granted' } as Location.LocationPermissionResponse);
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(gps.promise);
  jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([]);
  const selection = render();
  const pending = selection.requestLocation();
  await Promise.resolve();
  await selection.selectCoordinate(second);
  gps.resolve({ coords: { ...first, accuracy: 10 } } as Location.LocationObject);
  await pending;
  expect(render().coordinate).toMatchObject({ ...second, source: 'manual' });
});
