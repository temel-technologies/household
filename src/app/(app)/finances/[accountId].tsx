import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CsvPicker } from '@/components/finance/file-picker';
import { ACCOUNT_KIND_LABEL, CategoryBars, OwnerBadge, TxnList } from '@/components/finance/parts';
import { Banner, Button, Card, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { categoryBreakdown, formatMoney, totals } from '@/lib/finance/analysis';
import { backTo } from '@/lib/navigation';
import { ImportPreview, useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

export default function AccountPage() {
  const p = usePalette();
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const { loading, accountById, statements, transactions, canEdit, previewImport, importStatement, deleteStatement } = useFinance();
  const account = accountById(accountId);

  const [statementId, setStatementId] = useState<string | 'all'>('all');
  const [category, setCategory] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!account) {
    return loading ? (
      <Loading />
    ) : (
      <Screen header={<PageHeader title="Account not found" back={{ label: 'Finances', onPress: () => backTo('/finances') }} />}>
        <Text color={p.textMuted}>It may have been deleted, or it’s a personal account you can’t see.</Text>
      </Screen>
    );
  }

  const editable = canEdit(account);
  const mine = statements.filter((s) => s.account_id === account.id);
  const selected = mine.find((s) => s.id === statementId);
  const txns = transactions.filter((t) => t.account_id === account.id && (statementId === 'all' || t.statement_id === statementId));
  const breakdown = categoryBreakdown(txns);
  const sums = totals(txns);
  const shown = category ? txns.filter((t) => t.category === category && t.kind !== 'transfer' && t.kind !== 'income') : txns;

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${ACCOUNT_KIND_LABEL[account.kind]}${account.institution ? ` · ${account.institution}` : ''}`}
          title={account.name}
          back={{ label: 'Finances', onPress: () => backTo('/finances') }}
          right={
            editable ? (
              <Button small kind="secondary" title="Edit" onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: account.id } })} />
            ) : undefined
          }
        />
      }>
      <View style={styles.row}>
        <OwnerBadge account={account} />
        {account.owner_id && !account.visible_to_household ? (
          <Text variant="caption" color={p.textMuted}>
            Only you can see this account
          </Text>
        ) : null}
      </View>

      {editable ? (
        <Card>
          <Text variant="label">Upload a statement</Text>
          <Text variant="caption" color={p.textMuted}>
            CSV export from your bank or card. Transactions already imported are skipped, so overlapping statements are fine.
          </Text>
          {preview ? (
            <View style={styles.preview}>
              <Text variant="label">
                {preview.filename} · {preview.parsed.format === 'bank' ? 'bank statement' : 'credit card statement'}
              </Text>
              <Text variant="caption" color={p.textMuted}>
                {formatShort(preview.parsed.period_start)} – {formatShort(preview.parsed.period_end)} · {preview.parsed.rows.length} transactions
                {preview.duplicates ? ` (${preview.duplicates} already imported)` : ''}
                {preview.parsed.skipped.length ? ` · ${preview.parsed.skipped.length} lines skipped` : ''}
              </Text>
              {preview.parsed.format === 'bank' && account.kind === 'credit_card' ? (
                <Banner tone="warn" title="This looks like a bank statement" body="This account is set up as a credit card. Check you picked the right file or account." />
              ) : null}
              {preview.parsed.format === 'credit_card' && account.kind !== 'credit_card' ? (
                <Banner tone="warn" title="This looks like a credit card statement" body="This account isn’t a credit card, so amounts may be read the wrong way round." />
              ) : null}
              <View style={styles.row}>
                <Button kind="ghost" title="Cancel" onPress={() => setPreview(null)} />
                <Button
                  title={
                    preview.parsed.rows.length - preview.duplicates > 0
                      ? `Import ${preview.parsed.rows.length - preview.duplicates} transactions`
                      : 'Nothing new to import'
                  }
                  disabled={preview.parsed.rows.length - preview.duplicates <= 0}
                  loading={busy}
                  onPress={async () => {
                    setBusy(true);
                    setImportError(null);
                    try {
                      const r = await importStatement(account, preview);
                      setResult(
                        r.added
                          ? `Imported ${r.added} transaction${r.added === 1 ? '' : 's'}${r.paired ? ` and matched ${r.paired} transfer${r.paired === 1 ? '' : 's'} between your accounts` : ''}.`
                          : 'Nothing new — every transaction in this file was already imported.',
                      );
                      setPreview(null);
                      setStatementId('all');
                    } catch (e) {
                      setImportError(e instanceof Error ? e.message : String(e));
                    }
                    setBusy(false);
                  }}
                />
              </View>
            </View>
          ) : (
            <CsvPicker
              label="Choose CSV file"
              onFile={(text, filename) => {
                setResult(null);
                setImportError(null);
                try {
                  setPreview(previewImport(account, text, filename));
                } catch (e) {
                  setImportError(e instanceof Error ? e.message : String(e));
                }
              }}
            />
          )}
          {importError ? <Banner tone="error" title="Couldn't import" body={importError} /> : null}
          {result ? <Banner title={result} /> : null}
        </Card>
      ) : null}

      {mine.length ? (
        <Section title="Statements" count={mine.length}>
          <View style={styles.chips}>
            <StatementChip label="All" active={statementId === 'all'} onPress={() => setStatementId('all')} />
            {mine.map((s) => (
              <StatementChip
                key={s.id}
                label={`${formatShort(s.period_start)} – ${formatShort(s.period_end)}`}
                active={statementId === s.id}
                onPress={() => {
                  setStatementId(s.id);
                  setCategory(null);
                  setConfirmDelete(false);
                }}
              />
            ))}
          </View>
        </Section>
      ) : null}

      {txns.length ? (
        <>
          <View style={styles.stats}>
            <Mini label="Spent" value={formatMoney(sums.spending)} />
            <Mini label="Money in" value={formatMoney(sums.income + sums.transfersIn)} color={p.done} />
            <Mini label="Transferred out" value={formatMoney(sums.transfersOut)} />
          </View>

          <Card>
            <Text variant="heading" color={p.textMuted}>
              {selected ? 'Statement breakdown' : 'Spending by category'}
            </Text>
            <CategoryBars rows={breakdown} selected={category} onSelect={setCategory} />
          </Card>

          <Section
            title={category ? `${category} transactions` : 'Transactions'}
            count={shown.length}
            action={category ? <Button small kind="ghost" title="Show all" onPress={() => setCategory(null)} /> : undefined}>
            <TxnList txns={shown} />
          </Section>

          {selected && editable ? (
            <Button
              kind="danger"
              title={confirmDelete ? 'Tap again: removes this statement’s transactions' : 'Delete this statement'}
              onPress={async () => {
                if (!confirmDelete) return setConfirmDelete(true);
                await deleteStatement(selected.id);
                setStatementId('all');
                setConfirmDelete(false);
              }}
            />
          ) : null}
        </>
      ) : (
        <Text variant="caption" color={p.textMuted}>
          No transactions yet{editable ? ' — upload a statement above.' : '.'}
        </Text>
      )}
    </Screen>
  );
}

function StatementChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? p.accent : p.border, backgroundColor: active ? p.accentSoft : p.surface }]}>
      <Text variant="caption" color={active ? p.accent : p.text} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.mini, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text variant="caption" color={p.textMuted}>
        {label}
      </Text>
      <Text variant="label" color={color} style={{ fontSize: 18 }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  preview: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  mini: { flex: 1, minWidth: 120, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 2 },
});
