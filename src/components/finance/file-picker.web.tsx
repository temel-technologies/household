import { useRef } from 'react';

import { Button } from '@/components/ui';

type Picked = { text: string; filename: string };

/** Web: opens the browser's file chooser for CSVs and hands back their text. */
export function CsvPicker({
  label,
  onFile,
  onFiles,
  kind = 'primary',
}: {
  label: string;
  onFile?: (text: string, filename: string) => void;
  /** with this, several files can be picked at once */
  onFiles?: (files: Picked[]) => void;
  kind?: 'primary' | 'secondary';
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        multiple={!!onFiles}
        style={{ display: 'none' }}
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (!files.length) return;
          const picked = await Promise.all(files.map(async (f) => ({ text: await f.text(), filename: f.name })));
          if (onFiles) onFiles(picked);
          else onFile?.(picked[0].text, picked[0].filename);
        }}
      />
      <Button kind={kind} title={label} icon={{ ios: 'square.and.arrow.up', android: 'upload_file', web: 'upload_file' }} onPress={() => input.current?.click()} />
    </>
  );
}
