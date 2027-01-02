import { useMemo, useState } from 'react';

import { listCard, Row, Stepper } from '@/components/food/parts';
import { Banner, Button, Card, Field, PageHeader, Screen, Section, Text } from '@/components/ui';
import { foodFinder, matchIngredient, parseIngredients } from '@/lib/food/match';
import { formatAmount } from '@/lib/food/plan';
import { closeTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useFoodPlan } from '@/providers/food-plan';
import { usePalette } from '@/theme';

/** Type a dinner in. Only the name is needed; ingredients are what put things on the grocery list. */
export default function NewRecipe() {
  const p = usePalette();
  const { foods, error, clearError, addRecipe } = useFood();
  const { eaters, pickNew } = useFoodPlan();
  const [title, setTitle] = useState('');
  const [servings, setServings] = useState(eaters);
  const [ingredients, setIngredients] = useState('');
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);

  const lines = useMemo(() => {
    const find = foodFinder(foods);
    return parseIngredients(ingredients).map((raw) => matchIngredient(raw, find));
  }, [ingredients, foods]);

  const save = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    const id = await addRecipe({ title, servings, ingredients, method });
    if (id) {
      pickNew(id);
      closeTo('/food/plan');
    } else setBusy(false);
  };

  return (
    <Screen header={<PageHeader title="Type in a dinner" back={{ label: 'Back', onPress: () => closeTo('/food/plan') }} />}>
      {error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null}
      <Field label="Dinner" accessibilityLabel="Dinner" value={title} onChangeText={setTitle} maxLength={200} placeholder="Chicken tacos" autoCapitalize="sentences" />
      <Field
        label="Ingredients, one per line"
        accessibilityLabel="Ingredients, one per line"
        value={ingredients}
        onChangeText={setIngredients}
        multiline
        maxLength={5000}
        placeholder={'500g chicken breast\n1 can black beans\n8 tortillas'}
        style={{ minHeight: 140 }}
      />
      {lines.length ? (
        <Section title="How that was read">
          <Card style={listCard}>
            {lines.map((l, i) => (
              <Row key={i} first={!i} title={l.spec.name} detail={l.spec.staple ? 'Always in the house' : formatAmount(l.amount, l.spec)} />
            ))}
          </Card>
        </Section>
      ) : (
        <Text variant="caption" color={p.textMuted}>
          Without ingredients the dinner is still planned, but nothing goes on the grocery list.
        </Text>
      )}
      <Card>
        <Stepper label="Recipe makes" value={servings} max={50} onChange={setServings} />
      </Card>
      <Field label="Method (optional), one step per line" accessibilityLabel="Method, one step per line" value={method} onChangeText={setMethod} multiline maxLength={10000} />
      <Button title="Add to the week" disabled={!title.trim()} loading={busy} onPress={save} />
    </Screen>
  );
}
