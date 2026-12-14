import { StyleSheet, View } from 'react-native';

import { Avatar, Text } from '@/components/ui';
import { formatDayMonth } from '@/lib/dates';
import { formatPoints, type MemberStats } from '@/lib/occurrences';
import type { Member } from '@/lib/types';
import { space, usePalette } from '@/theme';

/** One row per person: points, task count and share of the total, with a bar. */
export function PointsSplit({
  members,
  stats,
  compact = false,
}: {
  members: Member[];
  stats: Map<string, MemberStats>;
  compact?: boolean;
}) {
  const p = usePalette();
  const total = [...stats.values()].reduce((s, x) => s + x.points, 0);
  return (
    <View style={{ gap: compact ? space.sm : space.md }}>
      {members.map((m) => {
        const s = stats.get(m.user_id) ?? { points: 0, count: 0 };
        const share = total ? s.points / total : 0;
        return (
          <View key={m.user_id} style={styles.statRow}>
            <Avatar member={m} size={compact ? 20 : 22} />
            <View style={styles.flex}>
              <View style={styles.statLabel}>
                <Text variant={compact ? 'caption' : 'label'} style={compact && { fontWeight: '600' }}>
                  {m.display_name}
                </Text>
                <Text variant={compact ? 'caption' : 'label'} style={compact && { fontWeight: '600' }}>
                  {formatPoints(s.points)} pts
                  <Text variant="caption" color={p.textMuted}>
                    {compact ? ` · ${s.count}` : ` · ${s.count} tasks · ${Math.round(share * 100)}%`}
                  </Text>
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
                <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: m.color }]} />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Stacked weekly bars, one colour per person. */
export function WeekBars({
  weeks,
  members,
  height = 140,
  labels = true,
}: {
  weeks: { week: string; byMember: Map<string, number> }[];
  members: Member[];
  height?: number;
  labels?: boolean;
}) {
  const p = usePalette();
  const max = Math.max(1, ...weeks.map((w) => [...w.byMember.values()].reduce((a, b) => a + b, 0)));
  return (
    <View style={[styles.chart, { height }]}>
      {weeks.map((w) => (
        <View key={w.week} style={styles.barCol}>
          <View style={[styles.barStack, { backgroundColor: labels ? 'transparent' : p.surfaceAlt }]}>
            {members.map((m) => {
              const v = w.byMember.get(m.user_id) ?? 0;
              if (!v) return null;
              return <View key={m.user_id} style={{ height: `${(v / max) * 100}%`, backgroundColor: m.color, borderRadius: 3 }} />;
            })}
          </View>
          {labels ? (
            <Text variant="caption" color={p.textFaint}>
              {formatDayMonth(w.week)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statLabel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barStack: { flex: 1, width: '70%', justifyContent: 'flex-end', gap: 2, borderRadius: 3 },
});
