import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Icon, SymbolName, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { displayName, isComplete, Receipt } from '@/lib/receipts/receipts';
import { useAddReceipts } from '@/lib/receipts/use-add-receipts';
import { useReceipts } from '@/providers/receipts';
import { radius, space, usePalette } from '@/theme';

export const RECEIPT: SymbolName = { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' };
export const UPLOAD: SymbolName = { ios: 'square.and.arrow.up', android: 'upload', web: 'upload' };
export const PHOTOS: SymbolName = { ios: 'photo', android: 'photo_library', web: 'photo_library' };
export const CAMERA: SymbolName = { ios: 'camera', android: 'photo_camera', web: 'photo_camera' };
export const DOWNLOAD: SymbolName = { ios: 'arrow.down.to.line', android: 'download', web: 'download' };
export const CHECK: SymbolName = { ios: 'checkmark', android: 'check', web: 'check' };

export const priceOf = (r: Pick<Receipt, 'amount_cents'>) => (r.amount_cents === null ? 'No price' : formatMoney(r.amount_cents));

export function Thumb({ uri }: { uri?: string }) {
  const p = usePalette();
  return uri ? (
    <Image source={{ uri }} style={[styles.thumb, { backgroundColor: p.surfaceAlt }]} contentFit="cover" />
  ) : (
    <View style={[styles.thumb, styles.center, { backgroundColor: p.surfaceAlt }]}>
      <Icon name={RECEIPT} size={18} color={p.textMuted} />
    </View>
  );
}

function Pill({ title, label, icon, tone, onPress }: { title: string; label?: string; icon?: SymbolName; tone: 'plain' | 'done' | 'strong'; onPress: () => void }) {
  const p = usePalette();
  const [bg, fg, border] = tone === 'done' ? [p.doneSoft, p.accent, p.doneSoft] : tone === 'strong' ? [p.accent, p.onAccent, p.accent] : [p.surface, p.text, p.border];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} onPress={onPress} style={({ pressed }) => [styles.target, pressed && { opacity: 0.7 }]}>
      <View style={[styles.pill, { backgroundColor: bg, borderColor: border }]}>
        {icon ? <Icon name={icon} size={14} color={fg} /> : null}
        <Text variant="caption" color={fg} style={styles.bold}>
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

export function ReceiptRow({ receipt: r, first, selected, onOpen }: { receipt: Receipt; first: boolean; selected?: boolean; onOpen: () => void }) {
  const p = usePalette();
  const { thumbs, download, setSubmitted } = useReceipts();
  const name = `${priceOf(r)}, ${displayName(r)}`;
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }, selected && { backgroundColor: p.accentSoft }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}`} accessibilityState={{ selected }} onPress={onOpen} style={({ pressed }) => [styles.open, pressed && { opacity: 0.6 }]}>
        <Thumb uri={thumbs[r.id]} />
        <View style={styles.flex}>
          <Text variant="label" color={r.amount_cents === null ? p.textMuted : p.text} style={styles.price}>
            {priceOf(r)}
          </Text>
          <Text variant="caption" color={p.textMuted} numberOfLines={1}>
            {displayName(r)}
          </Text>
        </View>
      </Pressable>
      {isComplete(r) || r.submitted_at ? (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={`Download ${name}`} onPress={() => download(r)} style={({ pressed }) => [styles.icon, pressed && { opacity: 0.6 }]}>
            <Icon name={DOWNLOAD} size={20} color={p.accent} />
          </Pressable>
          {r.submitted_at ? (
            <Pill title="Submitted" icon={CHECK} tone="done" label={`${name} is submitted. Undo`} onPress={() => setSubmitted(r, false)} />
          ) : (
            <Pill title="Mark submitted" tone="plain" label={`Mark ${name} submitted`} onPress={() => setSubmitted(r, true)} />
          )}
        </>
      ) : (
        <Pill title={r.receipt_date ? 'Add price' : 'Add date'} tone="strong" onPress={onOpen} />
      )}
    </View>
  );
}

/** First visit: what this is, and the ways to add receipts. */
export function AddCard() {
  const p = usePalette();
  const add = useAddReceipts();
  return (
    <View style={[styles.empty, { borderColor: p.border }]}>
      <View style={styles.intro}>
        <Icon name={RECEIPT} size={34} color={p.accent} />
        <Text variant="label">Add your receipts</Text>
        <Text color={p.textMuted} style={{ textAlign: 'center' }}>
          The price and date are read from each photo, then sorted by day.
        </Text>
      </View>
      <View style={{ gap: space.sm }}>
        <Button title="Upload zip file" icon={UPLOAD} onPress={add.zip} />
        <Button kind="secondary" title="Choose photos" icon={PHOTOS} onPress={add.photos} />
        <Button kind="secondary" title="Take a photo" icon={CAMERA} onPress={add.camera} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  price: { fontSize: 16, fontVariant: ['tabular-nums'] },
  thumb: { width: 40, height: 48, borderRadius: radius.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.sm, paddingLeft: space.md, paddingRight: space.sm },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  target: { minHeight: 44, justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 10 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.lg, padding: space.xl, gap: space.xl },
  intro: { alignItems: 'center', gap: space.xs },
});
