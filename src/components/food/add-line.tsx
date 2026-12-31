import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui';
import { fonts, radius, space, usePalette } from '@/theme';

/** A one-line "type and add" box that clears itself once the thing is added. */
export function AddLine({ placeholder, button = 'Add', onAdd, url }: { placeholder: string; button?: string; onAdd: (text: string) => Promise<boolean>; url?: boolean }) {
  const p = usePalette();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await onAdd(text)) setText('');
    setBusy(false);
  };
  return (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={p.textFaint}
        value={text}
        onChangeText={setText}
        onSubmitEditing={add}
        submitBehavior="submit"
        returnKeyType="done"
        maxLength={url ? 2000 : 120}
        autoCapitalize={url ? 'none' : 'sentences'}
        autoCorrect={!url}
        keyboardType={url ? 'url' : 'default'}
        style={[styles.input, { color: p.text, backgroundColor: p.surface, borderColor: p.border }]}
      />
      <Button title={button} kind="secondary" onPress={add} loading={busy} disabled={!text.trim()} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, fontFamily: fonts.body },
});
