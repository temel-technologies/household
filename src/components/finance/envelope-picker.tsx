import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EnvelopeSearch, matchesEnvelope } from '@/components/finance/envelope-row';
import { Text } from '@/components/ui';
import { useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/** How many envelopes show before you search or tap "More". */
const SHOW = 8;

/**
 * Envelopes as tappable chips: `suggested` ones first and highlighted, `selected` marked, then the
 * rest. With many envelopes only a few show until you search or ask for more.
 */
export function EnvelopePicker({
  suggested = [],
  selected = null,
  disabled = false,
  onPick,
  labelFor,
  suggestedFor,
  showAll = false,
}: {
  suggested?: string[];
  selected?: string | null;
  disabled?: boolean;
  onPick: (envelopeId: string) => void;
  /** accessibility label for each chip */
  labelFor?: (name: string) => string;
  /** the category the suggestions come from, to explain the highlighted chips */
  suggestedFor?: string;
  /** list every envelope instead of a few plus "More" */
  showAll?: boolean;
}) {
  const p = usePalette();
  const { envelopes } = useFinance();
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);

  const rank = (id: string) => (id === selected ? 0 : suggested.includes(id) ? 1 : 2);
  const listed = envelopes.filter((e) => matchesEnvelope(e, query)).sort((a, b) => rank(a.id) - rank(b.id));
  const cap = Math.max(SHOW, suggested.length + (selected ? 1 : 0));
  const shown = query || all || showAll ? listed : listed.slice(0, cap);

  return (
    <View style={styles.wrap}>
      {envelopes.length > SHOW ? <EnvelopeSearch value={query} onChange={setQuery} /> : null}
      {suggested.length && suggestedFor ? (
        <Text variant="caption" color={p.textFaint}>
          Highlighted: {suggested.length === 1 ? 'the envelope' : 'envelopes'} for {suggestedFor}
        </Text>
      ) : null}
      <View style={styles.chips}>
        {shown.map((e) => {
          const on = e.id === selected;
          const hint = suggested.includes(e.id);
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={labelFor ? labelFor(e.name) : e.name}
              disabled={disabled}
              onPress={() => onPick(e.id)}
              style={({ hovered, pressed }) => [
                styles.chip,
                {
                  borderColor: on || hint ? p.accent : p.border,
                  backgroundColor: on ? p.accent : hint ? p.accentSoft : p.surface,
                },
                (hovered || pressed) && { opacity: 0.8 },
              ]}>
              <Text variant="caption" color={on ? p.onAccent : hint ? p.accent : p.text} style={{ fontWeight: '600' }}>
                {e.name}
              </Text>
            </Pressable>
          );
        })}
        {!query && !all && listed.length > shown.length ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.more}>
            <Text variant="caption" color={p.accent} style={{ fontWeight: '700' }}>
              More ({listed.length - shown.length})
            </Text>
          </Pressable>
        ) : null}
        {query && !listed.length ? (
          <Text variant="caption" color={p.textMuted}>
            No envelopes match “{query}”.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  more: { paddingHorizontal: space.sm, paddingVertical: 6 },
});
