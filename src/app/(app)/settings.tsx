import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { Avatar, Banner, Button, Card, ChipGroup, Field, FormRow, PageHeader, Screen, Section, Text, ToggleRow } from '@/components/ui';
import { getReminderPermission, PermissionState, requestReminderPermission } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';
import { fonts, space, usePalette } from '@/theme';

const COLORS = ['#3A6EA5', '#B3546B', '#3E8E6A', '#8A5CB8', '#C9762B', '#4A4A4A'];
const TIMES = ['19:00', '20:00', '20:30', '21:00', '22:00'];

export default function Settings() {
  const p = usePalette();
  const { household, members, me, updateHousehold, updateMe } = useHousehold();
  const [name, setName] = useState(me?.display_name ?? '');
  const [householdName, setHouseholdName] = useState(household?.name ?? '');
  const [permission, setPermission] = useState<PermissionState>('undetermined');

  useEffect(() => {
    getReminderPermission().then(setPermission);
  }, []);

  if (!household || !me) return null;

  const share = () => {
    const message = `Join our household on the Household app with invite code ${household.invite_code}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
      navigator.clipboard?.writeText(household.invite_code);
      return;
    }
    Share.share({ message }).catch(() => {});
  };

  return (
    <Screen header={<PageHeader eyebrow={household.name} title="Settings" />}>
      <Section title="Household">
        <Card>
          <Field
            label="Name"
            value={householdName}
            onChangeText={setHouseholdName}
            onBlur={() => householdName.trim() && householdName !== household.name && updateHousehold({ name: householdName.trim() })}
          />
          <View style={styles.invite}>
            <View style={styles.flex}>
              <Text variant="caption" color={p.textMuted}>
                Invite code
              </Text>
              <Text variant="title" style={{ fontFamily: fonts.mono, letterSpacing: 4 }}>
                {household.invite_code}
              </Text>
            </View>
            <Button small kind="secondary" title={Platform.OS === 'web' ? 'Copy / share' : 'Share'} onPress={share} />
          </View>
          <View style={styles.members}>
            {members.map((m) => (
              <View key={m.user_id} style={styles.member}>
                <Avatar member={m} />
                <Text variant="label">
                  {m.display_name}
                  {m.user_id === me.user_id ? ' (you)' : ''}
                </Text>
              </View>
            ))}
          </View>
          {members.length < 2 ? (
            <Text variant="caption" color={p.textMuted}>
              Your partner creates an account, then enters this code on the “Join your partner” screen.
            </Text>
          ) : null}
        </Card>
      </Section>

      <Section title="Tasks">
        <Card>
          <ToggleRow
            label="Auto-close overdue tasks"
            hint="Anything not done by the end of its window is marked missed automatically, so the list starts clean each day. It still shows in the log."
            value={household.auto_close_overdue}
            onChange={(v) => updateHousehold({ auto_close_overdue: v })}
          />
        </Card>
      </Section>

      <Section title="Evening planning reminder">
        <Card>
          <ToggleRow
            label="Remind me to plan tomorrow"
            hint="Includes a heads-up for big jobs coming up."
            value={me.reminders_enabled}
            onChange={(v) => updateMe({ reminders_enabled: v })}
          />
          <FormRow label="Time">
            <ChipGroup value={me.plan_reminder_time} onChange={(t) => updateMe({ plan_reminder_time: t })} options={TIMES.map((t) => ({ value: t, label: t }))} />
          </FormRow>
          {permission === 'granted' ? (
            <Text variant="caption" color={p.done}>
              Notifications are on for this device.
            </Text>
          ) : permission === 'unsupported' ? (
            <Text variant="caption" color={p.textMuted}>
              This browser doesn’t support notifications — you’ll see a “Plan tomorrow” banner in the app instead.
            </Text>
          ) : permission === 'denied' ? (
            <Banner tone="warn" title="Notifications are blocked" body="Allow them in your browser or phone settings for this app." />
          ) : (
            <Button kind="secondary" title="Turn on notifications" onPress={async () => setPermission(await requestReminderPermission())} />
          )}
          {Platform.OS === 'web' ? (
            <Text variant="caption" color={p.textFaint}>
              On the web, reminders fire while the app is open in a tab. The phone app will remind you even when it’s closed.
            </Text>
          ) : null}
        </Card>
      </Section>

      <Section title="You">
        <Card>
          <Field label="Display name" value={name} onChangeText={setName} onBlur={() => name.trim() && name !== me.display_name && updateMe({ display_name: name.trim() })} />
          <FormRow label="Colour">
            <View style={styles.swatches}>
              {COLORS.map((c) => (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`Colour ${c}`}
                  accessibilityState={{ selected: c === me.color }}
                  onPress={() => updateMe({ color: c })}
                  style={[styles.swatch, { backgroundColor: c }, c === me.color && { borderColor: p.text, borderWidth: 3 }]}
                />
              ))}
            </View>
          </FormRow>
        </Card>
      </Section>

      <Button kind="danger" title="Sign out" onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  members: { gap: space.sm },
  member: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatches: { flexDirection: 'row', gap: space.sm },
  swatch: { width: 30, height: 30, borderRadius: 15 },
});
