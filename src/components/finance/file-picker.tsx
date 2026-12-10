import { Banner } from '@/components/ui';

/** Native builds don't have a file picker yet; statements are uploaded from the web app. */
export function CsvPicker(_: {
  label: string;
  onFile?: (text: string, filename: string) => void;
  onFiles?: (files: { text: string; filename: string }[]) => void;
  kind?: 'primary' | 'secondary';
}) {
  return <Banner title="Upload from the web app" body="Statement uploads work in the browser for now. Open the web app to add a CSV." />;
}
