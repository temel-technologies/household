import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { EnvelopeSearch, matchesEnvelope } from '@/components/finance/envelope-row';
import { Button, Card, Icon, Segmented, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { SplitPart } from '@/lib/finance/envelopes';
import { centsFromPercents, evenPercents, evenSplit } from '@/lib/finance/split';
import { useFinance } from '@/providers/finance';
import { fonts, radius, space, usePalette } from '@/theme';

/** How many envelopes to list before searching. */
const SHOW = 12;

/**
 * Pick envelopes and share an amount between them by dollars or percent. Envelopes already chosen
 * and `preselect` ones are listed first; with many envelopes, search finds the rest.
 */
export function SplitPanel({
  totalCents,
  busy,
  preselect = [],
  onCancel,
  onSave,
}: {
  totalCents: number;
  busy: boolean;
  preselect?: string[];
  onCancel: () => void;
  onSave: (split: SplitPart[]) => void;
}) {
  const p = usePalette();
  const { envelopes } = useFinance();
  const [by, setBy] = useState<'amount' | 'percent'>('percent');
  const [chosen, setChosen] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  const evenValues = (ids: string[], mode: 'amount' | 'percent') => {
    const shares = mode === 'amount' ? evenSplit(totalCents, ids.length).map((c) => (c / 100).toFixed(2)) : evenPercents(ids.length).map(String);
    return Object.fromEntries(ids.map((id, i) => [id, shares[i]]));
  };
  // choosing envelopes resets to an even split between them
  const choose = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setChosen(next);
    setValues(evenValues(next, by));
  };

  const nums = chosen.map((id) => Number((values[id] ?? '').replace(/[^\d.]/g, '')) || 0);
  const parts: SplitPart[] =
    by === 'amount'
      ? chosen.map((id, i) => ({ envelopeId: id, cents: Math.round(nums[i] * 100) }))
      : centsFromPercents(totalCents, nums).map((c, i) => ({ envelopeId: chosen[i], cents: c }));
  const remaining =
    by === 'amount' ? totalCents - parts.reduce((s, x) => s + x.cents, 0) : Math.round((100 - nums.reduce((s, x) => s + x, 0)) * 100) / 100;
  const valid = chosen.length >= 2 && remaining === 0 && parts.every((x) => x.cents > 0);

  const rank = (id: string) => (chosen.includes(id) ? 0 : preselect.includes(id) ? 1 : 2);
  const listed = [...envelopes]
    .filter((e) => chosen.includes(e.id) || matchesEnvelope(e, query))
    .sort((a, b) => rank(a.id) - rank(b.id));
  const shown = query ? listed : listed.slice(0, Math.max(SHOW, chosen.length));

  return (
    <Card>
      <View style={styles.row}>
        <Text variant="label" style={styles.flex}>
          Split {formatMoney(totalCents)}
        </Text>
        <View style={{ width: 120 }}>
          <Segmented
            value={by}
            onChange={(m) => {
              setBy(m);
              setValues(evenValues(chosen, m));
            }}
            options={[
              { value: 'percent', label: '%' },
              { value: 'amount', label: '$' },
            ]}
          />
        </View>
      </View>
      {envelopes.length > SHOW ? <EnvelopeSearch value={query} onChange={setQuery} /> : null}
      {shown.map((e) => {
        const on = chosen.includes(e.id);
        return (
          <View key={e.id} style={[styles.splitRow, { borderColor: on ? p.accent : p.border, backgroundColor: on ? p.accentSoft : p.surface }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Split into ${e.name}`}
              onPress={() => choose(e.id)}
              style={styles.splitName}>
              <View style={[styles.box, { borderColor: on ? p.accent : p.textFaint }, on && { backgroundColor: p.accent }]}>
                {on ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} color={p.onAccent} /> : null}
              </View>
              <Text variant="label" numberOfLines={1} style={styles.flex}>
                {e.name}
              </Text>
            </Pressable>
            {on ? (
              <View style={[styles.valueBox, { borderColor: p.border, backgroundColor: p.bg }]}>
                {by === 'amount' ? <Text color={p.textMuted}>$</Text> : null}
                <TextInput
                  accessibilityLabel={`${e.name} share`}
                  value={values[e.id] ?? ''}
                  onChangeText={(v) => setValues({ ...values, [e.id]: v })}
                  keyboardType="decimal-pad"
                  style={[styles.valueInput, { color: p.text }]}
                />
                {by === 'percent' ? <Text color={p.textMuted}>%</Text> : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {!query && listed.length > shown.length ? (
        <Text variant="caption" color={p.textMuted}>
          {listed.length - shown.length} more — search to find them.
        </Text>
      ) : null}
      <Text variant="label" color={remaining === 0 && chosen.length >= 2 ? p.done : p.warn}>
        {chosen.length < 2
          ? 'Pick at least two envelopes'
          : remaining === 0
            ? by === 'percent'
              ? parts.map((x) => formatMoney(x.cents)).join(' + ')
              : 'All assigned'
            : by === 'amount'
              ? remaining > 0
                ? `${formatMoney(remaining)} left to assign`
                : `${formatMoney(-remaining)} too much`
              : remaining > 0
                ? `${remaining}% left to assign`
                : `${-remaining}% too much`}
      </Text>
      <View style={styles.row}>
        <Button kind="ghost" title="Back" onPress={onCancel} />
        <Button title="Save split" style={styles.flex} disabled={!valid} loading={busy} onPress={() => onSave(parts)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  splitName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  valueBox: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, width: 110 },
  valueInput: { flex: 1, paddingVertical: 8, fontSize: 16, fontFamily: fonts.body, minWidth: 0 },
});
