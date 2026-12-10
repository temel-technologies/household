import { Field } from '@/components/ui';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  mode?: 'date' | 'time';
  hint?: string;
};

/** Native fallback: typed YYYY-MM-DD / HH:MM. The web build uses the browser's pickers (date-field.web.tsx). */
export function DateField({ label, value, onChange, mode = 'date', hint }: Props) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={onChange}
      placeholder={mode === 'date' ? 'YYYY-MM-DD' : 'HH:MM'}
      keyboardType="numbers-and-punctuation"
      hint={hint}
    />
  );
}
