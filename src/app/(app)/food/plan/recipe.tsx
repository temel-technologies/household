import { Redirect, useLocalSearchParams } from 'expo-router';

import { DinnerImage } from '@/components/food/parts';
import { Ingredients, Method, RecipeFacts } from '@/components/food/recipe';
import { Button, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatDayMonth, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { closeTo } from '@/lib/navigation';
import { useFoodPlan } from '@/providers/food-plan';
import { usePalette } from '@/theme';

/** A suggested dinner in full, to read before choosing it. */
export default function PlanRecipe() {
  const p = usePalette();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { preview, picks, nights, toggle } = useFoodPlan();
  const found = key ? preview(key) : null;
  if (!found) return <Redirect href="/food/plan" />;

  const { idea, uses, cents } = found;
  const pick = picks.find((x) => x.idea.key === idea.key);
  const full = !pick && picks.length >= nights.length;
  const back = () => closeTo('/food/plan/pick');
  return (
    <Screen
      header={
        <PageHeader
          eyebrow={pick ? `Picked for ${WEEKDAY_SHORT[weekday(pick.date)]} ${formatDayMonth(pick.date)}` : undefined}
          title={idea.title}
          back={{ label: 'Back', onPress: back }}
        />
      }>
      {idea.image ? <DinnerImage uri={idea.image} height={220} rounded /> : null}
      <RecipeFacts idea={idea} link={idea.sourceUrl} site={idea.sourceName} externalId={idea.externalId} />
      <Button
        kind={pick ? 'secondary' : 'primary'}
        disabled={full}
        title={pick ? 'Remove from the week' : full ? 'Every night has a dinner' : 'Add to the week'}
        onPress={() => {
          toggle(idea.key);
          back();
        }}
      />
      <Section
        title="Ingredients"
        action={
          <Text variant="caption" color={p.textMuted}>
            {cents ? `Adds ${formatMoney(cents)}` : ''}
          </Text>
        }>
        <Ingredients needs={idea.needs} uses={uses} />
      </Section>
      <Method steps={idea.steps} />
    </Screen>
  );
}
