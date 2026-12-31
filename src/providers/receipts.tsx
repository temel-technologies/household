import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { formatMoney } from '@/lib/finance/analysis';
import {
  deleteReceipt, listReceipts, photoUrl, photoUrls, readPhoto, ReceiptPatch, updateReceipt,
} from '@/lib/receipts/api';
import { saveImage } from '@/lib/receipts/files';
import { useImportJob } from '@/lib/receipts/importer';
import { preparePhoto } from '@/lib/receipts/photo';
import { downloadName, Receipt } from '@/lib/receipts/receipts';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';

/** A short message at the bottom of the screen, with an optional way back. */
export type Notice = { text: string; tone?: 'error'; undo?: () => void };

type ReceiptsState = {
  receipts: Receipt[];
  loading: boolean;
  /** small pictures for the list, by receipt */
  thumbs: Record<string, string>;
  notice: Notice | null;
  setNotice: (n: Notice | null) => void;
  update: (id: string, patch: ReceiptPatch) => Promise<boolean>;
  /** `quiet` where the page itself already shows what changed */
  setSubmitted: (r: Receipt, submitted: boolean, quiet?: boolean) => Promise<void>;
  download: (r: Receipt, quiet?: boolean) => Promise<void>;
  readAgain: (r: Receipt) => Promise<void>;
  remove: (id: string) => Promise<boolean>;
};

const ReceiptsContext = createContext<ReceiptsState | null>(null);
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ReceiptsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const { today } = useHousehold();
  const userId = session?.user.id;
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const latest = useRef(0);
  const job = useImportJob();
  const added = job?.items.filter((i) => i.status === 'read' || i.status === 'unread').length ?? 0;

  const refresh = useCallback(async () => {
    if (!userId) return;
    const run = ++latest.current;
    try {
      const next = await listReceipts();
      const urls = await photoUrls(userId, next.map((r) => r.id));
      if (run !== latest.current) return;
      setReceipts(next);
      setThumbs(urls);
    } catch (e) {
      if (run === latest.current) setNotice({ tone: 'error', text: `Couldn't load your receipts. ${messageOf(e)}` });
    }
    if (run === latest.current) setLoading(false);
  }, [userId]);

  // again whenever an import finishes another photo
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh, added, job?.running]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<ReceiptsState>(() => {
    const fail = (e: unknown) => {
      setNotice({ tone: 'error', text: messageOf(e) });
      return false;
    };
    const update = async (id: string, patch: ReceiptPatch) => {
      // a list that was already on its way would put the old values back
      latest.current++;
      setReceipts((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      try {
        await updateReceipt(id, patch);
        return true;
      } catch (e) {
        refresh();
        return fail(e);
      }
    };
    const setSubmitted = async (r: Receipt, submitted: boolean, quiet = false) => {
      const ok = await update(r.id, { submitted_at: submitted ? new Date().toISOString() : null });
      if (!ok || quiet) return;
      setNotice({
        text: submitted ? `${formatMoney(r.amount_cents ?? 0)} marked submitted` : 'Moved back to To submit',
        undo: submitted ? () => void setSubmitted(r, false) : undefined,
      });
    };
    return {
      receipts, loading, thumbs, notice, setNotice, update, setSubmitted,
      download: async (r, quiet = false) => {
        if (!userId) return;
        try {
          const name = downloadName(r);
          await saveImage(await photoUrl(userId, r.id), name);
          await update(r.id, { downloaded_at: new Date().toISOString() });
          if (!quiet) setNotice({ text: `Saved ${name}` });
        } catch (e) {
          fail(e);
        }
      },
      readAgain: async (r) => {
        if (!userId) return;
        try {
          const res = await fetch(await photoUrl(userId, r.id));
          const photo = await preparePhoto(new Uint8Array(await res.arrayBuffer()), 'receipt.jpg');
          const read = await readPhoto(photo.read, today);
          // keep anything already filled in by hand
          await update(r.id, {
            amount_cents: r.amount_cents ?? read.amount_cents,
            receipt_date: r.receipt_date ?? read.date,
            date_options: r.receipt_date ? [] : read.date_options,
          });
          const missing = [r.amount_cents ?? read.amount_cents, r.receipt_date ?? read.date].includes(null);
          setNotice({ text: missing ? "Some of it still can't be read. Type in what's missing." : 'Got the price and date' });
        } catch (e) {
          fail(e);
        }
      },
      remove: async (id) => {
        if (!userId) return false;
        try {
          await deleteReceipt(userId, id);
          latest.current++;
          setReceipts((rs) => rs.filter((r) => r.id !== id));
          setNotice({ text: 'Receipt deleted' });
          return true;
        } catch (e) {
          return fail(e);
        }
      },
    };
  }, [receipts, loading, thumbs, notice, refresh, userId, today]);

  return <ReceiptsContext.Provider value={value}>{children}</ReceiptsContext.Provider>;
}

export function useReceipts(): ReceiptsState {
  const ctx = useContext(ReceiptsContext);
  if (!ctx) throw new Error('useReceipts must be used inside ReceiptsProvider');
  return ctx;
}
