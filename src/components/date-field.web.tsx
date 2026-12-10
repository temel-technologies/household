import { View } from 'react-native';

import { Text } from '@/components/ui';
import { fonts, radius, space, usePalette } from '@/theme';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  mode?: 'date' | 'time';
  hint?: string;
};

/** Web: the browser's own date/time picker (native wheels on phones). Values are YYYY-MM-DD / HH:MM. */
export function DateField({ label, value, onChange, mode = 'date', hint }: Props) {
  const p = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <input
        type={mode}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          fontFamily: fonts.body,
          fontSize: 16,
          color: p.text,
          background: p.surface,
          border: `1px solid ${p.border}`,
          borderRadius: radius.md,
          padding: `10px ${space.md}px`,
          colorScheme: 'light dark',
          minHeight: 44,
          boxSizing: 'border-box',
          width: '100%',
        }}
      />
      {hint ? (
        <Text variant="caption" color={p.textFaint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
