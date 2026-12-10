import { Stack } from 'expo-router';

import { FinanceProvider } from '@/providers/finance';
import { usePalette } from '@/theme';

/** Finances section: overview → account pages, sharing one data provider. */
export default function FinancesLayout() {
  const p = usePalette();
  return (
    <FinanceProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
    </FinanceProvider>
  );
}
