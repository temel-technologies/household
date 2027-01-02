import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { DinnerImage, listCard, Row } from '@/components/food/parts';
import { Button, Card, Text } from '@/components/ui';
import { WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { leftoverPortions } from '@/lib/food/plan';
import { useFoodPlan } from '@/providers/food-plan';
import { usePalette } from '@/theme';

/** The dinners picked so far, by night. */
export function PickedDinners() {
  const p = usePalette();
  const { picks, eaters, toggle } = useFoodPlan();
  return (
    <Card style={listCard}>
      {picks.map(({ idea, date }, i) => {
        const lunches = leftoverPortions(idea.servings, eaters);
        return (
          <Row
            key={idea.key}
            first={!i}
            lead={
              <>
                <Text variant="caption" color={p.textMuted} style={styles.day}>
                  {WEEKDAY_SHORT[weekday(date)]}
                </Text>
                <DinnerImage uri={idea.image} height={40} width={40} rounded />
              </>
            }
            title={idea.title}
            label={`Open ${idea.title}`}
            onPress={() => router.push({ pathname: '/food/plan/recipe', params: { key: idea.key } })}
            detail={lunches ? `${lunches} ${lunches === 1 ? 'portion' : 'portions'} left for lunches` : undefined}
            trail={<Button small kind="ghost" title="Remove" accessibilityLabel={`Remove ${idea.title}`} onPress={() => toggle(idea.key)} />}
          />
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({ day: { width: 30, fontWeight: '600' } });
