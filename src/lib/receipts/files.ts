import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';

import { pickPhoto } from '@/lib/food/photo';
import type { PickedFile, TempImage } from './types';

export async function pickZip(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/x-zip-compressed'], copyToCacheDirectory: true });
  if (res.canceled) return null;
  const { uri, name } = res.assets[0];
  return { name, load: () => new File(uri).bytes() };
}

const fromAsset = (a: ImagePicker.ImagePickerAsset, i: number): PickedFile => ({ name: a.fileName ?? `Photo ${i + 1}`, load: () => new File(a.uri).bytes() });

export async function pickPhotos(): Promise<PickedFile[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
  return res.canceled ? [] : res.assets.map(fromAsset);
}

export async function takePhoto(): Promise<PickedFile[]> {
  const asset = await pickPhoto('camera');
  return asset ? [fromAsset(asset, 0)] : [];
}

/** Puts bytes somewhere the image tools can open them. */
export async function tempImage(bytes: Uint8Array, name: string): Promise<TempImage> {
  const ext = /\.\w+$/.exec(name)?.[0] ?? '.jpg';
  const file = new File(Paths.cache, `receipt-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  file.create();
  await file.write(bytes);
  return { uri: file.uri, release: () => file.delete() };
}

/** Phones have no downloads folder to write to, so this opens the share sheet: Save Image, Files, Mail and so on. */
export async function saveImage(url: string, name: string): Promise<void> {
  const file = await File.downloadFileAsync(url, new File(Paths.cache, name), { idempotent: true });
  await Sharing.shareAsync(file.uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg' });
}
