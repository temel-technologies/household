import { router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { budgetStatus, Envelope, EnvelopeSpend } from '@/lib/finance/envelopes';
import { fonts, Palette, radius, space, usePalette } from '@/theme';

/** Colour for how much of its budget an envelope has left: green from half up, yellow under half, orange under 10%, red when over. */
export function budgetColor(p: Palette, spent: number, budget: number | null) {
  const s = budgetStatus(spent, budget);
  if (s.budget === null) return p.accent;
  if (s.over) return p.danger;
  const left = 1 - s.ratio;
  return left < 0.1 ? p.warn : left < 0.5 ? p.caution : p.done;
}

/** Spending against a budget: big "left" figure and a bar. Shared by the row and the envelope page. */
export function EnvelopeMeter({ spent, budget, large = false }: { spent: number; budget: number | null; large?: boolean }) {
  const p = usePalette();
  const status = budgetStatus(spent, budget);
  const color = budgetColor(p, spent, budget);
  return (
    <View style={styles.meter}>
      <View style={styles.figures}>
        <Text variant="title" color={status.budget === null ? p.text : color} style={!large && { fontSize: 20 }}>
          {status.budget === null ? formatMoney(status.spent) : status.over ? formatMoney(-(status.left ?? 0)) : formatMoney(status.left ?? 0)}
          <Text variant="caption" color={status.budget === null ? p.textMuted : color} style={{ fontWeight: '700' }}>
            {status.budget === null ? ' spent' : status.over ? ' over' : ' left'}
          </Text>
        </Text>
        <Text variant="caption" color={p.textMuted}>
          {status.budget === null ? 'no budget set' : `${formatMoney(status.spent)} of ${formatMoney(status.budget)}`}
        </Text>
      </View>
      {status.budget !== null ? (
        // the bar is what's left: full at the start of the month, shrinking as money is spent; empty and red-tinted when over
        <View style={[styles.track, large && styles.trackLarge, { backgroundColor: status.over ? `${p.danger}33` : p.surfaceAlt }]}>
          <View style={[styles.fill, large && styles.trackLarge, { width: `${Math.max(0, 1 - status.ratio) * 100}%`, backgroundColor: color }]} />
        </View>
      ) : null}
    </View>
  );
}

/** Where an envelope's money went: on a card, logged but pending, or paid straight from an account. */
export function spendBreakdown(spend?: EnvelopeSpend) {
  if (!spend) return '';
  return [
    spend.viaCard ? `on card ${formatMoney(spend.viaCard)}` : null,
    spend.pending ? `incl. ${formatMoney(spend.pending)} pending` : null,
    spend.direct ? `paid directly ${formatMoney(spend.direct)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Whether an envelope matches a search: every word appears in its name or purpose. */
export function matchesEnvelope(e: Envelope, query: string) {
  const hay = `${e.name} ${e.purpose ?? ''}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Search box for envelopes, with a clear button. */
export function EnvelopeSearch({ value, onChange, placeholder = 'Search envelopes' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.search, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Icon name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={16} color={p.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={p.textFaint}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="never"
        returnKeyType="search"
        accessibilityLabel={placeholder}
        style={[styles.searchInput, { color: p.text }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => onChange('')}>
          <Icon name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }} size={16} color={p.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Many envelopes as one compact list: a line each with name, a small bar of what's left, and the amount left. */
export function EnvelopeList({ envelopes, spend }: { envelopes: Envelope[]; spend: Map<string | null, EnvelopeSpend> }) {
  const p = usePalette();
  return (
    <View style={[styles.list, { backgroundColor: p.surface, borderColor: p.border }]}>
      {envelopes.map((e, i) => (
        <EnvelopeRow key={e.id} envelope={e} spend={spend.get(e.id)} first={i === 0} />
      ))}
    </View>
  );
}

/** One envelope on a single line. Tap to see its transactions. */
function EnvelopeRow({ envelope, spend, first }: { envelope: Envelope; spend?: EnvelopeSpend; first: boolean }) {
  const p = usePalette();
  const status = budgetStatus(spend?.cents ?? 0, envelope.monthly_budget_cents);
  const color = budgetColor(p, status.spent, status.budget);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${envelope.name}, see transactions`}
      onPress={() => router.push({ pathname: '/finances/envelopes/[id]', params: { id: envelope.id } })}
      style={({ pressed, hovered }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border },
        (pressed || hovered) && { backgroundColor: p.surfaceAlt },
      ]}>
      <Text variant="label" numberOfLines={1} style={styles.flex}>
        {envelope.name}
      </Text>
      <View style={[styles.miniTrack, { backgroundColor: status.budget === null ? 'transparent' : status.over ? `${p.danger}33` : p.surfaceAlt }]}>
        {status.budget !== null ? (
          <View style={[styles.miniFill, { width: `${Math.max(0, 1 - status.ratio) * 100}%`, backgroundColor: color }]} />
        ) : null}
      </View>
      <View style={styles.amount}>
        <Text variant="label" color={status.budget === null ? p.textMuted : color} numberOfLines={1}>
          {formatMoney(status.budget === null ? status.spent : Math.abs(status.left ?? 0))}
        </Text>
        <Text variant="caption" color={p.textFaint} numberOfLines={1} style={styles.amountSub}>
          {status.budget === null ? 'spent' : status.over ? `over ${formatMoney(status.budget)}` : `of ${formatMoney(status.budget)}`}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 15, fontFamily: fonts.body, outlineStyle: 'none' } as object,
  list: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 6, minHeight: 44 },
  miniTrack: { width: 64, height: 5, borderRadius: 3, overflow: 'hidden' },
  miniFill: { height: 5, borderRadius: 3 },
  amount: { width: 92, alignItems: 'flex-end' },
  amountSub: { fontSize: 11, lineHeight: 14 },
  meter: { gap: 6 },
  figures: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  trackLarge: { height: 12, borderRadius: 6 },
  fill: { height: 8, borderRadius: 4 },
});
