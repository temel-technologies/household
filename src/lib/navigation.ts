import { Href, router } from 'expo-router';

/** Close a modal screen; if it was opened directly (refresh, bookmark), go to `fallback` instead. */
export function closeTo(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
