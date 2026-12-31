import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AddCard, CAMERA, PHOTOS, priceOf, ReceiptRow, UPLOAD } from '@/components/receipts/parts';
import { ReceiptDetail } from '@/components/receipts/receipt-detail';
import { Button, Card, Empty, FabMenu, Loading, PageHeader, Screen, Segmented, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { useImportJob } from '@/lib/receipts/importer';
import { Filter, groupByDay, totals } from '@/lib/receipts/receipts';
import { useAddReceipts } from '@/lib/receipts/use-add-receipts';
import { useReceipts } from '@/providers/receipts';
import { space, usePalette } from '@/theme';

/** Wide enough for the list and the open receipt side by side, next to the sidebar. */
const TWO_PANES = 1080;

export default function Receipts() {
  const p = usePalette();
  const { width } = useWindowDimensions();
  const { receipts, loading } = useReceipts();
  const add = useAddReceipts();
  const job = useImportJob();
  const [filter, setFilter] = useState<Filter>('todo');
  const [selected, setSelected] = useState<string | null>(null);

  if (loading) return <Loading />;
  const wide = width >= TWO_PANES;
  const running = job?.running ? <AddingLink done={job.items.filter((i) => i.status !== 'waiting' && i.status !== 'reading').length} total={job.items.length} /> : null;
  if (!receipts.length)
    return (
      <Screen header={<PageHeader title="Parking receipts" />}>
        {running ?? <AddCard />}
      </Screen>
    );

  const sums = totals(receipts);
  const groups = groupByDay(receipts, filter);
  const open = wide ? (receipts.find((r) => r.id === selected) ?? groups[0]?.receipts[0]) : undefined;

  const list = (
    <View style={styles.list}>
      {running}
      <View style={{ gap: 2 }}>
        <Text variant="display" style={styles.numbers}>
          {formatMoney(sums.todoCents)}
        </Text>
        <Text variant="caption" color={p.textMuted}>
          still to submit · {formatMoney(sums.doneCents)} submitted
        </Text>
      </View>
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'todo', label: `To submit (${sums.todoCount})` },
          { value: 'done', label: `Submitted (${sums.doneCount})` },
          { value: 'all', label: 'All' },
        ]}
      />
      {groups.map((g) => (
        <View key={g.date ?? 'none'} style={{ gap: space.sm }}>
          <View style={styles.day}>
            <Text variant="heading" color={g.date ? p.textMuted : p.warn}>
              {g.title}
            </Text>
            <Text variant="caption" color={p.textMuted} style={styles.numbers}>
              {formatMoney(g.totalCents)}
            </Text>
          </View>
          <Card style={styles.card}>
            {g.receipts.map((r, i) => (
              <ReceiptRow key={r.id} receipt={r} first={!i} selected={wide && r.id === open?.id} onOpen={() => (wide ? setSelected(r.id) : router.push({ pathname: '/receipts/[id]', params: { id: r.id } }))} />
            ))}
          </Card>
        </View>
      ))}
      {!groups.length ? <Empty title={filter === 'done' ? 'Nothing submitted yet' : 'Every receipt is submitted'} /> : null}
    </View>
  );

  if (!wide)
    return (
      <View style={{ flex: 1 }}>
        <Screen header={<PageHeader title="Parking receipts" />}>{list}</Screen>
        <FabMenu
          label="Add receipts"
          actions={[
            { label: 'Take a photo', icon: CAMERA, onPress: add.camera },
            { label: 'Choose photos', icon: PHOTOS, onPress: add.photos },
            { label: 'Upload zip file', icon: UPLOAD, onPress: add.zip },
          ]}
        />
      </View>
    );

  return (
    <Screen
      maxWidth={1080}
      header={
        <PageHeader
          title="Parking receipts"
          right={
            <View style={styles.buttons}>
              <Button kind="secondary" title="Choose photos" icon={PHOTOS} onPress={add.photos} />
              <Button title="Upload zip file" icon={UPLOAD} onPress={add.zip} />
            </View>
          }
        />
      }>
      <View style={styles.panes}>
        <View style={styles.pane}>{list}</View>
        <View style={styles.pane}>
          {open ? (
            <Card>
              <View>
                <Text variant="heading" color={open.receipt_date ? p.textMuted : p.warn}>
                  {open.receipt_date ? formatShort(open.receipt_date) : 'Needs a date'}
                </Text>
                <Text variant="title">{priceOf(open)}</Text>
              </View>
              <ReceiptDetail key={open.id} receipt={open} onNext={setSelected} onDeleted={() => setSelected(null)} />
            </Card>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

function AddingLink({ done, total }: { done: number; total: number }) {
  const p = usePalette();
  return (
    <Card>
      <View style={styles.day}>
        <Text variant="label">
          Adding receipts, {done} of {total} done
        </Text>
        <Link href="/receipts/adding" style={{ color: p.accent, fontWeight: '600' }}>
          View
        </Link>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xl },
  numbers: { fontVariant: ['tabular-nums'] },
  day: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
  card: { padding: 0, gap: 0, overflow: 'hidden' },
  buttons: { flexDirection: 'row', gap: space.sm },
  panes: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl },
  pane: { flex: 1, minWidth: 0 },
});
