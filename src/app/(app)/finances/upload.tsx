import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CsvPicker } from '@/components/finance/file-picker';
import { ACCOUNT_KIND_LABEL } from '@/components/finance/parts';
import { Banner, Button, Card, ChipGroup, Field, Loading, PageHeader, Screen, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { normalizeName, matchAccount, parseStatementFilename, StatementFileInfo } from '@/lib/finance/statement-name';
import { AccountKind, parseStatement } from '@/lib/finance/statement';
import { backTo } from '@/lib/navigation';
import { FinanceAccount, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const KINDS: AccountKind[] = ['chequing', 'savings', 'credit_card', 'investment', 'other'];
const NEW = '__new';

type Item = {
  key: string;
  filename: string;
  text: string;
  info: StatementFileInfo | null;
  /** an account id, or NEW to create one */
  target: string;
  newName: string;
  newKind: AccountKind;
  matchedBy: 'number' | 'name' | null;
  status: 'ready' | 'importing' | 'done' | 'error';
  message?: string;
};

/**
 * Upload statements: pick one CSV or several. Each file's name says which account it's from
 * ("❤️ Dates-monthly-statement-transactions-WK73XL931CAD-2026-10-01.csv"), so it's matched to
 * an account by number or name — or a new account is set up with that name — then Import all.
 */
export default function UploadStatements() {
  const p = usePalette();
  const { account: preset } = useLocalSearchParams<{ account?: string }>();
  const { me } = useHousehold();
  const { loading, accounts, canEdit, previewImport, importStatement, saveAccount } = useFinance();
  const editable = accounts.filter(canEdit);
  const [items, setItems] = useState<Item[]>([]);
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);

  if (loading && !accounts.length) return <Loading />;

  const addFiles = (files: { text: string; filename: string }[]) => {
    const added = files.map((f, i): Item => {
      const info = parseStatementFilename(f.filename);
      const match = info ? matchAccount(info, editable) : undefined;
      const fallback = !info && preset && editable.some((a) => a.id === preset) ? preset : undefined;
      let format: 'bank' | 'credit_card' | null = null;
      try {
        format = parseStatement(f.text, info?.kind ?? undefined).format;
      } catch {
        format = null;
      }
      return {
        key: `${Date.now()}:${i}:${f.filename}`,
        filename: f.filename,
        text: f.text,
        info,
        target: match?.id ?? fallback ?? (info ? NEW : (editable[0]?.id ?? NEW)),
        newName: info?.name ?? f.filename.replace(/\.csv$/i, ''),
        newKind: info?.kind ?? (format === 'credit_card' ? 'credit_card' : 'chequing'),
        matchedBy: match ? (info?.ref && match.statement_ref?.toUpperCase() === info.ref ? 'number' : 'name') : null,
        status: 'ready',
      };
    });
    setItems((prev) => [...prev.filter((x) => x.status !== 'done'), ...added]);
  };

  const update = (key: string, patch: Partial<Item>) => setItems((prev) => prev.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const importAll = async () => {
    setBusy(true);
    // files for the same new account (three months of "Dates") create it once
    const created = new Map<string, FinanceAccount>();
    for (const item of items) {
      if (item.status === 'done') continue;
      update(item.key, { status: 'importing', message: undefined });
      try {
        let account = editable.find((a) => a.id === item.target);
        if (!account) {
          const nameKey = normalizeName(item.newName);
          account = created.get(nameKey);
          if (!account) {
            const id = await saveAccount({
              name: item.newName.trim(),
              kind: item.newKind,
              institution: null,
              owner_id: shared ? null : (me?.user_id ?? null),
              visible_to_household: shared,
              purpose: null,
            });
            account = {
              id,
              name: item.newName.trim(),
              kind: item.newKind,
              statement_ref: null,
              currency: item.info?.currency ?? 'CAD',
            } as FinanceAccount;
            created.set(nameKey, account);
          }
        }
        const preview = previewImport(account, item.text, item.filename);
        const r = await importStatement(account, preview);
        // once the first file has set its number, the rest of this account's files mustn't try again
        if (!account.statement_ref && item.info?.ref) account = { ...account, statement_ref: item.info.ref };
        if (created.has(normalizeName(item.newName))) created.set(normalizeName(item.newName), account);
        update(item.key, {
          status: 'done',
          target: account.id,
          message: r.added
            ? `Imported ${r.added} into ${account.name}${r.paired ? ` · matched ${r.paired} transfer${r.paired === 1 ? '' : 's'}` : ''}`
            : `Nothing new for ${account.name} — already imported`,
        });
      } catch (e) {
        update(item.key, { status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
  };

  const pending = items.filter((x) => x.status !== 'done');
  const newAccounts = new Set(pending.filter((x) => x.target === NEW).map((x) => normalizeName(x.newName)));

  return (
    <Screen header={<PageHeader eyebrow="Finances" title="Upload statements" back={{ label: 'Finances', onPress: () => backTo('/finances') }} />}>
      <Text color={p.textMuted}>
        Pick one CSV or several. Each file is matched to its account from the file name — new accounts are set up for you. Transactions already
        imported are skipped.
      </Text>
      <CsvPicker label={items.length ? 'Add more files' : 'Choose CSV files'} kind={items.length ? 'secondary' : 'primary'} onFiles={addFiles} />

      {items.map((item) => (
        <FileCard
          key={item.key}
          item={item}
          accounts={editable}
          onChange={(patch) => update(item.key, patch)}
          onRemove={() => setItems((prev) => prev.filter((x) => x.key !== item.key))}
        />
      ))}

      {pending.length ? (
        <>
          {newAccounts.size ? (
            <Card>
              <Text variant="label">
                {newAccounts.size} new account{newAccounts.size === 1 ? '' : 's'} will be set up
              </Text>
              <ChipGroup
                value={shared ? 'shared' : 'mine'}
                onChange={(v) => setShared(v === 'shared')}
                options={[
                  { value: 'shared', label: 'Shared with the household' },
                  { value: 'mine', label: 'Just mine' },
                ]}
              />
            </Card>
          ) : null}
          <Button
            title={`Import ${pending.length} file${pending.length === 1 ? '' : 's'}`}
            loading={busy}
            disabled={pending.some((x) => x.target === NEW && !x.newName.trim())}
            onPress={importAll}
          />
        </>
      ) : items.length ? (
        <Button kind="secondary" title="Done" onPress={() => backTo('/finances')} />
      ) : null}
    </Screen>
  );
}

function FileCard({
  item,
  accounts,
  onChange,
  onRemove,
}: {
  item: Item;
  accounts: FinanceAccount[];
  onChange: (patch: Partial<Item>) => void;
  onRemove: () => void;
}) {
  const p = usePalette();
  const { previewImport } = useFinance();
  const account = accounts.find((a) => a.id === item.target);
  let summary = '';
  let error: string | null = null;
  try {
    const pv = previewImport(account ?? ({ id: NEW, kind: item.newKind } as FinanceAccount), item.text, item.filename);
    const fresh = pv.parsed.rows.length - pv.duplicates;
    summary = `${formatShort(pv.parsed.period_start)} – ${formatShort(pv.parsed.period_end)} · ${pv.parsed.rows.length} transactions${
      pv.duplicates ? ` (${fresh} new)` : ''
    }`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  if (item.status === 'done') {
    return <Banner title={item.message ?? 'Imported'} body={item.filename} />;
  }

  return (
    <View style={[styles.file, { backgroundColor: p.surface, borderColor: item.status === 'error' || error ? p.danger : p.border }]}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {account ? account.name : item.newName || 'New account'}
          </Text>
          <Text variant="caption" color={p.textMuted} numberOfLines={1}>
            {item.filename}
          </Text>
        </View>
        {item.status !== 'importing' ? <Button small kind="ghost" title="Remove" onPress={onRemove} /> : null}
      </View>

      {error ? (
        <Text variant="caption" color={p.danger}>
          {error}
        </Text>
      ) : (
        <Text variant="caption" color={p.textMuted}>
          {summary}
          {account
            ? item.matchedBy === 'number'
              ? ' · matched by account number'
              : item.matchedBy === 'name'
                ? ' · matched by name'
                : ''
            : ' · new account'}
        </Text>
      )}

      <ChipGroup
        value={item.target}
        onChange={(target) => onChange({ target, matchedBy: null })}
        options={[...accounts.map((a) => ({ value: a.id, label: a.name })), { value: NEW, label: '+ New account' }]}
      />

      {item.target === NEW ? (
        <View style={[styles.newBox, { borderColor: p.border }]}>
          <Field label="Account name" value={item.newName} onChangeText={(newName) => onChange({ newName })} />
          <ChipGroup value={item.newKind} onChange={(newKind) => onChange({ newKind })} options={KINDS.map((k) => ({ value: k, label: ACCOUNT_KIND_LABEL[k] }))} />
        </View>
      ) : null}

      {item.status === 'importing' ? (
        <Text variant="caption" color={p.textMuted}>
          Importing…
        </Text>
      ) : null}
      {item.status === 'error' && item.message ? (
        <Text variant="caption" color={p.danger}>
          {item.message}
        </Text>
      ) : null}
      {account ? (
        <Button
          small
          kind="ghost"
          title={`View ${account.name}`}
          onPress={() => router.push({ pathname: '/finances/[accountId]', params: { accountId: account.id } })}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  file: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  newBox: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: space.sm },
});
