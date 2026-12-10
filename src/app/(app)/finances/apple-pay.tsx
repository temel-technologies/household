import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen, Section, Text } from '@/components/ui';
import { backTo } from '@/lib/navigation';
import { fonts, radius, space, usePalette } from '@/theme';

const STEPS: { title: string; body: string }[] = [
  { title: 'Open Shortcuts → Automation → New Automation', body: 'Choose the “Transaction” trigger (it’s under Personal automations).' },
  { title: 'Pick your card(s)', body: 'Select the credit card(s) you tap with. Leave the other options as they are.' },
  { title: 'Run immediately', body: 'Set it to run immediately (no confirmation), then tap Next and start a new blank automation.' },
  {
    title: 'Add “URL Encode”',
    body: 'Search for the URL Encode action and set its input to the Shortcut Input’s “Merchant”.',
  },
  {
    title: 'Add “Text” with the link',
    body: 'Paste the link below, then replace AMOUNT with the Shortcut Input’s “Amount” and MERCHANT with the URL-encoded text from the previous step.',
  },
  { title: 'Add “Open URLs”', body: 'Its input is the Text from the previous step. Done — the next Apple Pay tap opens the app with the purchase filled in.' },
];

/** How to make an Apple Pay tap open the Log a purchase page pre-filled. */
export default function ApplePaySetup() {
  const p = usePalette();
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://household-ten-alpha.vercel.app';
  const template = `${origin}/finances/log?amount=AMOUNT&merchant=MERCHANT`;
  const example = `${origin}/finances/log?amount=%2452.30&merchant=SHELL%20C01234`;
  const [copied, setCopied] = useState(false);

  return (
    <Screen header={<PageHeader eyebrow="Finances" title="Apple Pay logging" back={{ label: 'Log a purchase', onPress: () => backTo('/finances/log') }} />}>
      <Text color={p.textMuted}>
        An iPhone Shortcuts automation can run every time you tap your card with Apple Pay. It opens this app with the amount and merchant filled in,
        so logging a purchase is one tap on the right envelope.
      </Text>

      <Card>
        <Text variant="label">Your link</Text>
        <Text style={[styles.code, { backgroundColor: p.surfaceAlt, color: p.text }]} selectable>
          {template}
        </Text>
        {Platform.OS === 'web' ? (
          <Button
            small
            kind="secondary"
            title={copied ? 'Copied' : 'Copy link'}
            onPress={() => {
              navigator.clipboard?.writeText(template).then(() => setCopied(true));
            }}
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </Card>

      <Section title="Set it up (once per phone)">
        {STEPS.map((s, i) => (
          <View key={s.title} style={[styles.step, { borderColor: p.border, backgroundColor: p.surface }]}>
            <View style={[styles.num, { backgroundColor: p.accent }]}>
              <Text variant="label" color={p.onAccent}>
                {i + 1}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="label">{s.title}</Text>
              <Text variant="caption" color={p.textMuted}>
                {s.body}
              </Text>
            </View>
          </View>
        ))}
        <Text variant="caption" color={p.textFaint}>
          Menu names can differ slightly between iOS versions. The Transaction trigger needs iOS 17 or later.
        </Text>
      </Section>

      <Section title="Good to know">
        <Text variant="caption" color={p.textMuted}>
          • It only runs for Apple Pay taps. Online and card-swipe purchases: use “Log purchase” or let the statement upload catch them.{'\n'}• You need
          to be signed in to the app in Safari (or the home-screen app) on that phone.{'\n'}• Each partner sets it up on their own phone.{'\n'}• To test
          without buying anything, open this example in Safari:
        </Text>
        <Text style={[styles.code, { backgroundColor: p.surfaceAlt, color: p.text }]} selectable>
          {example}
        </Text>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  code: { fontFamily: fonts.mono, fontSize: 13, padding: space.md, borderRadius: radius.sm },
  step: { flexDirection: 'row', gap: space.md, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
