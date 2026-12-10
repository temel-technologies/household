import { useRef } from 'react';

import { Button } from '@/components/ui';

/** Web: opens the browser's file chooser for a CSV and hands back its text. */
export function CsvPicker({ label, onFile }: { label: string; onFile: (text: string, filename: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(await file.text(), file.name);
        }}
      />
      <Button title={label} icon={{ ios: 'square.and.arrow.up', android: 'upload_file', web: 'upload_file' }} onPress={() => input.current?.click()} />
    </>
  );
}
