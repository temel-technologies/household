import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EnvelopeSearch, matchesEnvelope } from '@/components/finance/envelope-row';
import { Text } from '@/components/ui';
import { useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/** With more envelopes than this, a search box shows above them. */
const SEARCH_AT = 8;

/**
 * Envelopes as tappable chips: `suggested` ones first and highlighted, `selected` marked, then the
 * rest — always all of them; with many, a search box narrows the list.
 */
export function EnvelopePicker({
  suggested = [],
  selected = null,
  disabled = false,
  onPick,
  labelFor,
  suggestedFor,
}: {
  suggested?: string[];
  selected?: string | null;
  disabled?: boolean;
  onPick: (envelopeId: string) => void;
  /** accessibility label for each chip */
  labelFor?: (name: string) => string;
  /** the category the suggestions come from, to explain the highlighted chips */
  suggestedFor?: string;
}) {
  const p = usePalette();
  const { envelopes } = useFinance();
  const [query, setQuery] = useState('');

  const rank = (id: string) => (id === selected ? 0 : suggested.includes(id) ? 1 : 2);
  const shown = envelopes.filter((e) => matchesEnvelope(e, query)).sort((a, b) => rank(a.id) - rank(b.id));

  return (
    <View style={styles.wrap}>
      {envelopes.length > SEARCH_AT ? <EnvelopeSearch value={query} onChange={setQuery} /> : null}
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
        {query && !shown.length ? (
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
});
