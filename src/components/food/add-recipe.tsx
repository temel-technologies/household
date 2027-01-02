import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { AddLine } from '@/components/food/add-line';
import { Banner, Button, Section, Text } from '@/components/ui';
import { pickPhoto } from '@/lib/food/photo';
import { useFood } from '@/providers/food';
import { useFoodPlan } from '@/providers/food-plan';
import { space, usePalette } from '@/theme';

/** Put your own dinner in the week being planned: from a link, a photo, or typed in. */
export function AddRecipe() {
  const p = usePalette();
  const { scan, scanLink, scanPhoto, undoScan } = useFood();
  const { nights, picks, pickNew } = useFoodPlan();
  const [reading, setReading] = useState(false);
  /** only show how a scan went when it was started here */
  const [started, setStarted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const read = async (run: () => Promise<string | null>) => {
    setProblem(null);
    setStarted(true);
    setReading(true);
    const id = await run();
    setReading(false);
    if (id) pickNew(id);
    return !!id;
  };
  const photo = async (source: 'camera' | 'library') => {
    setProblem(null);
    try {
      const asset = await pickPhoto(source);
      if (asset) await read(() => scanPhoto(asset, 'plan'));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };

  if (picks.length >= nights.length)
    return (
      <Text variant="caption" color={p.textMuted}>
        Every free night has a dinner. Remove one to add your own.
      </Text>
    );

  return (
    <Section title="Add your own">
      <AddLine url placeholder="Paste a recipe link" onAdd={(url) => read(() => scanLink(url, 'plan'))} />
      <View style={styles.buttons}>
        <Button kind="secondary" title="Type one in" disabled={reading} onPress={() => router.push('/food/plan/new')} />
        {Platform.OS === 'web' ? (
          // the browser offers "Take photo" and "Photo library" itself on phones
          <Button kind="secondary" title="Add a photo" disabled={reading} onPress={() => photo('library')} />
        ) : (
          <>
            <Button kind="secondary" title="Take a photo" disabled={reading} onPress={() => photo('camera')} />
            <Button kind="secondary" title="Choose a photo" disabled={reading} onPress={() => photo('library')} />
          </>
        )}
      </View>
      {reading ? (
        <View style={styles.reading}>
          <ActivityIndicator color={p.accent} />
          <Text variant="caption" color={p.textMuted} style={styles.flex}>
            Reading the recipe. This can take up to a minute, and you can keep planning.
          </Text>
        </View>
      ) : problem ? (
        <Banner tone="error" title="No photo yet" body={problem} />
      ) : started && scan?.status === 'error' ? (
        <Banner tone="warn" title={scan.message} body="You can type it in instead." />
      ) : started && scan?.status === 'groceries' ? (
        <Banner
          title="That looked like groceries, not a recipe"
          body={`${scan.rows.length} ${scan.rows.length === 1 ? 'item was' : 'items were'} put in the pantry.`}
          action={<Button small kind="ghost" title="Undo" onPress={undoScan} />}
        />
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
