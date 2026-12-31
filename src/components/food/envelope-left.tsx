import { Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { budgetStatus, envelopeSpending } from '@/lib/finance/envelopes';
import { FinanceProvider, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { usePalette } from '@/theme';

/** What's left this month in the household's groceries envelope, if there is one with a budget. */
export function EnvelopeLeft() {
  return (
    <FinanceProvider>
      <Left />
    </FinanceProvider>
  );
}

function Left() {
  const p = usePalette();
  const { today } = useHousehold();
  const { envelopes, envelopeCtx, transactions, pendingTxns, loading } = useFinance();
  const envelope = envelopes.find((e) => /grocer/i.test(e.name) && e.monthly_budget_cents !== null);
  if (loading || !envelope) return null;
  const month = today.slice(0, 7);
  const spend = envelopeSpending([...transactions, ...pendingTxns].filter((t) => t.txn_date.startsWith(month)), envelopeCtx).get(envelope.id);
  const { left } = budgetStatus(spend?.cents ?? 0, envelope.monthly_budget_cents);
  if (left === null) return null;
  return (
    <Text variant="caption" color={left < 0 ? p.warn : p.textMuted}>
      {left < 0 ? `${formatMoney(-left)} over in your ${envelope.name} envelope this month` : `${formatMoney(left)} left in your ${envelope.name} envelope this month`}
    </Text>
  );
}
