import { unzipSync } from 'fflate';

/** Nothing here needs more, and it stops a broken or hostile zip from filling the device's memory. */
export const MAX_FILES = 200;
const MAX_BYTES = 40 * 1024 * 1024;

const PHOTO = /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i;

export const baseName = (path: string) => path.split(/[\\/]/).pop() || path;
export const isPhotoName = (name: string) => PHOTO.test(name);

export type ZipContents = {
  /** paths of the photos, in name order */
  photos: string[];
  /** names of real files that were left out */
  skipped: string[];
};

/** Looks inside a zip without unpacking it. */
export function listZip(zip: Uint8Array): ZipContents {
  const photos: string[] = [];
  const skipped: string[] = [];
  try {
    unzipSync(zip, {
      filter: ({ name, originalSize }) => {
        const file = baseName(name);
        // folders, and the hidden copies macOS adds
        if (name.endsWith('/') || name.startsWith('__MACOSX/') || file.startsWith('.') || file === 'Thumbs.db') return false;
        if (isPhotoName(file) && originalSize <= MAX_BYTES && photos.length < MAX_FILES) photos.push(name);
        else skipped.push(file);
        return false;
      },
    });
  } catch {
    throw new Error("That zip file couldn't be opened. Try making it again.");
  }
  photos.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return { photos, skipped };
}

/** Unpacks a single file, so only one photo is in memory at a time. */
export function readZipEntry(zip: Uint8Array, path: string): Uint8Array {
  const bytes = unzipSync(zip, { filter: (f) => f.name === path && f.originalSize <= MAX_BYTES })[path];
  if (!bytes) throw new Error('missing');
  return bytes;
}

/**
 * Fingerprint for spotting a photo that's already been added (cyrb53, two seeds, plus the size).
 * Plain arithmetic because the browser's own hashing needs https, which a phone on the local network lacks.
 */
export function fingerprint(bytes: Uint8Array): string {
  const one = (seed: number) => {
    let a = 0xdeadbeef ^ seed;
    let b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < bytes.length; i++) {
      a = Math.imul(a ^ bytes[i], 2654435761);
      b = Math.imul(b ^ bytes[i], 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
  };
  return `${one(1)}${one(2)}-${bytes.length.toString(16)}`;
}
