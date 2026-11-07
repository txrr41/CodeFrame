import { computed, inject, onBeforeUnmount, ref, watch, type InjectionKey, type Ref } from 'vue';

/** Bumped by the properties panel on every `cf:inspected`, so fields drop their drafts even when a value did not change (a failed edit). */
export const INSPECT_REVISION: InjectionKey<Ref<number>> = Symbol('cf-inspect-revision');

/**
 * Local text of a field that commits only on Enter or blur, never per keystroke.
 * `accept` turns the typed text into the value to commit: `undefined` rejects it (the field reverts),
 * a value equal to the current one commits nothing.
 */
export function useDraft<T>(value: () => string, accept: (text: string) => T | undefined, commit: (v: T) => void, show: (v: T) => string) {
  const draft = ref<string | null>(null);
  let committed: string | null = null;
  const revision = inject(INSPECT_REVISION, null);

  // A fresh value replaces the optimistic text of a commit (ok or failed). Text the user is still typing
  // stays: a re-inspect after an unrelated page change must not wipe it.
  watch([value, () => revision?.value], () => {
    if (committed === null) return;
    draft.value = null;
    committed = null;
  });

  const text = computed(() => draft.value ?? value());

  function input(next: string): void {
    draft.value = next;
    committed = null;
  }

  function confirm(): void {
    const typed = draft.value;
    // Nothing typed, or Enter already committed this text (the blur that follows must not send it again).
    if (typed === null || typed === committed) return;
    const v = accept(typed);
    if (v === undefined) {
      draft.value = null;
      return;
    }
    const shown = show(v);
    if (shown === value()) {
      draft.value = null;
      return;
    }
    draft.value = shown;
    committed = shown;
    commit(v);
  }

  function cancel(): void {
    draft.value = null;
    committed = null;
  }

  // A field removed with focus (another element selected) may still get a blur: it must not commit to the new target.
  onBeforeUnmount(cancel);

  return { text, input, confirm, cancel, draft };
}
