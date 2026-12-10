import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Field, Screen, Segmented, Text } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { space, usePalette } from '@/theme';

export default function SignIn() {
  const p = usePalette();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error: e } =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: { data: { display_name: name.trim() } },
          });
    setBusy(false);
    if (e) setError(e.message);
  };

  const valid = email.includes('@') && password.length >= 6 && (mode === 'in' || name.trim().length > 0);

  return (
    <Screen>
      <View style={styles.hero}>
        <Text variant="heading" color={p.accent}>
          Household
        </Text>
        <Text variant="display">Run the house like a tidy little business.</Text>
        <Text color={p.textMuted}>Shared chores, evening planning, and a log of who did what.</Text>
      </View>

      <Card>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'in', label: 'Sign in' },
            { value: 'up', label: 'Create account' },
          ]}
        />
        {mode === 'up' ? (
          <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Jon" autoComplete="name" />
        ) : null}
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          secureTextEntry
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          onSubmitEditing={valid ? submit : undefined}
        />
        {error ? <Banner tone="error" title="Couldn't sign in" body={error} /> : null}
        <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} disabled={!valid} loading={busy} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: space.sm, paddingTop: space.xxl },
});
