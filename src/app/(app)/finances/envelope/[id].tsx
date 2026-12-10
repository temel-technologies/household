import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ACCOUNT_KIND_LABEL } from '@/components/finance/parts';
import { Banner, Button, Card, ChipGroup, Field, FormRow, Icon, Loading, PageHeader, Screen, Text } from '@/components/ui';
import { toCents } from '@/lib/finance/statement';
import { CATEGORIES, categoryColor, NON_SPEND_CATEGORIES } from '@/lib/finance/categories';
import { backTo, closeTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/** Waits for the envelope to load before building the form, so a direct link or refresh doesn't start it empty. */
export default function EnvelopeEditorPage() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loading, envelopes } = useFinance();
  if (id !== 'new' && !envelopes.some((e) => e.id === id)) {
    return loading ? (
      <Loading />
    ) : (
      <Screen header={<PageHeader title="Envelope not found" back={{ label: 'Back', onPress: () => closeTo('/finances/envelopes') }} />}>
        <Text color={p.textMuted}>It may have been deleted.</Text>
      </Screen>
    );
  }
  return <EnvelopeEditor key={id} />;
}

/** Create or edit an envelope: name, purpose, monthly budget, the account(s) behind it and its categories. */
function EnvelopeEditor() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accounts, envelopes, envelopeLinks, fundRules, saveEnvelope, deleteEnvelope, envelopeById } = useFinance();
  const existing = envelopes.find((e) => e.id === id);
  const links = existing ? envelopeLinks.filter((l) => l.envelope_id === existing.id) : [];

  const [name, setName] = useState(existing?.name ?? '');
  const [purpose, setPurpose] = useState(existing?.purpose ?? '');
  const [budget, setBudget] = useState(existing?.monthly_budget_cents != null ? (existing.monthly_budget_cents / 100).toFixed(2) : '');
  const [accountIds, setAccountIds] = useState<string[]>(links.map((l) => l.account_id));
  const [primary, setPrimary] = useState<string>(links.find((l) => l.is_primary)?.account_id ?? links[0]?.account_id ?? '');
  // an envelope covers one category (a category can feed many envelopes); older envelopes may still have several
  const hadCategories = existing ? fundRules.filter((r) => r.rule_type === 'category' && r.envelope_id === existing.id).map((r) => r.pattern) : [];
  const [category, setCategory] = useState<string>(hadCategories[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bankAccounts = accounts.filter((a) => a.kind !== 'credit_card' && a.kind !== 'investment');
  const budgetCents = budget.trim() === '' ? null : toCents(budget);
  const valid = name.trim().length > 0 && (budget.trim() === '' || (budgetCents !== null && budgetCents >= 0));

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveEnvelope(
        { name, purpose: purpose || null, monthly_budget_cents: budgetCents, accountIds, primaryAccountId: primary || null, categories: category ? [category] : [] },
        existing?.id,
      );
      closeTo('/finances/envelopes');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={existing ? 'Edit envelope' : 'New envelope'}
          title={name.trim() || 'Untitled'}
          back={{ label: 'Back', onPress: () => closeTo('/finances/envelopes') }}
        />
      }>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Gas, Parking, Car insurance, Dates" autoFocus={!existing} />
      <Field label="What it's for (optional)" value={purpose} onChangeText={setPurpose} placeholder="e.g. Fuel for both cars" multiline />
      <Field
        label="Monthly budget (optional)"
        value={budget}
        onChangeText={setBudget}
        placeholder="e.g. 250"
        keyboardType="decimal-pad"
        hint="Used to show whether you’re over or under each month."
      />

      <Card>
        <FormRow
          label="Accounts behind this envelope"
          hint="Usually one. Pick more if the money lives in several accounts — e.g. an old and a new Dates account.">
          {bankAccounts.length ? (
            <MultiChips
              options={bankAccounts.map((a) => ({ value: a.id, label: `${a.name} · ${ACCOUNT_KIND_LABEL[a.kind]}` }))}
              values={accountIds}
              onToggle={(v) => {
                const next = toggle(accountIds, v);
                setAccountIds(next);
                if (!next.includes(primary)) setPrimary(next[0] ?? '');
              }}
            />
          ) : (
            <Text variant="caption" color={p.textMuted}>
              No bank accounts yet — that’s fine. The envelope works without one; link an account later to see which one pays for it.
            </Text>
          )}
        </FormRow>
        {accountIds.length > 1 ? (
          <FormRow label="Paid from today" hint="When a statement is split, this envelope’s share comes from here.">
            <ChipGroup
              value={primary}
              onChange={setPrimary}
              options={accountIds.map((aid) => ({ value: aid, label: accounts.find((a) => a.id === aid)?.name ?? '?' }))}
            />
          </FormRow>
        ) : null}
      </Card>

      <Card>
        <FormRow
          label="Category"
          hint="Spending in this category comes here — automatically if no other envelope has it, otherwise it's suggested in To sort (Dining for Dates and Shared dining). Putting a transaction in this envelope sets its category. Optional.">
          {hadCategories.length > 1 ? (
            <Banner
              tone="warn"
              title="Pick one category"
              body={`This envelope has ${hadCategories.join(', ')}. An envelope now covers one category — saving keeps the one you pick.`}
            />
          ) : null}
          <MultiChips
            options={CATEGORIES.filter((c) => !NON_SPEND_CATEGORIES.has(c)).map((c) => {
              const others = fundRules
                .filter((r) => r.rule_type === 'category' && r.pattern === c && r.envelope_id !== existing?.id)
                .map((r) => envelopeById(r.envelope_id)?.name ?? '?');
              return { value: c, label: others.length ? `${c} (also ${others.join(', ')})` : c, color: categoryColor(c) };
            })}
            values={category ? [category] : []}
            onToggle={(v) => setCategory(v === category ? '' : v)}
          />
        </FormRow>
        <Text variant="caption" color={p.textFaint}>
          To send one merchant somewhere specific (your work parking lot), tap one of its transactions, pick the envelope and turn on “Always put … in this envelope”.
        </Text>
      </Card>

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <Button title={existing ? 'Save envelope' : 'Create envelope'} onPress={save} disabled={!valid} loading={busy} />

      {existing ? (
        <Button
          kind="danger"
          title={confirmDelete ? 'Tap again: transactions go back to “no envelope”' : 'Delete envelope'}
          onPress={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            await deleteEnvelope(existing.id);
            backTo('/finances/envelopes');
          }}
        />
      ) : null}
    </Screen>
  );
}

function MultiChips({
  options,
  values,
  onToggle,
}: {
  options: { value: string; label: string; color?: string }[];
  values: string[];
  onToggle: (value: string) => void;
}) {
  const p = usePalette();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(o.value)}
            style={[styles.chip, { borderColor: on ? p.accent : p.border, backgroundColor: on ? p.accentSoft : p.surface }]}>
            {on ? (
              <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} color={p.accent} />
            ) : o.color ? (
              <View style={[styles.dot, { backgroundColor: o.color }]} />
            ) : null}
            <Text variant="caption" color={on ? p.accent : p.text} style={{ fontWeight: '600' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
