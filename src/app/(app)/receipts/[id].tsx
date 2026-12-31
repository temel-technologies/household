import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { priceOf } from '@/components/receipts/parts';
import { ReceiptDetail } from '@/components/receipts/receipt-detail';
import { Loading, PageHeader, Screen } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { backTo } from '@/lib/navigation';
import { useReceipts } from '@/providers/receipts';

export default function ReceiptPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { receipts, loading } = useReceipts();
  const receipt = receipts.find((r) => r.id === id);
  if (loading) return <Loading />;
  if (!receipt) return <Redirect href="/receipts" />;
  const back = () => backTo('/receipts');
  return (
    <Screen
      key={id}
      header={<PageHeader eyebrow={receipt.receipt_date ? formatShort(receipt.receipt_date) : 'Needs a date'} title={priceOf(receipt)} back={{ label: 'Receipts', onPress: back }} />}>
      <ReceiptDetail receipt={receipt} onNext={(next) => router.setParams({ id: next })} onDeleted={back} />
    </Screen>
  );
}
