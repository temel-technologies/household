import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ACCOUNT_KIND_LABEL } from '@/components/finance/parts';
import { Banner, Button, Card, ChipGroup, Field, FormRow, PageHeader, Screen, Text, ToggleRow } from '@/components/ui';
import { backTo } from '@/lib/navigation';
import type { FinanceAccount } from '@/providers/finance';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { usePalette } from '@/theme';

const KINDS: FinanceAccount['kind'][] = ['chequing', 'savings', 'credit_card', 'investment', 'other'];

export default function AccountEditor() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me, members } = useHousehold();
  const { accounts, saveAccount, deleteAccount, canEdit } = useFinance();
  const existing = accounts.find((a) => a.id === id);
  const partner = members.find((m) => m.user_id !== me?.user_id);

  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<FinanceAccount['kind']>(existing?.kind ?? 'chequing');
  const [institution, setInstitution] = useState(existing?.institution ?? '');
  const [shared, setShared] = useState(existing ? existing.owner_id === null : true);
  const [visible, setVisible] = useState(existing?.visible_to_household ?? false);
  const [purpose, setPurpose] = useState(existing?.purpose ?? '');

  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (existing && !canEdit(existing)) {
    return (
      <Screen header={<PageHeader title={existing.name} back={{ label: 'Accounts', onPress: () => backTo('/finances/accounts') }} />}>
        <Text color={p.textMuted}>This is {partner?.display_name ?? 'your partner'}’s personal account, so only they can change it.</Text>
      </Screen>
    );
  }

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const newId = await saveAccount(
        {
          name,
          kind,
          institution: institution || null,
          owner_id: shared ? null : (me?.user_id ?? null),
          visible_to_household: shared ? true : visible,
          purpose: purpose || null,
        },
        existing?.id,
      );
      router.replace({ pathname: '/finances/[accountId]', params: { accountId: newId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={existing ? 'Edit account' : 'New account'}
          title={name.trim() || 'Untitled'}
          back={{ label: 'Accounts', onPress: () => backTo('/finances/accounts') }}
        />
      }>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Joint chequing, Jon's Visa, TFSA" autoFocus={!existing} />
      <FormRow
        label="Type"
        hint={
          kind === 'investment'
            ? 'For a TFSA, RRSP, FHSA or other investment account. Money moved in counts as a contribution; buying and selling inside it isn’t spending.'
            : 'Credit card statements are read with purchases as money out and payments as money in.'
        }>
        <ChipGroup value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: ACCOUNT_KIND_LABEL[k] }))} />
      </FormRow>
      <Field label="Bank (optional)" value={institution} onChangeText={setInstitution} placeholder="e.g. Wealthsimple, TD, RBC" />
      <Field
        label="What it's for (optional)"
        value={purpose}
        onChangeText={setPurpose}
        placeholder={
          kind === 'credit_card'
            ? 'e.g. Everyday spending, all bills go here'
            : kind === 'investment'
              ? 'e.g. TFSA, long-term savings'
              : 'e.g. Transportation: gas, parking, car insurance'
        }
        multiline
      />

      {kind !== 'credit_card' && kind !== 'investment' ? (
        <Text variant="caption" color={p.textMuted}>
          Envelopes (Gas, Parking, Insurance…) are set up on the Envelopes page, where you pick which accounts back each one. One account can back
          several envelopes, and an envelope can use more than one account (like an old and a new Dates account).
        </Text>
      ) : null}

      <Card>
        <FormRow label="Whose account is it?">
          <ChipGroup
            value={shared ? 'shared' : 'mine'}
            onChange={(v) => setShared(v === 'shared')}
            options={[
              { value: 'shared', label: 'Shared' },
              { value: 'mine', label: 'Just mine' },
            ]}
          />
        </FormRow>
        {shared ? (
          <Text variant="caption" color={p.textMuted}>
            Everyone in the household can see it and upload statements.
          </Text>
        ) : (
          <ToggleRow
            label={`Let ${partner?.display_name ?? 'your partner'} see it`}
            hint="Off: only you can see this account. On: they can see it, but only you can change it or upload to it."
            value={visible}
            onChange={setVisible}
          />
        )}
      </Card>

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <Button title={existing ? 'Save account' : 'Add account'} onPress={save} disabled={!name.trim()} loading={busy} />

      {existing ? (
        <Button
          kind="danger"
          title={confirmDelete ? 'Tap again: deletes the account and all its statements' : 'Delete account'}
          onPress={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            await deleteAccount(existing.id);
            backTo('/finances/accounts');
          }}
        />
      ) : null}
    </Screen>
  );
}
