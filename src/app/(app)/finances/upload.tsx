import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ACCOUNT_KIND_LABEL } from '@/components/finance/parts';
import { StatementUploader } from '@/components/finance/statement-uploader';
import { Button, ChipGroup, Empty, FormRow, Loading, PageHeader, Screen, Text } from '@/components/ui';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { usePalette } from '@/theme';

/** Quick upload from the floating +: pick the account, then the CSV. */
export default function UploadStatement() {
  const p = usePalette();
  const { account: preset } = useLocalSearchParams<{ account?: string }>();
  const { loading, accounts, canEdit } = useFinance();
  const editable = accounts.filter(canEdit);
  const [picked, setPicked] = useState<string | null>(null);
  const accountId = picked ?? (preset && editable.some((a) => a.id === preset) ? preset : editable[0]?.id);
  const account = editable.find((a) => a.id === accountId);

  if (loading && !accounts.length) return <Loading />;

  return (
    <Screen header={<PageHeader eyebrow="Finances" title="Upload statement" back={{ label: 'Finances', onPress: () => backTo('/finances') }} />}>
      {editable.length === 0 ? (
        <>
          <Empty title="Add an account first" body="Statements belong to an account, like your joint chequing or a credit card." />
          <Button title="Add an account" onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } })} />
        </>
      ) : (
        <>
          <FormRow label="Which account is this statement for?">
            <ChipGroup
              value={accountId ?? ''}
              onChange={setPicked}
              options={editable.map((a) => ({ value: a.id, label: `${a.name} · ${ACCOUNT_KIND_LABEL[a.kind]}` }))}
            />
          </FormRow>
          <Button
            small
            kind="ghost"
            title="+ New account"
            onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } })}
            style={{ alignSelf: 'flex-start' }}
          />
          {account ? (
            <>
              <StatementUploader key={account.id} account={account} />
              <Button
                kind="secondary"
                title={`View ${account.name}`}
                onPress={() => router.push({ pathname: '/finances/[accountId]', params: { accountId: account.id } })}
              />
            </>
          ) : null}
          <Text variant="caption" color={p.textFaint}>
            Already-imported transactions are skipped, so uploading the same or an overlapping statement again is safe.
          </Text>
        </>
      )}
    </Screen>
  );
}
