import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { ReceiptsProvider, useReceipts } from '@/providers/receipts';
import { radius, space, usePalette } from '@/theme';

/** Receipts section: parking receipts by day, to download one at a time and tick off as they're submitted. */
export default function ReceiptsLayout() {
  const p = usePalette();
  return (
    <ReceiptsProvider>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
        <NoticeBar />
      </View>
    </ReceiptsProvider>
  );
}

function NoticeBar() {
  const p = usePalette();
  const { notice, setNotice } = useReceipts();

  useEffect(() => {
    if (!notice || notice.tone === 'error') return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  if (!notice) return null;
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: p.text }]}>
        <Text variant="caption" color={p.bg} style={styles.text}>
          {notice.text}
        </Text>
        <Button
          small
          kind="secondary"
          title={notice.undo ? 'Undo' : 'OK'}
          onPress={() => {
            setNotice(null);
            notice.undo?.();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // leaves room for the + button
  wrap: { position: 'absolute', left: space.lg, right: 96, bottom: space.xl },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, alignSelf: 'flex-start', maxWidth: 440, minHeight: 56, borderRadius: radius.md, paddingLeft: space.lg, paddingRight: space.md, paddingVertical: space.sm },
  text: { flexShrink: 1 },
});
