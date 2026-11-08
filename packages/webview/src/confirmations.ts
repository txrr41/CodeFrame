/**
 * Answers the user gave once per session (per webview):
 * - component files whose "this changes the N uses" was confirmed (scope bar or a held edit);
 * - element ids whose v-for warning was confirmed.
 */
export const confirmedComponents = new Set<string>();
export const confirmedForItems = new Set<string>();

/** For tests: forget every answer. */
export function resetConfirmations(): void {
  confirmedComponents.clear();
  confirmedForItems.clear();
}

/** `src/components/BaseCard.vue` -> `BaseCard`. */
export const componentName = (file: string) => (file.split('/').pop() ?? file).replace(/\.vue$/, '');
