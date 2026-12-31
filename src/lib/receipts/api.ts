/** Receipt rows, their photos, and the function that reads them. */
import { FunctionsHttpError } from '@supabase/supabase-js';

import type { ISODate } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { PreparedPhoto } from './photo';
import type { Receipt } from './receipts';

const COLUMNS = 'id, receipt_date, date_options, amount_cents, file_name, downloaded_at, submitted_at, created_at';
const BUCKET = 'receipts';
const URL_SECONDS = 6 * 3600;

const fullPath = (userId: string, id: string) => `${userId}/${id}.jpg`;
const smallPath = (userId: string, id: string) => `${userId}/${id}-small.jpg`;

const photos = () => supabase.storage.from(BUCKET);

export class ReceiptApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export async function listReceipts(): Promise<Receipt[]> {
  const all: Receipt[] = [];
  // the server returns at most 1000 rows at a time
  for (;;) {
    const { data, error } = await supabase.from('receipts').select(COLUMNS).order('created_at').order('id').range(all.length, all.length + 999);
    if (error) throw new Error(error.message);
    all.push(...(data as Receipt[]));
    if (data.length < 1000) return all;
  }
}

export type ReceiptPatch = Partial<Pick<Receipt, 'receipt_date' | 'date_options' | 'amount_cents' | 'downloaded_at' | 'submitted_at'>>;

export async function updateReceipt(id: string, patch: ReceiptPatch): Promise<Receipt> {
  const { data, error } = await supabase.from('receipts').update(patch).eq('id', id).select(COLUMNS).single();
  if (error) throw new Error(error.message);
  return data as Receipt;
}

export async function deleteReceipt(userId: string, id: string): Promise<void> {
  const { error } = await supabase.from('receipts').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await photos().remove([fullPath(userId, id), smallPath(userId, id)]);
}

export async function isAdded(hash: string): Promise<boolean> {
  const { data, error } = await supabase.from('receipts').select('id').eq('photo_hash', hash).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

/** Saves the photo and an empty receipt for it. Returns null if the same photo was added in the meantime. */
export async function addReceipt(userId: string, id: string, fileName: string, hash: string, photo: PreparedPhoto): Promise<string | null> {
  const paths = [fullPath(userId, id), smallPath(userId, id)];
  const jpeg = { contentType: 'image/jpeg' };
  const uploads = await Promise.all([photos().upload(paths[0], photo.full.buffer as ArrayBuffer, jpeg), photos().upload(paths[1], photo.small.buffer as ArrayBuffer, jpeg)]);
  const failed = uploads.find((u) => u.error)?.error;
  const { error } = failed ? { error: null } : await supabase.from('receipts').insert({ id, file_name: fileName.slice(-200), photo_hash: hash });
  if (!failed && !error) return id;
  // don't leave photos behind that no receipt points at
  await photos().remove(paths);
  if (error?.code === '23505') return null;
  throw new Error("Couldn't save it. Try adding it again.");
}

export async function photoUrls(userId: string, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await photos().createSignedUrls(ids.map((id) => smallPath(userId, id)), URL_SECONDS);
  if (error) throw new Error(error.message);
  return Object.fromEntries(data.flatMap((d, i) => (d.signedUrl ? [[ids[i], d.signedUrl]] : [])));
}

export async function photoUrl(userId: string, id: string): Promise<string> {
  const { data, error } = await photos().createSignedUrl(fullPath(userId, id), URL_SECONDS);
  if (error) throw new Error("Couldn't open that photo. Try again.");
  return data.signedUrl;
}

export type ReadResult = { amount_cents: number | null; date: ISODate | null; date_options: ISODate[] };

export async function readPhoto(base64: string, today: ISODate): Promise<ReadResult> {
  const { data, error } = await supabase.functions.invoke('receipts', { body: { image: base64, today } });
  if (!error) return data as ReadResult;
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const info = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (info?.code && info.message) throw new ReceiptApiError(info.code, info.message);
    // the function hasn't been put on the server yet
    if (res.status === 404 || res.status === 503) throw new ReceiptApiError('not_configured', "Receipt reading isn't set up on the server yet.");
  }
  throw new ReceiptApiError('unavailable', "Couldn't reach the server. Check your connection and try again.");
}
