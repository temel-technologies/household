import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { tempImage } from './files';

/** Longest side of each copy: kept sharp enough to submit, sent just large enough to read, small for the list. */
const SIZES = { full: 2400, read: 1568, small: 200 } as const;

async function jpeg(uri: string, side: number, compress: number): Promise<string> {
  const image = await ImageManipulator.manipulate(uri, { maxWidth: side, maxHeight: side }).renderAsync();
  const { base64 } = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
  if (!base64) throw new Error('empty');
  return base64.replace(/^data:.*?,/, '');
}

export const toBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export type PreparedPhoto = { full: Uint8Array; small: Uint8Array; read: string };

/** Turns any photo the device can open into the JPEGs the app keeps and reads. */
export async function preparePhoto(bytes: Uint8Array, name: string): Promise<PreparedPhoto> {
  const temp = await tempImage(bytes, name);
  try {
    return {
      full: toBytes(await jpeg(temp.uri, SIZES.full, 0.85)),
      small: toBytes(await jpeg(temp.uri, SIZES.small, 0.7)),
      read: await jpeg(temp.uri, SIZES.read, 0.8),
    };
  } finally {
    temp.release();
  }
}
