export type PickedFile = { name: string; load: () => Promise<Uint8Array> };
export type TempImage = { uri: string; release: () => void };
