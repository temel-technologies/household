import { router, Stack, usePathname } from 'expo-router';
import { View } from 'react-native';

import { FabAction, FabMenu } from '@/components/ui';
import { FinanceProvider, useFinance } from '@/providers/finance';
import { usePalette } from '@/theme';

/** Finances section: overview → account pages, sharing one data provider, with a + for the common actions. */
export default function FinancesLayout() {
  const p = usePalette();
  return (
    <FinanceProvider>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
        <FinanceFab />
      </View>
    </FinanceProvider>
  );
}

function FinanceFab() {
  const pathname = usePathname();
  const { accounts, envelopes } = useFinance();
  // on an account page, upload straight into that account
  const accountId = /^\/finances\/(?!upload$|log$|apple-pay$|accounts$|sort$|transactions$|income$|income\/|envelopes$|envelope\/|edit\/)([^/]+)$/.exec(pathname)?.[1];
  if (pathname !== '/finances' && pathname !== '/finances/envelopes' && pathname !== '/finances/accounts' && !accountId) return null;

  const upload: FabAction = {
    label: 'Upload statement',
    icon: { ios: 'square.and.arrow.up', android: 'upload', web: 'upload' },
    onPress: () => router.push({ pathname: '/finances/upload', params: accountId ? { account: accountId } : {} }),
  };
  const newEnvelope: FabAction = {
    label: 'New envelope',
    icon: { ios: 'envelope', android: 'mail', web: 'mail' },
    onPress: () => router.push({ pathname: '/finances/envelope/[id]', params: { id: 'new' } }),
  };
  const logPurchase: FabAction = {
    label: 'Log purchase',
    icon: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' },
    onPress: () => router.push('/finances/log'),
  };
  const addIncome: FabAction = {
    label: 'Expected income',
    icon: { ios: 'dollarsign.circle', android: 'payments', web: 'payments' },
    onPress: () => router.push({ pathname: '/finances/income/[id]', params: { id: 'new' } }),
  };
  const addAccount: FabAction = {
    label: 'Add account',
    icon: { ios: 'building.columns', android: 'account_balance', web: 'account_balance' },
    onPress: () => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } }),
  };

  // the last item sits right above the +, so it's the one closest to the thumb
  const actions = accountId
    ? [newEnvelope, addAccount, ...(envelopes.length ? [logPurchase] : []), upload]
    : [addAccount, addIncome, ...(accounts.length ? [upload] : []), ...(envelopes.length ? [logPurchase] : []), newEnvelope];

  return <FabMenu label="Add to finances" actions={actions} />;
}
