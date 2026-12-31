/**
 * Adds photos one by one: save it, then read its price and date. It lives outside React so it keeps
 * going, and can still be seen, when you move to another part of the app.
 */
import { useSyncExternalStore } from 'react';

import type { ISODate } from '@/lib/dates';
import { addReceipt, isAdded, readPhoto, ReadResult, ReceiptApiError, updateReceipt } from './api';
import { preparePhoto } from './photo';
import type { PickedFile } from './types';
import { baseName, fingerprint } from './zip';

export type ImportItem = {
  name: string;
  status: 'waiting' | 'reading' | 'read' | 'unread' | 'duplicate' | 'failed';
  result?: ReadResult;
};
export type ImportJob = {
  id: number;
  /** "receipts.zip" or "3 photos" */
  label: string;
  items: ImportItem[];
  /** files in the zip that aren't photos */
  skipped: string[];
  running: boolean;
  /** why reading stopped working, when it did */
  problem: string | null;
};

const AT_ONCE = 3;

let job: ImportJob | null = null;
const listeners = new Set<() => void>();
const set = (next: ImportJob | null) => {
  job = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useImportJob = () => useSyncExternalStore(subscribe, () => job, () => null);
export const clearImport = () => {
  if (!job?.running) set(null);
};

/** crypto.randomUUID needs https in browsers, which a phone on the local network doesn't have */
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x8]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

export async function startImport(userId: string, today: ISODate, label: string, files: PickedFile[], skipped: string[] = []): Promise<void> {
  if (job?.running) throw new Error('Receipts are already being added. Wait for those to finish first.');
  const id = (job?.id ?? 0) + 1;
  set({ id, label, items: files.map((f) => ({ name: baseName(f.name), status: 'waiting' })), skipped, running: true, problem: null });

  const update = (patch: Partial<ImportJob>) => job && set({ ...job, ...patch });
  const mark = (i: number, patch: Partial<ImportItem>) => job && update({ items: job.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  /** once the key is missing or the day's limit is reached, asking for the rest won't help */
  let canRead = true;
  const seen = new Set<string>();

  const one = async (i: number) => {
    mark(i, { status: 'reading' });
    try {
      const bytes = await files[i].load();
      const hash = fingerprint(bytes);
      if (seen.has(hash) || (await isAdded(hash))) return mark(i, { status: 'duplicate' });
      seen.add(hash);
      const photo = await preparePhoto(bytes, files[i].name);
      const saved = await addReceipt(userId, uuid(), baseName(files[i].name), hash, photo);
      if (!saved) return mark(i, { status: 'duplicate' });
      // it's kept from here on: if reading fails, the price and date can be typed in
      if (!canRead) return mark(i, { status: 'unread' });
      try {
        const result = await readPhoto(photo.read, today);
        await updateReceipt(saved, { amount_cents: result.amount_cents, receipt_date: result.date, date_options: result.date_options });
        mark(i, { status: 'read', result });
      } catch (e) {
        if (e instanceof ReceiptApiError && e.code !== 'unreadable') {
          if (e.code === 'not_configured' || e.code === 'daily_limit') canRead = false;
          update({ problem: e.message });
        }
        mark(i, { status: 'unread' });
      }
    } catch {
      mark(i, { status: 'failed' });
    }
  };

  let next = 0;
  const worker = async () => {
    while (next < files.length) await one(next++);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  update({ running: false });
}
