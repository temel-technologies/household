import { router, Stack, usePathname } from 'expo-router';
import { View } from 'react-native';

import { Fab } from '@/components/ui';
import { FinanceProvider } from '@/providers/finance';
import { usePalette } from '@/theme';

/** Finances section: overview → account pages, sharing one data provider, with a + to upload a statement. */
export default function FinancesLayout() {
  const p = usePalette();
  const pathname = usePathname();
  // on an account page, upload straight into that account
  const accountId = /^\/finances\/(?!upload$|log$|apple-pay$|envelopes$|envelope\/|edit\/)([^/]+)$/.exec(pathname)?.[1];
  const showFab = pathname === '/finances' || !!accountId;

  return (
    <FinanceProvider>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
        {showFab ? (
          <Fab
            label="Upload statement"
            onPress={() => router.push({ pathname: '/finances/upload', params: accountId ? { account: accountId } : {} })}
          />
        ) : null}
      </View>
    </FinanceProvider>
  );
}
