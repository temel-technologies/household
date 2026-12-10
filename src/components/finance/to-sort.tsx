import { router } from 'expo-router';

import { Banner, Button } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { isOpen } from '@/lib/finance/pending';
import { useFinance } from '@/providers/finance';

/** "3 purchases to sort" — purchases saved with Do later that still have no envelope. */
export function ToSortBanner() {
  const { pending, splitsFor } = useFinance();
  const toSort = pending.filter((x) => isOpen(x) && !x.envelope_id && !splitsFor(`pending:${x.id}`));
  if (!toSort.length) return null;
  const total = toSort.reduce((s, x) => s + x.amount_cents, 0);
  return (
    <Banner
      tone="warn"
      title={`${toSort.length} purchase${toSort.length === 1 ? '' : 's'} to sort`}
      body={`${formatMoney(total)} logged with “Do later” — pick an envelope so the totals are right.`}
      action={<Button small title="Sort" onPress={() => router.push({ pathname: '/finances/log', params: { pending: toSort[0].id } })} />}
    />
  );
}
