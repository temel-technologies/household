import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { AddLine } from '@/components/food/add-line';
import { DatePill, listCard, lotAmount, lotName, Row, Stepper } from '@/components/food/parts';
import { Banner, Button, Card, Empty, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatAmount } from '@/lib/food/plan';
import type { Lot } from '@/lib/food/types';
import { backTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

const PLACES = [
  { key: 'leftovers', label: 'Leftovers' },
  { key: 'fridge', label: 'Fridge' },
  { key: 'freezer', label: 'Freezer' },
  { key: 'cupboard', label: 'Cupboard' },
] as const;

export default function Pantry() {
  const p = usePalette();
  const { today } = useHousehold();
  const { loading, error, clearError, lots, foods, foodById, addToPantry, setStapleOut } = useFood();
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <Loading />;

  const placeOf = (l: Lot) => (l.food_id ? (foodById.get(l.food_id)?.storage ?? 'cupboard') : 'leftovers');
  const sorted = [...lots].sort((a, b) => (a.use_by ?? '9999').localeCompare(b.use_by ?? '9999') || lotName(a, foodById).localeCompare(lotName(b, foodById)));
  const staples = foods.filter((f) => f.staple);

  return (
    <Screen header={<PageHeader title="Pantry" back={{ label: 'Food', onPress: () => backTo('/food') }} />}>
      {error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null}
      <AddLine placeholder="Try “2 cans black beans”" onAdd={addToPantry} />
      {!lots.length ? <Empty title="Nothing here yet" body="Tap the camera to add a receipt, or type things in above." /> : null}
      {PLACES.map(({ key, label }) => {
        const here = sorted.filter((l) => placeOf(l) === key);
        if (!here.length) return null;
        return (
          <Section key={key} title={label} count={here.length}>
            <Card style={listCard}>
              {here.map((l, i) => (
                <View key={l.id}>
                  <Row
                    first={!i}
                    title={lotName(l, foodById)}
                    detail={lotAmount(l, foodById)}
                    label={`${lotName(l, foodById)}, ${lotAmount(l, foodById)}, change`}
                    onPress={() => setOpen(open === l.id ? null : l.id)}
                    trail={l.use_by ? <DatePill date={l.use_by} today={today} /> : undefined}
                  />
                  {open === l.id ? <LotActions lot={l} onDone={() => setOpen(null)} /> : null}
                </View>
              ))}
            </Card>
          </Section>
        );
      })}
      {staples.length ? (
        <Section title="Always in the house">
          <Text variant="caption" color={p.textMuted}>
            Salt, oil and spices aren&apos;t counted. Say when one runs out and it goes on the list.
          </Text>
          <Card style={listCard}>
            {staples.map((f, i) => (
              <Row
                key={f.id}
                first={!i}
                title={f.name}
                detail={f.staple_out ? 'Out, on the list' : undefined}
                trail={<Button small kind="secondary" title={f.staple_out ? 'Got it' : 'Ran out'} onPress={() => setStapleOut(f, !f.staple_out)} />}
              />
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

function LotActions({ lot, onDone }: { lot: Lot; onDone: () => void }) {
  const { foodById, openPack, updateLot } = useFood();
  const food = lot.food_id ? foodById.get(lot.food_id) : undefined;
  const [amount, setAmount] = useState(lot.amount);
  const [useBy, setUseBy] = useState(lot.use_by ?? '');
  const step = !food ? 1 : food.unit === 'each' ? 1 : lot.amount >= 500 ? 100 : 50;
  const validDate = useBy === '' || /^\d{4}-\d{2}-\d{2}$/.test(useBy);
  const changed = amount !== lot.amount || useBy !== (lot.use_by ?? '');
  const finish = async (fn: Promise<boolean>) => {
    if (await fn) onDone();
  };
  return (
    <View style={styles.actions}>
      <View style={styles.buttons}>
        {food && !lot.opened_on ? <Button small kind="secondary" title="Opened it" onPress={() => finish(openPack(lot))} /> : null}
        {!food ? <Button small kind="secondary" title="Ate one" onPress={() => finish(updateLot(lot.id, { amount: Math.max(0, lot.amount - 1) }))} /> : null}
        <Button small kind="secondary" title="All gone" onPress={() => finish(updateLot(lot.id, { amount: 0 }))} />
      </View>
      <Stepper label="Amount left" value={amount} step={step} min={0} max={100000} onChange={setAmount} format={(n) => (food ? formatAmount(n, food) : String(n))} />
      <DateField label="Use by" value={useBy} onChange={setUseBy} />
      {changed ? <Button title="Save" disabled={!validDate} onPress={() => finish(updateLot(lot.id, { amount, use_by: useBy || null }))} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: space.md, paddingBottom: space.lg },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
