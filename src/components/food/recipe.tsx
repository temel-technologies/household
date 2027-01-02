import { Linking, StyleSheet, View } from 'react-native';

import { ideaFacts, listCard, Row } from '@/components/food/parts';
import { Card, Section, Text } from '@/components/ui';
import { formatAmount, FoodUse } from '@/lib/food/plan';
import { photoCredit } from '@/lib/food/starters';
import type { Idea, Need } from '@/lib/food/types';
import { space, usePalette } from '@/theme';

/** Calories, time and portions, where the recipe is from, and who took the picture. */
export function RecipeFacts({ idea, link, site, externalId }: { idea?: Idea; link: string | null; site: string | null; externalId: string | null }) {
  const p = usePalette();
  const credit = photoCredit(externalId);
  if (!idea && !link && !credit) return null;
  return (
    <View style={styles.facts}>
      {idea ? <Text color={p.textMuted}>{[ideaFacts(idea), `makes ${idea.servings}`].filter(Boolean).join(' · ')}</Text> : null}
      {link ? (
        <Text color={p.accent} accessibilityRole="link" onPress={() => Linking.openURL(link)}>
          Recipe from {site ?? 'the website'}
        </Text>
      ) : null}
      {credit ? (
        <Text variant="caption" color={p.textFaint} accessibilityRole="link" onPress={() => Linking.openURL(credit.page)}>
          Photo: {credit.by}, {credit.licence}
        </Text>
      ) : null}
    </View>
  );
}

/** Every ingredient, and whether it's in the pantry or has to be bought. */
export function Ingredients({ needs, uses }: { needs: Need[]; uses?: FoodUse[] }) {
  return (
    <Card style={listCard}>
      {needs.map((n, i) => {
        const u = uses?.find((x) => x.food.id === n.food_id);
        return (
          <Row
            key={`${n.food_id}${i}`}
            first={!i}
            title={n.text || 'Ingredient'}
            detail={!u ? undefined : u.bought > 0 ? `${u.have > 0 ? `${formatAmount(u.have, u.food)} in the pantry, ` : ''}${formatAmount(u.bought, u.food)} to buy` : 'In the pantry'}
          />
        );
      })}
    </Card>
  );
}

export function Method({ steps }: { steps: string[] }) {
  const p = usePalette();
  if (!steps.length) return null;
  return (
    <Section title="Method">
      <Card>
        {steps.map((s, i) => (
          <View key={i} style={styles.step}>
            <Text variant="label" color={p.accent}>
              {i + 1}
            </Text>
            <Text style={styles.flex}>{s}</Text>
          </View>
        ))}
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  facts: { gap: 4 },
  step: { flexDirection: 'row', gap: space.md },
});
