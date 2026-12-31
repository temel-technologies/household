import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { CHECK, DOWNLOAD, priceOf } from '@/components/receipts/parts';
import { Banner, Button, ChipGroup, Field, Icon, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { photoUrl } from '@/lib/receipts/api';
import { isComplete, isISODate, nextToSubmit, parseAmount, Receipt } from '@/lib/receipts/receipts';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';
import { useReceipts } from '@/providers/receipts';
import { radius, space, usePalette } from '@/theme';

/** One receipt: its photo, what was read, and what's left to do with it. Give it `key={receipt.id}`. */
export function ReceiptDetail({ receipt: r, onNext, onDeleted }: { receipt: Receipt; onNext: (id: string) => void; onDeleted: () => void }) {
  const p = usePalette();
  const { receipts, download, setSubmitted, readAgain } = useReceipts();
  const [busy, setBusy] = useState<'download' | 'read' | null>(null);
  const next = nextToSubmit(receipts, r.id);
  const complete = isComplete(r);
  const missing = [r.receipt_date ? null : 'date', r.amount_cents === null ? 'price' : null].filter(Boolean).join(' and ');

  const during = (what: 'download' | 'read', run: () => Promise<void>) => async () => {
    setBusy(what);
    await run();
    setBusy(null);
  };
  const downloadButton = (kind: 'primary' | 'secondary') => (
    <Button kind={kind} title={r.downloaded_at ? 'Download again' : 'Download image'} icon={DOWNLOAD} loading={busy === 'download'} onPress={during('download', () => download(r, true))} />
  );
  const submit = (kind: 'primary' | 'secondary') => <Button kind={kind} title="Mark submitted" icon={kind === 'primary' ? CHECK : undefined} onPress={() => setSubmitted(r, true, true)} />;

  return (
    <View style={styles.stack}>
      <Photo id={r.id} />
      {!complete ? (
        r.date_options.length && !r.receipt_date ? (
          <View style={[styles.ask, { backgroundColor: p.warnSoft }]}>
            <Text variant="label">Which day was this?</Text>
            <Text variant="caption">The date on the receipt can be read more than one way.</Text>
            <DateChoice receipt={r} />
          </View>
        ) : (
          <Banner
            tone="warn"
            title={`The ${missing} couldn't be read`}
            body={r.receipt_date ? 'Type it in below.' : 'Add it and this receipt moves into the right day.'}
            action={<Button small kind="ghost" title="Read again" loading={busy === 'read'} onPress={during('read', () => readAgain(r))} />}
          />
        )
      ) : null}
      <View style={styles.fields}>
        <PriceField key={`p${r.amount_cents}`} receipt={r} />
        <DayField key={`d${r.receipt_date}`} receipt={r} />
      </View>
      <View style={styles.actions}>
        {r.submitted_at ? (
          <>
            <View style={[styles.done, { backgroundColor: p.doneSoft }]}>
              <Icon name={CHECK} size={18} color={p.accent} />
              <Text variant="label" color={p.accent} style={styles.flex}>
                Submitted
              </Text>
              <Button small kind="ghost" title="Undo" onPress={() => setSubmitted(r, false, true)} />
            </View>
            {downloadButton('secondary')}
          </>
        ) : !complete ? (
          downloadButton('secondary')
        ) : r.downloaded_at ? (
          <>
            {submit('primary')}
            {downloadButton('secondary')}
          </>
        ) : (
          <>
            {downloadButton('primary')}
            {submit('secondary')}
          </>
        )}
        {next ? <Button kind="ghost" title={`Next to submit: ${priceOf(next)}, ${formatShort(next.receipt_date!)}`} onPress={() => onNext(next.id)} /> : null}
      </View>
      <DeleteReceipt id={r.id} onDeleted={onDeleted} />
    </View>
  );
}

function Photo({ id }: { id: string }) {
  const p = usePalette();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState(false);
  const [ratio, setRatio] = useState(0.75);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    photoUrl(userId, id).then(
      (u) => live && setUrl(u),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [userId, id]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={big ? 'Receipt photo. Make smaller' : 'Receipt photo. Enlarge'}
      disabled={!url}
      onPress={() => setBig(!big)}
      style={[styles.photo, { backgroundColor: p.surfaceAlt }, big ? { aspectRatio: ratio } : { height: 340 }]}>
      {url ? (
        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="contain" onLoad={(e) => setRatio(e.source.width / e.source.height || 0.75)} onError={() => setFailed(true)} />
      ) : null}
      {failed ? <Text color={p.textMuted}>{"The photo couldn't be loaded."}</Text> : !url ? <ActivityIndicator color={p.accent} /> : null}
    </Pressable>
  );
}

function PriceField({ receipt: r }: { receipt: Receipt }) {
  const { update } = useReceipts();
  const [text, setText] = useState(r.amount_cents === null ? '' : (r.amount_cents / 100).toFixed(2));
  const cents = parseAmount(text);
  const save = () => {
    if (cents !== null && cents !== r.amount_cents) update(r.id, { amount_cents: cents });
  };
  return (
    <View style={styles.flex}>
      <Field label="Price" value={text} onChangeText={setText} onBlur={save} onSubmitEditing={save} placeholder="0.00" inputMode="decimal" hint={text && cents === null ? 'Enter an amount like 18.00' : undefined} />
    </View>
  );
}

function DayField({ receipt: r }: { receipt: Receipt }) {
  const { today } = useHousehold();
  const { update } = useReceipts();
  const [text, setText] = useState(r.receipt_date ?? '');
  const future = isISODate(text) && text > today;
  return (
    <View style={styles.flex}>
      <DateField
        label="Date"
        value={text}
        onChange={(d) => {
          setText(d);
          // a browser reports half-typed years such as 0002 as dates
          if (isISODate(d) && d >= '2000-01-01' && d <= today && d !== r.receipt_date) update(r.id, { receipt_date: d, date_options: [] });
        }}
        hint={future ? "That's after today" : undefined}
      />
    </View>
  );
}

function DateChoice({ receipt: r }: { receipt: Receipt }) {
  const { update } = useReceipts();
  return <ChipGroup options={r.date_options.map((d) => ({ value: d, label: formatShort(d) }))} value="" onChange={(d) => update(r.id, { receipt_date: d, date_options: [] })} />;
}

function DeleteReceipt({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const { remove } = useReceipts();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return <Button kind="danger" title="Delete receipt" onPress={() => setAsking(true)} />;
  return (
    <View style={styles.fields}>
      <Button style={styles.flex} kind="secondary" title="Keep it" onPress={() => setAsking(false)} />
      <Button
        style={styles.flex}
        kind="danger"
        title="Delete for good"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          const ok = await remove(id);
          setBusy(false);
          if (ok) onDeleted();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: space.lg },
  photo: { width: '100%', borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ask: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  fields: { flexDirection: 'row', gap: space.md },
  actions: { gap: space.sm },
  done: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingLeft: space.lg, paddingRight: space.xs, minHeight: 46 },
});
