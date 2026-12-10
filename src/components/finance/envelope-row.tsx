import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { budgetStatus, Envelope, EnvelopeSpend } from '@/lib/finance/envelopes';
import { radius, space, usePalette } from '@/theme';

/** One envelope with this month's spending against its budget. Tap to edit. */
export function EnvelopeRow({ envelope, spend }: { envelope: Envelope; spend?: EnvelopeSpend }) {
  const p = usePalette();
  const status = budgetStatus(spend?.cents ?? 0, envelope.monthly_budget_cents);
  const color = status.budget === null ? p.accent : status.over ? p.danger : status.ratio > 0.85 ? p.warn : p.done;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/finances/envelope/[id]', params: { id: envelope.id } })}
      style={({ pressed, hovered }) => [styles.row, { backgroundColor: p.surface, borderColor: hovered ? p.accent : p.border }, pressed && { opacity: 0.85 }]}>
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text variant="label">✉ {envelope.name}</Text>
          {envelope.purpose ? (
            <Text variant="caption" color={p.textMuted} numberOfLines={1}>
              {envelope.purpose}
            </Text>
          ) : null}
        </View>
        <View style={styles.amounts}>
          <Text variant="label">
            {formatMoney(status.spent)}
            {status.budget !== null ? (
              <Text variant="caption" color={p.textMuted}>
                {' '}
                / {formatMoney(status.budget)}
              </Text>
            ) : null}
          </Text>
          <Text variant="caption" color={status.budget === null ? p.textFaint : color} style={{ fontWeight: '700' }}>
            {status.budget === null
              ? 'no budget set'
              : status.over
                ? `over by ${formatMoney(-(status.left ?? 0))}`
                : `${formatMoney(status.left ?? 0)} left`}
          </Text>
        </View>
      </View>
      {status.budget !== null ? (
        <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
          <View style={[styles.fill, { width: `${Math.min(1, status.ratio) * 100}%`, backgroundColor: color }]} />
        </View>
      ) : null}
      {spend && (spend.viaCard || spend.direct) ? (
        <Text variant="caption" color={p.textFaint}>
          {[
            spend.viaCard ? `on card ${formatMoney(spend.viaCard)}` : null,
            spend.pending ? `incl. ${formatMoney(spend.pending)} pending` : null,
            spend.direct ? `paid directly ${formatMoney(spend.direct)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  amounts: { alignItems: 'flex-end' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
