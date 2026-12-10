import { Href, router } from 'expo-router';

/** Close a modal screen; if it was opened directly (refresh, bookmark), go to `fallback` instead. */
export function closeTo(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** Back to a section's home page, however deep the stack is; replaces when opened directly. */
export function backTo(home: Href) {
  if (router.canDismiss()) router.dismissTo(home);
  else router.replace(home);
}
