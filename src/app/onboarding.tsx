import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Field, PageHeader, Screen, Text } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

export default function Onboarding() {
  const p = usePalette();
  const { session } = useAuth();
  const { refresh } = useHousehold();
  const [name, setName] = useState<string>(session?.user.user_metadata?.display_name ?? '');
  const [householdName, setHouseholdName] = useState('Our home');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'create' | 'join') => {
    setBusy(kind);
    setError(null);
    const { error: e } =
      kind === 'create'
        ? await supabase.rpc('create_household', { p_name: householdName, p_display_name: name })
        : await supabase.rpc('join_household', { p_code: code, p_display_name: name });
    if (e) {
      setBusy(null);
      setError(e.message);
      return;
    }
    await refresh();
    setBusy(null);
    if (kind === 'create') {
      // let the navigator swap to the app, then offer starter tasks
      setTimeout(() => router.push({ pathname: '/library', params: { first: '1' } }), 50);
    }
  };

  return (
    <Screen header={<PageHeader eyebrow="Welcome" title="Set up your household" />}>
      <Field label="Your name" value={name} onChangeText={setName} placeholder="What your partner sees" />

      <Card>
        <Text variant="title">Start a new household</Text>
        <Text color={p.textMuted}>You’ll get an invite code to share with your partner.</Text>
        <Field label="Household name" value={householdName} onChangeText={setHouseholdName} />
        <Button
          title="Create household"
          onPress={() => run('create')}
          disabled={!name.trim() || !householdName.trim()}
          loading={busy === 'create'}
        />
      </Card>

      <View style={styles.or}>
        <View style={[styles.line, { backgroundColor: p.border }]} />
        <Text variant="caption" color={p.textFaint}>
          or
        </Text>
        <View style={[styles.line, { backgroundColor: p.border }]} />
      </View>

      <Card>
        <Text variant="title">Join your partner</Text>
        <Field
          label="Invite code"
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="6 characters, from their Settings tab"
          autoCapitalize="characters"
          maxLength={6}
        />
        <Button
          kind="secondary"
          title="Join household"
          onPress={() => run('join')}
          disabled={!name.trim() || code.trim().length !== 6}
          loading={busy === 'join'}
        />
      </Card>

      {error ? <Banner tone="error" title="Something went wrong" body={error} /> : null}

      <Button kind="ghost" title="Sign out" onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
