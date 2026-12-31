import * as DocumentPicker from 'expo-document-picker';

import { pickPhoto } from '@/lib/food/photo';
import type { PickedFile, TempImage } from './types';

const bytesOf = async (uri: string) => new Uint8Array(await (await fetch(uri)).arrayBuffer());

async function pick(type: string[], multiple: boolean): Promise<PickedFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ type, multiple, base64: false });
  return res.canceled ? [] : res.assets.map((a) => ({ name: a.name, load: () => bytesOf(a.uri) }));
}

export const pickZip = async (): Promise<PickedFile | null> => (await pick(['.zip', 'application/zip', 'application/x-zip-compressed'], false))[0] ?? null;

export const pickPhotos = () => pick(['image/*', '.heic', '.heif'], true);

export async function takePhoto(): Promise<PickedFile[]> {
  const asset = await pickPhoto('camera');
  return asset ? [{ name: asset.fileName ?? 'Photo.jpg', load: () => bytesOf(asset.uri) }] : [];
}

/** iPhone photos (HEIC): the type is written near the start of the file, whatever it's called. */
const isHeic = (b: Uint8Array) => {
  const brand = String.fromCharCode(...b.subarray(4, 12));
  return brand.startsWith('ftyp') && /hei|hev|mif1|msf1/.test(brand.slice(4));
};

const opens = (url: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });

/** Puts bytes somewhere the image tools can open them, converting iPhone photos when the browser can't show them. */
export async function tempImage(bytes: Uint8Array, _name: string): Promise<TempImage> {
  const wrap = (blob: Blob): TempImage => {
    const uri = URL.createObjectURL(blob);
    return { uri, release: () => URL.revokeObjectURL(uri) };
  };
  const heic = isHeic(bytes);
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], heic ? { type: 'image/heic' } : undefined);
  const image = wrap(blob);
  if (!heic || (await opens(image.uri))) return image;
  image.release();
  // a large decoder, so it's only fetched when it's needed
  const { heicTo } = await import('heic-to');
  return wrap(await heicTo({ blob, type: 'image/jpeg', quality: 0.92 }));
}

export async function saveImage(url: string, name: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Couldn't download that photo. Try again.");
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari reads the file after the click returns
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
