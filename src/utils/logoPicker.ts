import * as ImagePicker from 'expo-image-picker';

/**
 * Picks an ISP logo image from the device library and returns a base64 data URI
 * so it persists cleanly in AsyncStorage and renders inside both React Native
 * invoices and Web Canvas PNG exports.
 */
export async function pickBrandLogo(): Promise<string | null> {
  try {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return null;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.72,
      base64: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    if (asset.base64) {
      const mime = asset.mimeType || 'image/png';
      return `data:${mime};base64,${asset.base64}`;
    }
    return asset.uri || null;
  } catch {
    return null;
  }
}
