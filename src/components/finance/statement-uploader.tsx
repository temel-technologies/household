import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CsvPicker } from '@/components/finance/file-picker';
import { Banner, Button, Card, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { matchAccount, parseStatementFilename } from '@/lib/finance/statement-name';
import { FinanceAccount, ImportPreview, useFinance } from '@/providers/finance';
import { space, usePalette } from '@/theme';

/**
 * Pick a CSV, preview it (period, count, how many are already imported), then import.
 * Rows already imported are skipped by the database, so re-uploading is always safe.
 */
export function StatementUploader({ account, onImported }: { account: FinanceAccount; onImported?: () => void }) {
  const p = usePalette();
  const { previewImport, importStatement, accounts } = useFinance();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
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
          {(() => {
            const info = parseStatementFilename(preview.filename);
            const owner = info ? matchAccount(info, accounts) : undefined;
            return owner && owner.id !== account.id ? (
              <Banner tone="warn" title={`This file looks like it's from ${owner.name}`} body="Its file name matches that account. Check you're uploading it to the right one." />
            ) : null;
          })()}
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
                  onImported?.();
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
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  preview: { gap: space.sm },
});
