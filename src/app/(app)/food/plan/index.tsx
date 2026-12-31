import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EnvelopeLeft } from '@/components/food/envelope-left';
import { DatePill, listCard, Row, Stepper, Tick } from '@/components/food/parts';
import { Button, Card, Empty, PageHeader, Screen, Section, Text } from '@/components/ui';
import { addDays, formatDayMonth, startOfWeek } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { formatAmount } from '@/lib/food/plan';
import { backTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useFoodPlan } from '@/providers/food-plan';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

export default function UseUp() {
  const p = usePalette();
  const { today } = useHousehold();
  const { budget, setBudget } = useFood();
  const { monday, nights, expiring, tooSoon, isUsing, toggleUsing, search } = useFoodPlan();
  const suggest = () => {
    // runs while the next page is already showing saved and built-in dinners
    search(false);
    router.push('/food/plan/pick');
  };
  return (
    <Screen header={<PageHeader eyebrow={`${formatDayMonth(monday)} to ${formatDayMonth(addDays(monday, 6))}`} title="Use these up first" back={{ label: 'Food', onPress: () => backTo('/food') }} />}>
      {expiring.length ? (
        <Section title="Going off that week">
          <Card style={listCard}>
            {expiring.map(({ food, lots, useBy }, i) => (
              <Row
                key={food.id}
                first={!i}
                role="checkbox"
                checked={isUsing(food.id)}
                onPress={() => toggleUsing(food.id)}
                lead={<Tick on={isUsing(food.id)} />}
                title={food.name}
                detail={formatAmount(lots.reduce((t, l) => t + l.amount, 0), food)}
                trail={<DatePill date={useBy} today={today} />}
              />
            ))}
          </Card>
          <Text variant="caption" color={p.textMuted}>
            Dinners that use the ticked ones come first.
          </Text>
        </Section>
      ) : (
        <Empty title="Nothing needs using up" body="Suggestions will go by budget instead." />
      )}
      {tooSoon.length ? (
        <Section title="Won't last until then">
          <Card style={listCard}>
            {tooSoon.map(({ food, lots, useBy }, i) => (
              <Row
                key={food.id}
                first={!i}
                title={food.name}
                detail={formatAmount(lots.reduce((t, l) => t + l.amount, 0), food)}
                trail={<DatePill date={useBy} today={today} />}
              />
            ))}
          </Card>
          {monday > startOfWeek(today) ? (
            <Button kind="secondary" title="Find a dinner for these this week" onPress={() => router.replace({ pathname: '/food/plan', params: { week: startOfWeek(today) } })} />
          ) : null}
        </Section>
      ) : null}
      <Section title="Budget">
        <Card>
          <Stepper label="Groceries for the week" value={budget} step={500} min={500} max={100000} onChange={setBudget} format={(c) => formatMoney(c).replace(/\.00$/, '')} />
          <EnvelopeLeft />
        </Card>
      </Section>
      <View style={styles.foot}>
        {nights.length ? <Button title="Suggest dinners" onPress={suggest} /> : <Empty title="Every night already has a dinner" body="Open one from the Food page to change it." />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ foot: { gap: space.sm } });
