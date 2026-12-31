import { router } from 'expo-router';

import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';
import { useReceipts } from '@/providers/receipts';
import { pickPhotos, pickZip, takePhoto } from './files';
import { startImport } from './importer';
import type { PickedFile } from './types';
import { listZip, readZipEntry } from './zip';

/** The three ways to add receipts. Each must be called straight from a tap: browsers require it for file choosers. */
export function useAddReceipts() {
  const { session } = useAuth();
  const { today } = useHousehold();
  const { setNotice } = useReceipts();
  const userId = session?.user.id;

  const guard = (run: () => Promise<void>) => async () => {
    setNotice(null);
    try {
      await run();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };
  const begin = async (label: string, files: PickedFile[], skipped?: string[]) => {
    if (!userId) return;
    const running = startImport(userId, today, label, files, skipped);
    router.push('/receipts/adding');
    await running;
  };
  const photos = (pick: () => Promise<PickedFile[]>) =>
    guard(async () => {
      const files = await pick();
      if (files.length) await begin(files.length === 1 ? files[0].name : `${files.length} photos`, files);
    });

  return {
    zip: guard(async () => {
      const picked = await pickZip();
      if (!picked) return;
      const bytes = await picked.load();
      const { photos: paths, skipped } = listZip(bytes);
      if (!paths.length) throw new Error(`There are no photos in ${picked.name}.`);
      await begin(picked.name, paths.map((path) => ({ name: path, load: async () => readZipEntry(bytes, path) })), skipped);
    }),
    photos: photos(pickPhotos),
    camera: photos(takePhoto),
  };
}
