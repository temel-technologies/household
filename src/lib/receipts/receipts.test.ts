import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { displayName, downloadName, groupByDay, isISODate, nextToSubmit, parseAmount, Receipt, totals } from './receipts';
import { fingerprint, listZip, readZipEntry } from './zip';

const r = (id: string, receipt_date: string | null, amount_cents: number | null, submitted = false): Receipt => ({
  id, receipt_date, amount_cents, date_options: [], file_name: `IMG_${id}.jpg`, downloaded_at: null, submitted_at: submitted ? '2026-12-30T00:00:00Z' : null, created_at: '',
});
const list = [r('1', '2026-12-29', 1800), r('2', '2026-12-29', 650), r('3', '2026-12-23', 2200, true), r('4', null, 1200), r('5', '2026-12-17', null)];

describe('grouping', () => {
  it('puts undated first, then newest day first, with a total per day', () => {
    expect(groupByDay(list, 'all').map((g) => [g.title, g.totalCents, g.receipts.length])).toEqual([
      ['Needs a date', 1200, 1], ['Tue 29 Dec', 2450, 2], ['Wed 23 Dec', 2200, 1], ['Thu 17 Dec', 0, 1],
    ]);
  });
  it('filters by submitted', () => {
    expect(groupByDay(list, 'done').flatMap((g) => g.receipts.map((x) => x.id))).toEqual(['3']);
    expect(groupByDay(list, 'todo').flatMap((g) => g.receipts)).toHaveLength(4);
  });
  it('orders photos the way they were taken', () => {
    expect(groupByDay([r('10', '2026-12-01', 1), r('9', '2026-12-01', 1)], 'all')[0].receipts.map((x) => x.id)).toEqual(['9', '10']);
  });
  it('totals', () => expect(totals(list)).toEqual({ todoCents: 3650, doneCents: 2200, todoCount: 4, doneCount: 1 }));
});

describe('nextToSubmit', () => {
  it('moves down the list, skipping submitted and unfinished ones, and wraps round', () => {
    expect(nextToSubmit(list, '1')?.id).toBe('2');
    expect(nextToSubmit(list, '2')?.id).toBe('1');
    expect(nextToSubmit([list[0]], '1')).toBeNull();
  });
});

it('names receipts by date and total', () => {
  expect(downloadName(list[0])).toBe('2026-12-29_18.00.jpg');
  expect(downloadName(r('x', null, null))).toBe('no-date_no-total.jpg');
  expect(list.map(displayName)).toEqual(['2026-12-29_18.00.jpg', '2026-12-29_6.50.jpg', '2026-12-23_22.00.jpg', 'IMG_4.jpg', 'IMG_5.jpg']);
});

it('reads typed amounts', () => {
  expect(['18', '$18.5', '18,50', '1,234.50', '.5', '0'].map(parseAmount)).toEqual([1800, 1850, 1850, 123450, 50, 0]);
  expect(['', 'abc', '1.2.3', '-4', '1.234', '99999999'].map(parseAmount)).toEqual([null, null, null, null, null, null]);
});

it('checks dates', () => expect(['2026-12-29', '2026-02-30', '2026-1-1', ''].map(isISODate)).toEqual([true, false, false, false]));

describe('zip', () => {
  const zip = zipSync({ 'trip/IMG_10.JPG': strToU8('ten'), 'trip/IMG_9.heic': strToU8('nine'), 'trip/notes.txt': strToU8('x'), '__MACOSX/trip/._IMG_9.heic': strToU8('x'), 'trip/.DS_Store': strToU8('x') });
  it('finds photos in folders and ignores hidden files', () => {
    expect(listZip(zip)).toEqual({ photos: ['trip/IMG_9.heic', 'trip/IMG_10.JPG'], skipped: ['notes.txt'] });
  });
  it('unpacks one file', () => expect(new TextDecoder().decode(readZipEntry(zip, 'trip/IMG_10.JPG'))).toBe('ten'));
  it('explains a broken zip', () => expect(() => listZip(strToU8('not a zip'))).toThrow("couldn't be opened"));
  it('tells photos apart', () => {
    expect(fingerprint(strToU8('a'))).toBe(fingerprint(strToU8('a')));
    expect(fingerprint(strToU8('a'))).not.toBe(fingerprint(strToU8('b')));
  });
});
