import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type Photo = { uri: string; base64: string };

/** Longest side sent for reading: enough for receipt print, small enough to upload quickly. */
const MAX_SIDE = 1568;

/**
 * Must be called straight from a tap (browsers require it). In a browser the picker itself offers the
 * camera on phones, so both sources open the same thing there. Returns null if nothing was chosen.
 */
export async function pickPhoto(source: 'camera' | 'library'): Promise<ImagePicker.ImagePickerAsset | null> {
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new Error('Allow camera access in your phone settings to take photos here.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  return res.canceled ? null : (res.assets[0] ?? null);
}

export async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE || !asset.width) {
    // give one side only: the other follows, and the web version breaks on an explicit null
    context.resize(asset.width > asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error("That photo couldn't be opened. Try another one.");
  return { uri: saved.uri, base64: saved.base64.replace(/^data:.*?,/, '') };
}
