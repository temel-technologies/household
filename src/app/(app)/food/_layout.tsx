import { router, Stack, usePathname } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Banner, Button, Fab, FabMenu } from '@/components/ui';
import { pickPhoto } from '@/lib/food/photo';
import { FoodProvider, useFood } from '@/providers/food';
import { space, usePalette } from '@/theme';

/** Food section: one page with everything, plus the planner, sharing one data provider and a camera button. */
export default function FoodLayout() {
  const p = usePalette();
  return (
    <FoodProvider>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
        <CameraFab />
      </View>
    </FoodProvider>
  );
}

const CAMERA = { ios: 'camera', android: 'photo_camera', web: 'photo_camera' } as const;

function CameraFab() {
  const pathname = usePathname();
  const { scanPhoto } = useFood();
  const [problem, setProblem] = useState<string | null>(null);
  if (pathname !== '/food' && pathname !== '/food/pantry') return null;

  const add = async (source: 'camera' | 'library') => {
    setProblem(null);
    try {
      const asset = await pickPhoto(source);
      if (!asset) return;
      scanPhoto(asset, 'home');
      router.push('/food/scan');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      {problem ? (
        <View style={styles.problem}>
          <Banner tone="error" title="No photo yet" body={problem} action={<Button small kind="ghost" title="OK" onPress={() => setProblem(null)} />} />
        </View>
      ) : null}
      {Platform.OS === 'web' ? (
        // the browser offers "Take photo" and "Photo library" itself on phones
        <Fab label="Add a photo of a receipt, list or recipe" icon={CAMERA} onPress={() => add('library')} />
      ) : (
        <FabMenu
          label="Add a photo of a receipt, list or recipe"
          icon={CAMERA}
          actions={[
            { label: 'Choose a photo', icon: { ios: 'photo', android: 'photo_library', web: 'photo_library' }, onPress: () => add('library') },
            { label: 'Take a photo', icon: CAMERA, onPress: () => add('camera') },
          ]}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({ problem: { position: 'absolute', left: space.lg, right: space.lg, bottom: 96 } });
