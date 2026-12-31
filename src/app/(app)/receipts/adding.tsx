import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { CHECK } from '@/components/receipts/parts';
import { Banner, Button, Card, Icon, PageHeader, Screen, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { clearImport, ImportItem, useImportJob } from '@/lib/receipts/importer';
import { backTo } from '@/lib/navigation';
import { radius, space, usePalette } from '@/theme';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What's happening to the photos just added. Goes back to the list by itself when everything was read. */
export default function Adding() {
  const p = usePalette();
  const job = useImportJob();
  const items = job?.items ?? [];
  const have = (...s: ImportItem['status'][]) => items.filter((i) => s.includes(i.status)).length;
  const finished = items.length - have('waiting', 'reading');
  const clean = !!job && !job.running && !job.problem && !job.skipped.length && have('read') === items.length;

  useFocusEffect(
    useCallback(() => {
      if (!clean) return;
      const timer = setTimeout(() => {
        backTo('/receipts');
        clearImport();
      }, 900);
      return () => clearTimeout(timer);
    }, [clean]),
  );

  if (!job) return <Redirect href="/receipts" />;
  const added = have('read', 'unread');
  const title = job.running ? `Reading ${Math.min(finished + 1, items.length)} of ${items.length}` : added ? `${count(added, 'receipt')} added` : 'Nothing new was added';
  const notes = [
    have('duplicate') ? `${count(have('duplicate'), 'photo was', 'photos were')} already here, so not added twice.` : null,
    have('failed') ? `${count(have('failed'), "photo couldn't", "photos couldn't")} be opened or saved.` : null,
    job.skipped.length ? `Left out of the zip: ${job.skipped.slice(0, 5).join(', ')}${job.skipped.length > 5 ? ` and ${job.skipped.length - 5} more` : ''}.` : null,
  ].filter(Boolean);

  return (
    <Screen header={<PageHeader title={title} back={{ label: 'Receipts', onPress: () => backTo('/receipts') }} />}>
      <View style={{ gap: space.md }}>
        <Text variant="caption" color={p.textMuted}>
          {job.label}
          {job.running ? '. You can look around the app, but keep it open until this finishes.' : ''}
        </Text>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: items.length, now: finished }} style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
          <View style={[styles.bar, { backgroundColor: p.accent, width: `${(finished / Math.max(items.length, 1)) * 100}%` }]} />
        </View>
      </View>
      {job.problem ? <Banner tone="warn" title={job.problem} body="The photos are saved. You can type in the price and date, or have them read again later." /> : null}
      {!job.running && notes.length ? <Banner title="A few things to know" body={notes.join(' ')} /> : null}
      <Card style={styles.card}>
        {items.map((i, n) => (
          <View key={n} style={[styles.row, n > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }]}>
            <View style={styles.flex}>
              <Text variant="label" color={i.status === 'read' ? p.text : p.textMuted}>
                {describe(i)}
              </Text>
              <Text variant="caption" color={p.textMuted} numberOfLines={1}>
                {i.name}
              </Text>
            </View>
            {i.status === 'read' ? <Icon name={CHECK} size={18} color={p.done} /> : i.status === 'reading' ? <ActivityIndicator size="small" color={p.accent} /> : null}
          </View>
        ))}
      </Card>
      {!job.running ? (
        <Button
          title="See receipts"
          onPress={() => {
            backTo('/receipts');
            clearImport();
          }}
        />
      ) : null}
    </Screen>
  );
}

function describe(i: ImportItem): string {
  switch (i.status) {
    case 'waiting':
      return 'Waiting';
    case 'reading':
      return 'Reading…';
    case 'duplicate':
      return 'Already added';
    case 'failed':
      return "Couldn't be added";
    case 'unread':
      return 'Saved, needs its price and date';
    case 'read': {
      const { amount_cents, date, date_options } = i.result!;
      return `${amount_cents === null ? 'No price found' : formatMoney(amount_cents)} · ${date ? formatShort(date) : date_options.length ? 'which day?' : 'no date found'}`;
    }
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: radius.pill },
  card: { padding: 0, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 2, paddingHorizontal: space.lg },
});
