import { Stack, useGlobalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Loading } from '@/components/ui';
import { useFood } from '@/providers/food';
import { FoodPlanProvider } from '@/providers/food-plan';
import { usePalette } from '@/theme';

/** The weekly planner: use these up, pick dinners, lock in. Choices are shared between the three steps. */
export default function PlanLayout() {
  const p = usePalette();
  const { loading } = useFood();
  const { week } = useGlobalSearchParams<{ week?: string }>();
  // only the first step has the week in its address; a different week starts the planner afresh
  const [current, setCurrent] = useState(week);
  if (week && week !== current) setCurrent(week);
  if (loading) return <Loading />;
  return (
    <FoodPlanProvider key={current} week={current}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
    </FoodPlanProvider>
  );
}
