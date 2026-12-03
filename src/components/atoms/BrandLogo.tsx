import { Image } from 'react-native';

/** The same brand asset used by the launcher, splash screen and web favicon. */
export function BrandLogo({ size = 48 }: { size?: number }) {
  return (
    <Image
      source={require('../../../assets/branding/moki-rescue-logo.png')}
      resizeMode="contain"
      accessibilityLabel="Moki Rescue"
      style={{ width: size, height: size, borderRadius: size / 5 }}
    />
  );
}
